/* ============================================================
   core/batch.js — one-time static geometry batcher.

   The world is assembled from a couple THOUSAND individual flat-colour
   boxes (trim, bars, slats, clutter…). Each is its own draw call, and at
   ~2200 calls the renderer is CPU/draw-call bound long before it's
   triangle-bound (the whole map is well under 60k tris). Three.js groups
   draws by material but still issues one call per mesh, so the fix is to
   physically MERGE compatible static meshes into a handful of big ones.

   This runs ONCE at load. It is deliberately conservative — a mesh is
   only merged when it is provably inert decoration:
     • a top-level scene Mesh (never a character/light/sprite group)
     • NOT a collider and NOT a LOS blocker (those are referenced by the
       physics + guard-vision raycasters and must keep their identity)
     • opaque, untextured, non-emissive (glow/lamps/FX get recoloured at
       runtime — we leave anything emissive/transparent alone)
     • carries no userData (interactive props stash refs there)
   Everything excluded keeps working exactly as before; we only collapse
   the dumb scenery. Merged meshes are grouped by colour + shadow flags so
   they stay visually identical.

   WALL-BATCH (CBZ.wallBatch, default ON) — the big draw-call win.
   ~96% of city draw calls are the STATIC SHELL: per-storey per-face wall
   boxes, floor/roof slabs, parapets, plinths, headers — every one a
   separate mesh because it's referenced by a collider and/or the guard-LOS
   raycaster, so the inert pass above SKIPS them all (6k+ collider refs +
   5k+ LOS refs). The flag-gated pass below collapses the ones that are
   PROVABLY STATIC FOR THE WHOLE SESSION using two verified r128 facts:
     (1) THREE.Raycaster does NOT skip visible=false meshes (only a
         layers.test, no visible check) — so an original wall can render
         NOTHING (0 draw calls) yet still be hit by NPC line-of-sight rays
         (CBZ.losBlockers) and stay a live collider.ref backpointer.
     (2) Collision + camera-occlusion here are RECT-based (collider AABBs
         carry {minX..y1, ref}); resolution reads the NUMBERS, never the
         mesh geometry. So hiding the render mesh leaves physics intact.
   We therefore: group the static-structural wall/slab meshes by building
   (so off-screen blocks still frustum-cull) + colour/shadow/vertexColors,
   bake a merged copy into world space parented to the (identity) city
   root, give it a bounding sphere, and set every original visible=false
   (kept in the graph — NOT removed/disposed — so LOS rays, collider.ref
   and camera all keep working). Net: originals draw nothing, the city
   draws in a handful of calls.

   What is EXCLUDED from the wall pass (must NOT be frozen):
     • CARVEABLE walls — any opaque wall box a runtime hole could punch
       (cityFracture.carveHole / RPG cityBreach pick a collider with
       y1!=null, height ≥ ~1.0, min-horizontal-extent ≤ 0.9, opaque, and
       then TOGGLE wall.visible + read wall.material/.parent). Merging a
       wall whose render copy is shared would freeze it shut on a hit.
     • door leaves / elevator parts / anything that MOVES or swaps material
       at runtime (door leaves are carveable-thin → already excluded;
       buttons/lamps are emissive → already excluded; both are also nested
       below the building group, so the direct-child guard re-excludes).
     • textured / transparent / emissive / array-material / userData meshes
       (same guards as the inert pass).
   The memory cost is the originals (kept, invisible) + the merged copies —
   geometry is duplicated, but the city is <60k tris so the extra buffers
   are cheap (a few MB) and the draw-call win is the whole point.
============================================================ */
(function () {
  "use strict";
  // (Safari's collector counts an array that made its own room twice, one laid over a buffer once: core/heldpack.js cut)
  function roomy(T, n) { return new T(new ArrayBuffer(n * T.BYTES_PER_ELEMENT)); }
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const scene = CBZ.scene;

  // ---- WALL-BATCH master switch -----------------------------------------
  // Default ON: collapse the provably-static structural shell too. Flip to
  // false (e.g. CBZ.wallBatch = false before mode reset, or hard-code here)
  // to fall back to the original behaviour — inert deco merged, every
  // collider/LOS wall kept as its own draw call. Read live inside run() so
  // a console toggle before the city's first batch takes effect.
  if (CBZ.wallBatch === undefined) CBZ.wallBatch = true;

  // ---- BATCH-V2 (draw-call collapse, 2026-07) -----------------------------
  // Three measured upgrades over the original pass, one flag
  // (CBZ.CONFIG.BATCH_V2, default ON; OFF = the original behaviour verbatim):
  //   1) CROSS-COLOR MERGE: the old buckets split by material colour, and the
  //      hash-tinted palettes make nearly every colour unique (~19.5k distinct
  //      materials measured) — so buckets stayed tiny and ~1.9k static meshes
  //      still drew individually. V2 bakes material.color INTO the vertex
  //      `color` attribute (multiplying the fake-AO shade when present) and
  //      merges across colours with one shared white vertexColors material
  //      per (materialType|shadow|side) — mathematically the same shaded
  //      pixel: lambert = light × matColor × vColor either way.
  //   2) CARVEABLE WALLS MERGE TOO: the majority of a building shell was
  //      deliberately left un-merged so cityFracture.carveHole could hide ONE
  //      wall (wall.visible=false). V2 merges them and records each wall's
  //      vertex range in the merged buffer; CBZ.batchWallHide/Show zero and
  //      restore that slice (same trick batchHideGroup already uses for
  //      whole buildings), and buildings.js's carve/reset call them.
  //   3) TILED INERT BUCKETS: inert deco used to merge into CITY-WIDE colour
  //      buckets whose bounding spheres spanned the map — never frustum- or
  //      far-culled, ~1M triangles always drawn at every tier. V2 buckets
  //      per 112u ground tile; each tile mesh is a direct child of the root
  //      with a tight bounding sphere, so frustum culling AND core/farcull
  //      finally reject the far ones.
  //   Also: subtrees whose GROUP is a collider ref (knockable street props —
  //   cans/cones/meters tip by moving the group) are skipped entirely; the
  //   old pass merged some of their meshes away, which froze far-town props
  //   mid-air when a car clipped them.
  if (CBZ.CONFIG && CBZ.CONFIG.BATCH_V2 == null) CBZ.CONFIG.BATCH_V2 = true;
  const TILE = 112;   // inert-bucket tile size (world units)

  // ---- PER-GROUP MERGE LEDGER (demolition support) -----------------------
  // The merges below are one-way: inert deco is disposed into city-wide
  // colour buckets, wall shells into per-building merged copies parented to
  // the root. That makes "remove ONE building" impossible after the fact —
  // unless we remember, at merge time, which slice of which merged buffer
  // each top-level group contributed. groupRanges does exactly that:
  //   topGroup → [ {mesh, whole:true}            (wall-pass merged copy —
  //                                               the whole mesh is one
  //                                               building's shell)
  //              | {mesh, start, count} ]        (vertex range inside a
  //                                               shared inert-deco mesh)
  // CBZ.batchHideGroup(g)/batchShowGroup(g) then hide/restore a building's
  // batched geometry: whole meshes flip .visible; shared ranges stash their
  // position slice and zero it (all verts collapse to the origin → zero-area
  // triangles → nothing rasterizes), reversibly. Zero draw-call cost either
  // way — the buffers stay merged.
  const groupRanges = new WeakMap();
  /* A SLICE OF A MERGED BUFFER, HIDDEN OR RESTORED. With its CPU array (the
     desktop, or before the first upload) the verts are stashed and zeroed in
     JS and re-uploaded. In the streamed (phone) city a merged mesh keeps no
     CPU copy once it is on the GPU (core/citystream.js freeStaticArrays):
     then the slice is read back from the GPU buffer (WebGL2
     getBufferSubData), zeroed there, and written back on restore. Hides are
     rare (a wall carved, a building entered), so the sync read is fine. */
  function gpuBuffer(attr) {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    const M = self.__cbzGLAttr, K = M && gl && M.get(gl), b = K && K.get(attr);
    if (!b || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) return null;
    return { gl: gl, buf: b.buffer, type: b.type, wide: b.wide };
  }
  /* READ A GPU-ONLY GEOMETRY BACK (WebGL2), so it can leave the GPU and
     come back: core/farcull.js evicts a far merged mesh by reading its
     buffers into JS (COPY_READ_BUFFER: never disturbs a vertex array
     object's bindings), packing them (core/citystream.js), then disposing.
     Returns true when every attribute and the index are JS arrays again. */
  /* (a normal or a colour of three small numbers lies on the card four to a corner: tools/three/build.mjs. onCard(b, a): how many
     numbers that is; tight(b, d): what was read, three to a corner again, and the floats of a normal that is floats here: b.dir) */
  const onCard = (b, a) => a.count * (b.wide || a.itemSize);
  function tight(b, d) {
    if (!b.wide) return d; const n = d.length / 4, t = b.dir ? new Float32Array(n * 3) : new d.constructor(n * 3);
    if (b.dir) for (let i = 0, s = 0, o = 0; i < n; i++, s += 4, o += 3) { t[o] = d[s] / 127; t[o + 1] = d[s + 1] / 127; t[o + 2] = d[s + 2] / 127; }
    else for (let i = 0, s = 0, o = 0; i < n; i++, s += 4, o += 3) { t[o] = d[s]; t[o + 1] = d[s + 1]; t[o + 2] = d[s + 2]; }
    return t;
  }
  // and the other way: a run of numbers, three to a corner, as it lies on the card (g: gpuBuffer), and where it starts and how long it is
  const lies = (g, i) => g.wide ? i / 3 * 4 : i;
  function asLaid(g, d) {
    if (!g.wide) return d; const n = d.length / 3, t = new d.constructor(n * 4);
    for (let i = 0, s = 0, o = 0; i < n; i++, s += 3, o += 4) { t[o] = d[s]; t[o + 1] = d[s + 1]; t[o + 2] = d[s + 2]; }
    return t;
  }
  function readBack(attr, gl) {
    const M = self.__cbzGLAttr, K = M && M.get(gl), b = K && K.get(attr);
    if (!b || !b.buffer) return false;
    const n = onCard(b, attr);
    const T = b.type === 5126 ? Float32Array : b.type === 5125 ? Uint32Array : b.type === 5123 || b.type === 5131 ? Uint16Array : b.type === 5121 ? Uint8Array : b.type === 5120 ? Int8Array : b.type === 5122 ? Int16Array : null;
    if (!T) return false;
    const dst = new T(n);
    gl.bindBuffer(gl.COPY_READ_BUFFER, b.buffer);
    gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, dst);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    attr.array = tight(b, dst);
    return true;
  }
  // Quantized normalized Int16 positions live in [-1, 1] local space;
  // de-normalize to Float32 so raw-array readers (city/collapse.js viewOf)
  // AND getX() readers both see identical [-1, 1] floats.
  function wideAgain(a) {
    if (!a.normalized || !(a.array instanceof Int16Array)) return;
    const q = a.array, f = roomy(Float32Array, q.length);
    for (let i = 0; i < q.length; i++) f[i] = q[i] / 32767;
    a.array = f;
    a._normalizationScale = 1;
  }
  /* THE SAME, AND NOBODY WAITS. Asked for straight away the card answers when it has done all it was told before: 69 ms in the
     step a shell hit a house (looks/tour/gc, 24 Dec 2026). Here it copies what is wanted into buffers made to be read, a fence
     goes behind that, and they are read when it has passed: two or three frames later, a millisecond.
       yield* CBZ.batchFetchSteps(geos, late)   yields CBZ.WAIT while there is nothing to do but wait (no use asking again in
                    this frame). late() true: whoever is behind it cannot wait after all: it ends there. -> [[geometry, the
                    attributes that came]], for whoever gives them up again. Whatever did not come is asked for as ever. */
  CBZ.WAIT = "wait";
  const awayNow = (a) => !!a && !a.isInterleavedBufferAttribute && !a._cbzQ && !a._cbzQn && !a._cbzPkIndex && (a._cbzGO || a._cbzHeld ? !a._cbzArr && !a._cbzZ : !a.array);
  /* (THE WAIT HAS AN END, one for all of it: eight steps or 0.3 s, three or 0.1 s when `soon` says somebody stands waiting. A
     fence is only seen to have passed between two tasks of the page: a film's steps run inside one, a slow card is never
     free; each index waited its own twelve steps, and a struck tower was not cut for half a minute. Then it is read,
     whatever the card is at.) */
  CBZ.batchFetchSteps = function* (geos, late, soon) {
    const got = [], R = CBZ.renderer, gl = R && R.getContext && R.getContext(), M = self.__cbzGLAttr;
    if (!gl || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext) || !gl.fenceSync || !M || !M.get(gl)) return got;
    const K = M.get(gl), ask = [], had = new Set();
    for (const g of geos) {
      if (!g || had.has(g) || !g.attributes) continue; had.add(g);
      const L = []; for (const k in g.attributes) if (awayNow(g.attributes[k])) L.push(g.attributes[k]); if (awayNow(g.index)) L.push(g.index);
      for (const a of L) {
        const b = K.get(a), T = b && b.buffer && ({ 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5131: Uint16Array, 5121: Uint8Array, 5120: Int8Array, 5122: Int16Array })[b.type]; if (!T) continue;
        const n = onCard(b, a);
        /* AN INDEX IS READ WHERE IT LIES, when the fence has passed. WebGL keeps index buffers and all others apart: copied into
           a plain buffer it is refused with an error nobody reads, and the noughts of the empty copy came back as the index:
           every triangle of a street's mouldings and rooms was one corner three times over, and a struck house stood there as a
           bare box. Copied into another INDEX buffer it was worse: the films of 24 Dec 2026 are black from the first hit on, the
           browser had lost the card. (The copy alone does no harm, film/events/probe_card.js; done here, in the game, it did, and
           without it the same film is whole. Why, nobody knows: do not bring it back.) So nothing is copied. (A phone keeps its indices here, core/drawpack.js.) */
        if (a === g.index) { ask.push({ g: g, a: a, was: b.buffer, buf: null, T: T, n: n, v: a.version }); continue; }
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, buf); gl.bufferData(gl.COPY_WRITE_BUFFER, n * T.BYTES_PER_ELEMENT, gl.STREAM_READ);
        gl.bindBuffer(gl.COPY_READ_BUFFER, b.buffer); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, n * T.BYTES_PER_ELEMENT);
        ask.push({ g: g, a: a, was: b.buffer, buf: buf, T: T, n: n, v: a.version });
      }
    }
    gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    if (!ask.length) return got;
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    let s = gl.TIMEOUT_EXPIRED, bytes = 0, steps = 0; const t0 = performance.now();
    const patient = function () { const h = soon && soon(); return steps < (h ? 3 : 8) && performance.now() - t0 < (h ? 100 : 300); };
    try {
      while (s === gl.TIMEOUT_EXPIRED && patient()) { if (late && late()) return got; steps++; yield CBZ.WAIT; s = gl.clientWaitSync(f, gl.SYNC_FLUSH_COMMANDS_BIT || 1, 0); }
      if (s === gl.WAIT_FAILED && gl.WAIT_FAILED != null || gl.isContextLost()) return got;
      while (patient() && CBZ.cardFree && !CBZ.cardFree()) { steps++; if (late && late()) return got; yield CBZ.WAIT; }      // (nor behind the last picture: core/loop.js)
      for (const q of ask) {
        const b = K.get(q.a); if (q.a.version !== q.v || !b || b.buffer !== q.was || !awayNow(q.a)) continue;      // (written again, or fetched by somebody else meanwhile)
        if (!q.buf) { yield; while (patient() && CBZ.cardFree && !CBZ.cardFree()) { steps++; if (late && late()) return got; yield CBZ.WAIT; } if (q.a.version !== q.v || K.get(q.a) !== b || b.buffer !== q.was || !awayNow(q.a)) continue; }      // (one a step, and not behind the last picture while there is time)
        const d = new q.T(q.n); gl.bindBuffer(gl.COPY_READ_BUFFER, q.buf || b.buffer); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, d); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
        // (what came back is looked at: an index or a shape of nothing but noughts did not come, and is asked for as ever)
        if ((q.a === q.g.index || q.a === q.g.attributes.position) && d.length > 9) { let z = 0; while (z < d.length && !d[z]) z++; if (z >= d.length) continue; }
        q.a.array = tight(b, d); if (q.a === q.g.attributes.position) wideAgain(q.a);
        let e = got.find(function (x) { return x[0] === q.g; }); if (!e) got.push(e = [q.g, []]); e[1].push(q.a);
        if ((bytes += d.byteLength) > 1e6) { bytes = 0; yield; }
      }
    } finally { try { gl.deleteSync(f); } catch (e) {} for (const q of ask) if (q.buf) gl.deleteBuffer(q.buf); }
    return got;
  };
  CBZ.batchReadbackGeo = function (g) {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    if (!gl || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) return false;
    try {
      for (const k in g.attributes) {
        const a = g.attributes[k];
        if (a && !a.array && !a._cbzQ && !a._cbzQn) {
          if (!readBack(a, gl)) return false;
          if (k === "position") wideAgain(a);
        }
      }
      if (g.index && !g.index.array && !readBack(g.index, gl)) return false;
    } catch (e) { return false; }
    return true;
  };
  /* ONE COPY, AND IT COMES BACK WHEN SOMEBODY READS IT. three keeps every
     attribute's array in JS after uploading it, so a static mesh costs its
     vertices twice (the Isles: ~190 MB of CPU copies on one island, both
     islands' worth during a flight between them). CBZ.gpuOnlyAttrs(geo,
     names) makes the named attributes GPU-only once they are uploaded: their
     `array` becomes an accessor that answers from a JS copy while there is
     one and, when there is none, reads the GPU buffer back (WebGL2
     getBufferSubData, one synchronous read) and keeps it while it is being
     read. So EVERY reader keeps working unchanged, whatever it is: a wall
     decal cut from the wall's own triangles (systems/surfacedecal.js reads
     the host's normals), a bullet's impact colour (systems/fpsmode.js
     surfaceAt reads the hit face's vertex colours), a collapse, debris, a
     clone, computeVertexNormals. A copy nobody has read for READ_TTL frames
     goes again (only once three holds its current version: a reader that
     WROTE it and flagged needsUpdate keeps it until that upload is done).
     Only normals and colours are offered: raycasts read position, index and
     uv on every test (r128 Mesh.raycast), so those stay in JS. WebGL1 has
     no readback. Keep a recoverable copy even on WebGL2. */
  const GO = { live: new Set(), tick: 0, dropped: 0, droppedMB: 0, reads: 0, readMB: 0, readMs: 0 };
  const READ_TTL = CBZ.isMobileDevice ? 120 : 480;
  CBZ.gpuOnlyStats = GO;
  function goGL() {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    return gl && typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext && self.__cbzGLAttr ? gl : null;
  }
  function goRead(a) {
    const gl = goGL(), K = gl && self.__cbzGLAttr.get(gl), b = K && K.get(a);
    if (!b || !b.buffer) return null;
    const T = b.type === 5126 ? Float32Array : b.type === 5125 ? Uint32Array : b.type === 5123 || b.type === 5131 ? Uint16Array : b.type === 5121 ? Uint8Array : b.type === 5120 ? Int8Array : b.type === 5122 ? Int16Array : null;
    if (!T) return null;
    const t0 = performance.now();
    const dst = roomy(T, onCard(b, a));
    gl.bindBuffer(gl.COPY_READ_BUFFER, b.buffer);
    gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, dst);
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    GO.reads++; GO.readMB += dst.byteLength / 1048576; GO.readMs += performance.now() - t0;
    return tight(b, dst);
  }
  // (shared accessors, never a closure per attribute: see world/island_shops.js vendorOfPost)
  const GO_ARRAY = {
    configurable: true, enumerable: true,
    get: function () {
      if (this._cbzMake !== undefined) return (this.array = this._cbzMake());
      let v = this._cbzArr;
      if (!this._cbzHeld && !this._cbzGO) return v;
      if (v == null) {
        if (this._cbzZ) { v = CBZ.held.open(this); if (this._cbzGO) GO.live.add(this); }        // (packed, core/heldpack.js)
        else if (this._cbzGone && this._cbzGO) {
          v = goRead(this);
          if (v) { this._cbzArr = v; this._cbzGone = false; GO.live.add(this); }
        }
      }
      this._cbzSeen = GO.tick;
      return v;
    },
    set: function (v) {
      if (this._cbzMake !== undefined) this._cbzMake = this._cbzDelta = undefined;
      this._cbzArr = v;
      if (!this._cbzHeld && !this._cbzGO) return;
      if (this._cbzWas) CBZ.held.drop(this); this._cbzGone = !v;             // (what lay packed for it is nobody's any more)
      if (v && this._cbzGO) GO.live.add(this); else GO.live.delete(this);
    },
  };
  CBZ.arrayDoor = GO_ARRAY;             // (core/heldpack.js hangs the same one on other things it packs)
  if (THREE.BufferAttribute) Object.defineProperty(THREE.BufferAttribute.prototype, "array", GO_ARRAY);
  // The array that stands open under `array`, or null where asking for it would do work: packed, on the
  // card alone, or made at the first read (_cbzMake).
  CBZ.rawArray = (a) => (a._cbzHeld || a._cbzGO || a._cbzPkIndex ? null : a._cbzArr || null);
  function goDrop(a) {
    if (a._cbzZ) { GO.live.delete(a); return true; }                                             // (packed already, core/heldpack.js)
    const gl = goGL(), K = gl && self.__cbzGLAttr.get(gl), b = K && K.get(a);
    if (!b || !b.buffer || b.version !== a.version || !a._cbzArr) return false;   // not on the GPU as it stands
    if (CBZ.held && CBZ.held.after(a)) { GO.live.delete(a); return true; }                       // (packed instead: nobody has to fetch it back)
    // The GPU is not a durable store. Keep uncompressible attributes.
    GO.live.delete(a);
    return true;
  }
  // (r128 calls the upload hook from inside createBuffer, before it files
  // the buffer: the drop waits for the next frame's sweep)
  const goPend = [];
  function goUploaded() { const p = this._cbzPrevCb; if (p) p.apply(this, arguments); goPend.push(this); }
  CBZ.gpuOnlyAttrs = function (g, names) {
    if (!g || !g.attributes) return 0;
    if (CBZ.putAway) CBZ.putAway(g);                 // (whoever gives them to the card has finished the shape)
    if (!goGL()) return 0;
    let n = 0;
    for (const k of names) {
      const a = k === "index" ? g.index : g.attributes[k];
      if (!a || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute || a._cbzGO || a._cbzMake || a.usage !== 35044) continue;
      if (a._cbzHeld ? !(a._cbzArr || a._cbzZ) : !a.array) continue;                 // (_cbzHeld: the door hangs already, core/heldpack.js)
      a._cbzGO = true;
      a._cbzGone = false; a._cbzSeen = GO.tick;
      // (r128 gives every attribute a no-op upload hook; whatever is there still runs, first)
      if (a._cbzUploaded) goPend.push(a); else { a._cbzPrevCb = a._cbzUploadCb || null; a.onUpload(goUploaded); }
      n++;
    }
    return n;
  };
  // the read-back copies nobody is reading any more go again
  function goSweep() {
    GO.tick++;
    if (goPend.length) { for (let i = 0; i < goPend.length; i++) if (!goDrop(goPend[i]) && goPend[i]._cbzArr) GO.live.add(goPend[i]); goPend.length = 0; }
    if ((GO.tick & 63) || !GO.live.size) return;
    for (const a of GO.live) if (GO.tick - (a._cbzSeen || 0) > READ_TTL) goDrop(a);
  }
  if (CBZ.onAlways) CBZ.onAlways(99.96, goSweep); else if (CBZ.onUpdate) CBZ.onUpdate(99.96, goSweep);
  /* ASYNC EVICTION QUEUE. getBufferSubData is a synchronous round trip; read
     straight away it waits for every queued GPU command (several ms on a
     phone, measured by the orchestrator's concern). So an eviction is QUEUED:
     a fence goes into the command stream, and only once the GPU has passed
     it (polled, never waited on) is ONE geometry read back per frame, timed.
     A mesh shown again before its turn simply keeps its GPU buffers. */
  const evictQ = [];
  let fence = null, fenceFlushed = false, fenceAge = 0, busyAge = 0;
  let _evCamX = NaN, _evCamZ = NaN, _evCooldown = 0;
  const RB = { queued: 0, done: 0, skipped: 0, ms: 0, maxMs: 0, avgMs: 0 };
  CBZ.readbackStats = RB;
  // (fail: it did not come to that; the card keeps it, and whoever asked may ask again)
  CBZ.batchQueueEvict = function (g, stillHidden, done, fail) {
    evictQ.push({ g: g, hidden: stillHidden, done: done, fail: fail }); RB.queued++;
  };
  /* CHUNKED: a whole merged tile in one getBufferSubData cost 10-25 ms even
     after the fence (measured, M1); so each frame reads at most CHUNK bytes
     of the current item, into its destination arrays, and the item is
     finished (packed, released) when its last chunk lands. */
  const CHUNK = 256 * 1024;
  const FALLBACK_CHUNK = 64 * 1024;
  let cur = null;
  CBZ.resetBatchReadbacks = function () {
    fence = null; fenceFlushed = false; fenceAge = busyAge = 0;
    if (cur) { const item = cur.it; cur = null; skip(item); }
    for (const it of evictQ.splice(0)) skip(it);
  };
  function skip(it) { RB.skipped++; if (it && it.fail) { try { it.fail(it.g); } catch (e) {} } }
  /* WHAT CAME BACK IS LOOKED AT before the card gives its copy up. A buffer that was deleted while
     it was being fetched, a card that has been lost: getBufferSubData throws nothing, it leaves the
     noughts that were there, and a block of the city was one point at its own middle for good. */
  function cameBack(cur, gl) {
    const g = cur.it.g, M = self.__cbzGLAttr, K = M && M.get(gl); if (gl.isContextLost && gl.isContextLost()) return false;
    for (const P of cur.parts) {
      const b = K && K.get(P.a); if (!b || b.buffer !== P.buf) return false;
      if (P.a !== g.attributes.position && P.a !== g.index || P.dst.length < 9) continue;
      let i = 0; while (i < P.dst.length && !P.dst[i]) i++; if (i >= P.dst.length) return false;
    }
    return true;
  }
  function startItem(it, gl) {
    const g = it.g, parts = [];
    const M = self.__cbzGLAttr, K = M && M.get(gl);
    const add = function (a) {
      // (_cbzPkIndex: core/drawpack.js keeps it in JS. One that is on the card alone is what this is for: never ask it for its array)
      if (!a || a._cbzPkIndex || (a._cbzGO ? a._cbzArr || a._cbzZ : a.array) || a._cbzQ || a._cbzQn) return true;
      const b = K && K.get(a); if (!b || !b.buffer) return false;
      const T = b.type === 5126 ? Float32Array : b.type === 5125 ? Uint32Array : b.type === 5123 || b.type === 5131 ? Uint16Array : b.type === 5121 ? Uint8Array : b.type === 5120 ? Int8Array : b.type === 5122 ? Int16Array : null;
      if (!T) return false;
      parts.push({ a: a, b: b, buf: b.buffer, dst: roomy(T, onCard(b, a)), off: 0 });
      return true;
    };
    for (const k in g.attributes) if (!add(g.attributes[k])) return null;
    if (g.index && !add(g.index)) return null;
    return { it: it, parts: parts, p: 0 };
  }
  function evictPump(dt) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (cam && CBZ.isMobileDevice) {
      if (_evCamX === _evCamX) {
        const dx = cam.x - _evCamX, dz = cam.z - _evCamZ;
        if (dx * dx + dz * dz > 80 * 80) _evCooldown = 15;
      }
      _evCamX = cam.x; _evCamZ = cam.z;
    }
    if (!evictQ.length && !cur) return;
    if (CBZ.isMobileDevice) {
      if (_evCooldown > 0) { _evCooldown--; return; }
      // (a slow frame waits, but not where memory is short: a phone at 24 frames a second never gave one back)
      if (dt > 0.04 && !(CBZ.memory && CBZ.memory.tight > 1)) return;
    }
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    if (!gl || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) { evictQ.length = 0; cur = null; return; }
    // Desktop has plenty of VRAM — skip GPU eviction readbacks completely to avoid stalls
    if (!CBZ.isMobileDevice) {
      if (fence) { try { gl.deleteSync(fence); } catch (e) {} fence = null; }
      cur = null;
      while (evictQ.length) {
        const it = evictQ.shift(), g = it.g;
        if (g && g.attributes && g.attributes.position && g.attributes.position._cbzUploaded &&
            !(it.hidden && !it.hidden()) && CBZ.geoReuploadable && CBZ.geoReuploadable(g)) {
          try { it.done(g); } catch (e) {} RB.done++;
        } else { RB.skipped++; }
      }
      return;
    }
    // (and never behind the last picture: core/loop.js cardFree; a second of that at most)
    if (CBZ.cardFree && !CBZ.cardFree() && ++busyAge < 60) return;
    // Mobile: poll/arm a fresh fenceSync before every chunk
    if (!fence) { fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); fenceFlushed = false; fenceAge = 0; return; }
    const st = gl.clientWaitSync(fence, fenceFlushed ? 0 : gl.SYNC_FLUSH_COMMANDS_BIT, 0);
    fenceFlushed = true;
    let fallback = false;
    if (st !== gl.ALREADY_SIGNALED && st !== gl.CONDITION_SATISFIED) {
      if (++fenceAge < 16) return;   // wait up to 16 frames for async signal; bounded fallback drains inside sync S.step loops
      fallback = true;
    }
    gl.deleteSync(fence); fence = null; fenceFlushed = false; fenceAge = 0;
    if (!cur) {
      while (evictQ.length && !cur) {
        const it = evictQ.shift(), g = it.g;
        if (!g || !g.attributes || !g.attributes.position || !g.attributes.position._cbzUploaded || (it.hidden && !it.hidden())) { skip(it); continue; }
        if (CBZ.geoReuploadable && CBZ.geoReuploadable(g)) { try { it.done(g); } catch (e) {} RB.done++; continue; }
        cur = startItem(it, gl);
        if (!cur) skip(it);
      }
      if (cur) { fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); fenceFlushed = false; fenceAge = 0; }
      return;
    }
    // a chunk of the current item
    const it = cur.it;
    if (!it.g.attributes.position || !it.g.attributes.position._cbzUploaded || (it.hidden && !it.hidden())) { cur = null; skip(it); return; }
    const t0 = performance.now(); busyAge = 0;
    let budget = fallback ? FALLBACK_CHUNK : CHUNK;
    try {
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      while (budget > 0 && cur.p < cur.parts.length) {
        const P = cur.parts[cur.p], bpe = P.dst.BYTES_PER_ELEMENT, left = P.dst.length - P.off;
        const n = Math.min(left, Math.max(1, (budget / bpe) | 0));
        gl.bindBuffer(gl.COPY_READ_BUFFER, P.buf);
        gl.getBufferSubData(gl.COPY_READ_BUFFER, P.off * bpe, P.dst, P.off, n);
        P.off += n; budget -= n * bpe;
        if (P.off >= P.dst.length) cur.p++;
      }
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    } catch (e) { cur = null; skip(it); return; }
    const ms = performance.now() - t0;
    RB.ms += ms; RB.chunks = (RB.chunks || 0) + 1; RB.avgMs = +(RB.ms / RB.chunks).toFixed(2); if (ms > RB.maxMs) RB.maxMs = +ms.toFixed(2);
    if (cur.p >= cur.parts.length) {
      if (!cameBack(cur, gl)) { RB.wrong = (RB.wrong || 0) + 1; cur = null; skip(it); return; }
      for (const P of cur.parts) {
        P.a.array = tight(P.b, P.dst);
        if (P.a.normalized && P.dst instanceof Int16Array) P.a._normalizationScale = 32767;
      }
      RB.done++;
      try { it.done(it.g); } catch (e) {}
      cur = null;
    } else {
      // arm a fresh fenceSync between chunks (end-of-frame swap flushes GPU queue)
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      fenceFlushed = false; fenceAge = 0;
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.95, evictPump);
  CBZ.batchGpuSliceable = function () {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    return !!(gl && self.__cbzGLAttr && typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext);
  };
  /* A PARKED BUFFER IS HIDDEN IN ITS OWN 16-BIT STEPS. core/citystream.js
     keeps a parked job's merged positions quantized across their box (_cbzQ:
     q, origin o, step s) and no float array at all. A slice hide on one used
     to EXPAND the whole geometry first — every position and normal of the
     tile back to Float32 — and nothing packed it again until the job was
     parked anew, so a nuke condemning the buildings of every parked tile
     inside its 2 km reach re-inflated all of them at once. A zeroed step puts
     every vertex of the slice on the box origin: degenerate triangles that
     rasterize nothing, exactly like the float path's zeros. The stash keeps
     the steps and the box they were cut on, so it restores into whichever
     form the buffer is in by then (floats after an unpark, or steps). */
  function dequant(q, o, sc) {
    const f = roomy(Float32Array, q.length);
    for (let i = 0; i < q.length; i += 3) { f[i] = o[0] + q[i] * sc[0]; f[i + 1] = o[1] + q[i + 1] * sc[1]; f[i + 2] = o[2] + q[i + 2] * sc[2]; }
    return f;
  }
  function stashFloats(holder) {
    const st = holder._stash;
    if (st && st.glBuf) {                       // a GPU-side stash restored into a CPU form (rare)
      const gl = CBZ.renderer && CBZ.renderer.getContext && CBZ.renderer.getContext();
      const f = st.i16 ? new Int16Array(st.n) : new Float32Array(st.n);
      try {
        gl.bindBuffer(gl.COPY_READ_BUFFER, st.glBuf);
        gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, f);
        gl.bindBuffer(gl.COPY_READ_BUFFER, null);
        gl.deleteBuffer(st.glBuf);
      } catch (e) {}
      return tight(st, f);
    }
    return holder._stashQ ? dequant(st, holder._stashQ.o, holder._stashQ.s) : st;
  }
  // one shared run of zeros for GPU slice hides (grown, never per call)
  let _zeros = new Float32Array(0);
  function zeros(n) { if (_zeros.length < n) _zeros = new Float32Array(Math.max(n, _zeros.length * 2)); return _zeros.subarray(0, n); }
  let _zeros16 = new Int16Array(0);
  function zeros16(n) { if (_zeros16.length < n) _zeros16 = new Int16Array(Math.max(n, _zeros16.length * 2)); return _zeros16.subarray(0, n); }
  /* UPLOAD THE SLICE, NOT THE TILE. needsUpdate alone makes three re-send the
     whole attribute (bufferSubData of the full array): one building hidden in
     a street tile re-uploaded every vertex of that tile, and a nuke's teardown
     queue hides one or more buildings a frame for seconds. An update range
     sends just the touched span; several slices hidden in one frame each add
     theirs (three merges them and clears the list once uploaded). Only ranges
     THIS function added are kept: if anything else bumped the attribute since
     (its own full update may still be pending), the list is cleared and three
     uploads the whole array as before. */
  function uploadRange(attr, i0, n) {
    if (attr._cbzRV !== undefined && attr._cbzRV === attr.version) attr.addUpdateRange(i0, n);
    else attr.clearUpdateRanges();
    attr.needsUpdate = true;
    attr._cbzRV = attr.version;
  }
  /* A HOLE IN SOMETHING PACKED IS A NOTE, NOT AN OPENING. The merged corners of a street lie packed (core/heldpack.js), a tenth of their
     size, and to take one house out of them they were opened whole and the house's own corners copied out beside them: a bomb on a city
     opened every street it reached at once, and a phone closed the page for it. The packed ones ARE the copy. The note says which corners
     are gone; the card is told; and whoever does open the array finds the hole in it and the house put by (landCuts). */
  const CUT = { cut: true };
  function noteCut(h, holder, i0, n) { (h._cbzCuts || (h._cbzCuts = [])).push({ h: holder, i0: i0, n: n }); holder._stash = CUT; holder._stashQ = null; }
  function dropCut(h, holder) {
    const L = h && h._cbzCuts; if (!L) return false;
    for (let i = 0; i < L.length; i++) if (L[i].h === holder) { L[i] = L[L.length - 1]; L.pop(); if (!L.length) h._cbzCuts = null; return true; }
    return false;
  }
  CBZ.landCuts = function (h, a) {      // (core/heldpack.js open: h an attribute, or the steps of a parked one)
    const L = h._cbzCuts, q = h.o && h.s; h._cbzCuts = null;
    for (const c of L) if (c.h._stash === CUT) { c.h._stash = a.slice(c.i0, c.i0 + c.n); c.h._stashQ = q ? { o: h.o.slice(), s: h.s.slice() } : null; }
    for (const c of L) a.fill(0, c.i0, c.i0 + c.n);
  };
  // the card's copy of a run of corners: noughts, or what they were
  function sendRun(attr, i0, n, from) {
    const g = gpuBuffer(attr); if (!g || !g.buf) return;
    const i16 = g.type === 5122; g.gl.bindBuffer(g.gl.ARRAY_BUFFER, g.buf);
    g.gl.bufferSubData(g.gl.ARRAY_BUFFER, lies(g, i0) * (i16 ? 2 : 4), from ? asLaid(g, from) : i16 ? zeros16(lies(g, n)) : zeros(n));
  }
  function rangeSet(attr, start, count, hidden, holder, geo, permanent) {
    const i0 = start * 3, n = count * 3;
    if (hidden ? holder._stash : !holder._stash) return true;       // already there
    if (hidden) {
      const Z = attr._cbzZ ? attr : attr._cbzQ && attr._cbzQ._cbzZ && !attr._cbzArr ? attr._cbzQ : null;
      if (Z) {
        noteCut(Z, holder, i0, n); if (Z === attr) sendRun(attr, i0, n);
        if (permanent) holder._stash = PERM_HIDDEN;
        if (geo && CBZ.standChanged) CBZ.standChanged(geo);
        return true;
      }
    } else if (holder._stash === CUT) {
      const H = dropCut(attr, holder) ? attr : dropCut(attr._cbzQ, holder) ? attr._cbzQ : null;
      holder._stash = holder._stashQ = null;
      if (geo && CBZ.standChanged) CBZ.standChanged(geo);
      if (H === attr && attr.array) sendRun(attr, i0, n, attr.array.subarray(i0, i0 + n));
      return true;
    }
    if (geo && CBZ.standChanged) CBZ.standChanged(geo);      // (its corners stand on a sheet of the packer's too, core/drawpack.js)
    const Q = !attr.array && attr._cbzQ;
    if (Q) {
      if (hidden) {
        if (permanent) { holder._stash = PERM_HIDDEN; holder._stashQ = null; }
        else { holder._stash = Q.q.slice(i0, i0 + n); holder._stashQ = { o: Q.o.slice(), s: Q.s.slice() }; }
        Q.q.fill(0, i0, i0 + n);
      } else {
        const P = holder._stashQ;
        if (P && P.o[0] === Q.o[0] && P.o[1] === Q.o[1] && P.o[2] === Q.o[2] && P.s[0] === Q.s[0] && P.s[1] === Q.s[1] && P.s[2] === Q.s[2]) {
          Q.q.set(holder._stash, i0);
        } else {
          const f = stashFloats(holder);
          for (let i = 0; i < n; i += 3) for (let c = 0; c < 3; c++) {
            Q.q[i0 + i + c] = Math.max(0, Math.min(65535, Math.round((f[i + c] - Q.o[c]) / Q.s[c])));
          }
        }
        holder._stash = null; holder._stashQ = null;
      }
      return true;
    }
    if (attr._cbzGO && attr._cbzGone && !attr._cbzArr ? null : attr.array) {      // (on the card alone: it was fetched back whole for this, below nobody has to)
      if (hidden) {
        if (permanent) { holder._stash = PERM_HIDDEN; holder._stashQ = null; }
        else { holder._stash = attr.array.slice(i0, i0 + n); holder._stashQ = null; }
        attr.array.fill(0, i0, i0 + n);
      } else { attr.array.set(stashFloats(holder), i0); holder._stash = null; holder._stashQ = null; }
      uploadRange(attr, i0, n);
      return true;
    }
    const g = gpuBuffer(attr);
    if (!g) return false;
    const gl = g.gl, i16 = g.type === 5122, bpe = i16 ? 2 : 4, c0 = lies(g, i0), cn = lies(g, n);
    if (hidden && permanent) {
      gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, c0 * bpe, i16 ? zeros16(cn) : zeros(cn));
      holder._stash = PERM_HIDDEN; holder._stashQ = null;
      return true;
    }
    /* GPU TO GPU, NO READBACK. The slice used to be read back to JS with
       getBufferSubData before it was zeroed, and that call cannot return until
       the GPU has finished every command already queued: a full pipeline
       drain per hidden range. "Hides are rare" stopped being true the day a
       nuke started tearing a building down every frame (each one several
       ranges), with the heaviest frames in the game in flight. The verts are
       now copied into a small stash buffer on the GPU (copyBufferSubData is
       queued like a draw) and copied back on restore. */
    if (hidden) {
      const st = gl.createBuffer();
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, st);
      gl.bufferData(gl.COPY_WRITE_BUFFER, cn * bpe, gl.STATIC_COPY);
      gl.bindBuffer(gl.COPY_READ_BUFFER, g.buf);
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, c0 * bpe, 0, cn * bpe);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, c0 * bpe, i16 ? zeros16(cn) : zeros(cn));
      holder._stash = { glBuf: st, n: cn, i16: i16, wide: g.wide }; holder._stashQ = null;
    } else {
      const st = holder._stash;
      if (st && st.glBuf) {
        gl.bindBuffer(gl.COPY_READ_BUFFER, st.glBuf);
        gl.bindBuffer(gl.COPY_WRITE_BUFFER, g.buf);
        gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, c0 * bpe, cn * bpe);
        gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
        gl.deleteBuffer(st.glBuf);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, g.buf);
        gl.bufferSubData(gl.ARRAY_BUFFER, c0 * bpe, asLaid(g, stashFloats(holder)));
      }
      holder._stash = null; holder._stashQ = null;
    }
    return true;
  }
  function addRange(top, entry) {
    if (!top) return;
    let arr = groupRanges.get(top);
    if (!arr) { arr = []; groupRanges.set(top, arr); }
    arr.push(entry);
    if (entry.mesh && entry.mesh._cbzRoom) entry.mesh._cbzRoom.ranges.push(entry);
  }
  // a room recipe that is not built has no vertices to zero: the hide is a
  // mark, applied when the room is built (buildRoom)
  const ROOM_HIDDEN = { room: true };
  const PERM_HIDDEN = { perm: true };
  function roomUnbuilt(e) { const R = e.mesh._cbzRoom; return !!(R && !R.built); }
  /* keep (optional): a Set of this group's entries left as they are — the
     ones city/collapse.js goes on drawing a struck building's coarse storeys
     from (it hides what it cut out of them itself, batchTriHide / batchWallHide) */
  /* A building torn down or put back (demolition, a strike, a collapse's
     swap, a restore) says so through these two: city/buildings.js keeps a far
     shell's unbuilt storeys from coming back into a building that is down. */
  function shellDown(top, down) { if (CBZ.cityShellDown && top) { try { CBZ.cityShellDown(top, down); } catch (e) {} } }
  CBZ.batchHideGroup = function (top, keep, permanent) {
    shellDown(top, true);
    if (top && !keep && top.userData) top.userData._cbzGroupHidden = true;
    const arr = groupRanges.get(top);
    if (!arr) return 0;
    let n = 0;
    for (const e of arr) {
      if (keep && keep.has(e)) continue;
      if (e.whole) { if (e.mesh.visible) { e.mesh.visible = false; n++; } continue; }
      if (e._stash) continue;                       // already hidden
      if (roomUnbuilt(e)) { e._stash = ROOM_HIDDEN; n++; continue; }
      if (rangeSet(e.mesh.geometry.attributes.position, e.start, e.count, true, e, e.mesh.geometry, !!permanent)) n++;
    }
    return n;
  };
  /* The merged ranges a top group owns (read-only): city/collapse.js reads a
     building's inert deco back out of the shared buffers when it cuts the
     building into structural chunks (the deco no longer exists as meshes in
     the group once it is merged here). */
  CBZ.batchRangesOf = function (top) { return groupRanges.get(top) || null; };
  CBZ.batchShowGroup = function (top) {
    shellDown(top, false);
    if (top && top.userData) top.userData._cbzGroupHidden = false;
    const arr = groupRanges.get(top);
    if (!arr) return 0;
    let n = 0;
    for (const e of arr) {
      if (e.whole) {
        // (packed while it was away, core/farcull.js: three would skip it)
        if (e.mesh.geometry && e.mesh.geometry._cbzNoDraw && CBZ.geoExpandAll) CBZ.geoExpandAll(e.mesh.geometry);
        if (!e.mesh.visible) { e.mesh.visible = true; n++; }
        continue;
      }
      if (!e._stash || e._stash === PERM_HIDDEN) continue;
      if (roomUnbuilt(e) || e._stash === ROOM_HIDDEN) { e._stash = null; e._stashQ = null; n++; continue; }
      if (rangeSet(e.mesh.geometry.attributes.position, e.start, e.count, false, e, e.mesh.geometry)) n++;
    }
    return n;
  };
  CBZ.batchForgetUnder = function (root) {
    if (!root) return 0;
    const dead = new Set(), deadGeos = new Set();
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    const delGL = function (st) {
      if (gl && st && st.glBuf && typeof gl.deleteBuffer === "function") {
        try { gl.deleteBuffer(st.glBuf); } catch (e) {}
        st.glBuf = null;
      }
    };
    root.traverse(function (c) {
      dead.add(c);
      if (c.isMesh) {
        c._cbzDead = true;
        if (c.geometry) deadGeos.add(c.geometry);
      }
      const arr = groupRanges.get(c);
      if (arr) {
        for (let i = 0; i < arr.length; i++) delGL(arr[i] && arr[i]._stash);
        groupRanges.delete(c);
      }
      const ws = wallSlices.get(c);
      if (ws) { delGL(ws._stash); wallSlices.delete(c); }
    });
    if (interiorMeshes.length) {
      let w = 0;
      for (let i = 0; i < interiorMeshes.length; i++) {
        const it = interiorMeshes[i], m = it && it.deref ? it.deref() : it;
        if (!m || m._cbzDead || dead.has(m)) continue;
        interiorMeshes[w++] = it;
      }
      interiorMeshes.length = w;
    }
    for (let i = lazyQueue.length - 1; i >= 0; i--) {
      const rec = lazyQueue[i], g = rec && rec.b && rec.b.group;
      if (g && dead.has(g)) { lazyGone(rec); lazyQueue.splice(i, 1); }
    }
    for (let i = lazyLoose.length - 1; i >= 0; i--) {
      const rec = lazyLoose[i], g = rec && rec.b && rec.b.group;
      if (g && dead.has(g)) { lazyGone(rec); lazyLoose.splice(i, 1); }
    }
    if (lazyWork && dead.has(lazyWork.rec.b.group)) lazyGone(lazyWork.rec);
    if (deadGeos.size) {
      for (let i = evictQ.length - 1; i >= 0; i--) {
        if (evictQ[i] && deadGeos.has(evictQ[i].g)) evictQ.splice(i, 1);
      }
      if (cur && cur.it && deadGeos.has(cur.it.g)) {
        cur = null;
        if (fence) { if (gl) try { gl.deleteSync(fence); } catch (e) {} fence = null; fenceFlushed = false; fenceAge = 0; }
      }
    }
    return dead.size;
  };
  // it up for the wall pass: structural LOS boxes carry a fake-AO `color`
  // vertex attribute (vertexColors:true) — historically the reason the
  // batcher SPARED them (the old hand-rolled merge dropped `color`, so a
  // merged shaded wall rendered black). We now propagate `color`, so a wall
  // is mergeable as long as we bucket coloured + non-coloured separately
  // (a bucket must be homogeneous or BufferGeometryUtils/our splice would
  // mismatch attribute counts). The inert deco pass keeps allowColored=false
  // so its behaviour is byte-identical to before.
  // a material with a word of its own in `defines` (the look of people's cloth and skin, world/materials.js, on a coat on a
  // rail as well) is not only its colour: merged by colour a red shirt is pink
  function worded(mat) { if (mat.defines) for (const k in mat.defines) if (k !== "STANDARD" && k !== "PHYSICAL") return true; return false; }
  function mergeableKey(m, allowColored) {
    const mat = m.material;
    if (!mat || Array.isArray(mat)) return null;
    if (worded(mat)) return null;
    if (mat.map || mat.transparent || mat.opacity < 1) return null;
    // the one ground skin is a shader, not a colour: merged under a shared
    // Lambert it would lose the turf (a lawn back to one flat green)
    if (mat.userData && mat.userData.groundSkin) return null;
    // a ShaderMaterial (pool water, any custom surface) IS its shader: a
    // merge re-materials the bucket by colour and would paint it flat
    if (mat.isShaderMaterial) return null;
    // A depth-ordered surface (ground layer pushed back, decal pulled forward)
    // loses its polygonOffset the moment it is merged under a shared material,
    // and the flat ground it was ordered against z-fights again. Never merge it.
    if (mat.polygonOffset) return null;
    if (mat.emissive && mat.emissive.getHex() !== 0) return null;
    if (!allowColored && mat.vertexColors) return null;   // inert pass never merged shaded boxes
    const geo = m.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return null;
    const hasColor = !!(geo.attributes.color);
    // colour + shadow behaviour + render side + has-color-attr define a
    // visually-identical, attribute-homogeneous bucket
    return [
      mat.color ? mat.color.getHex() : 0,
      m.castShadow ? 1 : 0,
      m.receiveShadow ? 1 : 0,
      mat.side || 0,
      hasColor ? "c" : "p",
    ].join("|");
  }

  // V2 bucket key: NO colour (it gets baked into vertex colours — see
  // mergeGeometriesV2), so a whole palette collapses into one bucket per
  // lighting-identical class. Material TYPE is in the key because Basic
  // (unlit) and Lambert (lit) genuinely shade differently, as is fog
  // participation and side.
  function mergeableKeyV2(m) {
    const mat = m.material;
    if (!mat || Array.isArray(mat)) return null;
    if (worded(mat)) return null;
    if (mat.map || mat.transparent || mat.opacity < 1) return null;
    if (mat.userData && mat.userData.groundSkin) return null;   // see mergeableKey
    if (mat.polygonOffset) return null;                   // see mergeableKey
    if (mat.emissive && mat.emissive.getHex() !== 0) return null;
    if (!(mat.isMeshLambertMaterial || mat.isMeshBasicMaterial)) return null; // Standard/Phong keep their look
    const geo = m.geometry;
    if (!geo || !geo.attributes || !geo.attributes.position) return null;
    return [
      mat.isMeshBasicMaterial ? "B" : "L",
      m.castShadow ? 1 : 0,
      m.receiveShadow ? 1 : 0,
      mat.side || 0,
      mat.fog === false ? 0 : 1,
    ].join("|");
  }

  // shared white vertex-colour materials for V2 merged output, one per class
  const _v2Mats = new Map();
  function v2Material(key) {
    let mt = _v2Mats.get(key);
    if (mt) return mt;
    const [type, , , side, fog] = key.split("|");
    const opts = { color: 0xffffff, vertexColors: true, side: +side, fog: fog === "1" };
    mt = type === "B" ? new THREE.MeshBasicMaterial(opts) : new THREE.MeshLambertMaterial(opts);
    if (key.slice(-2) === "|K") { CBZ.wallSkin.wear(mt); mt._shared = true; mt.userData.stand = CBZ.wallSkin.stand; }
    _v2Mats.set(key, mt);
    return mt;
  }

  // concatenate position/normal/uv (and, when present, the fake-AO `color`)
  // of several (world-baked) non-indexed BufferGeometries into one. Every
  // geometry in `geos` MUST agree on whether it has a `color` attribute —
  // mergeableKey's bucket key guarantees that, so we sample the first.
  // (BufferGeometryUtils.mergeBufferGeometries exists in r128 via the
  // vendored src/vendor/BufferGeometryUtils.js, but the by-hand splice keeps
  // this pass dependency-free and lets us bake world matrices in place.)
  function mergeGeometries(geos) {
    let nPos = 0;
    for (const g of geos) nPos += g.attributes.position.count;
    const hasColor = !!(geos[0] && geos[0].attributes.color);
    const pos = roomy(Float32Array, nPos * 3);
    const nrm = roomy(Int8Array, nPos * 3);
    const uv = roomy(Float32Array, nPos * 2);
    const col = hasColor ? roomy(Uint8Array, nPos * 3) : null;
    let op = 0, ou = 0;
    for (const g of geos) {
      const pa = g.attributes.position, p = pa.array, plen = pa.count * 3;
      if (pa.isFloat16BufferAttribute) {
        for (let vi = 0; vi < pa.count; vi++) {
          pos[op + vi * 3] = pa.getX(vi);
          pos[op + vi * 3 + 1] = pa.getY(vi);
          pos[op + vi * 3 + 2] = pa.getZ(vi);
        }
      } else if (pa.normalized && !(p instanceof Float32Array) && !(p instanceof Float64Array)) {
        const ps = p instanceof Int16Array ? 1 / 32767 : p instanceof Int8Array ? 1 / 127 : p instanceof Uint16Array ? 1 / 65535 : p instanceof Uint8Array ? 1 / 255 : 1;
        for (let i = 0; i < plen; i++) pos[op + i] = p[i] * ps;
      } else {
        pos.set(p, op);
      }
      const na = g.attributes.normal;
      if (na && na.array) {
        const n = na.array;
        if (na.normalized && n instanceof Int8Array) {
          nrm.set(n.subarray(0, plen), op);
        } else {
          const ns = na.normalized && n instanceof Int16Array ? 1 / 32767 : 1;
          for (let i = 0; i < plen; i++) {
            const v = Math.round(n[i] * ns * 127);
            nrm[op + i] = v < -127 ? -127 : v > 127 ? 127 : v;
          }
        }
      } else {
        for (let i = op, e = op + plen; i < e; i += 3) { nrm[i] = 0; nrm[i + 1] = 127; nrm[i + 2] = 0; }
      }
      const t = g.attributes.uv ? g.attributes.uv.array : null;
      if (t) uv.set(t, ou);
      if (col) {
        const ca = g.attributes.color;
        if (ca && ca.array) {
          const c = ca.array;
          if (ca.normalized && c instanceof Uint8Array) {
            col.set(c.subarray(0, plen), op);
          } else {
            const cs = ca.normalized && !(c instanceof Float32Array) && !(c instanceof Float64Array) ? 1 / 255 : 1;
            for (let i = 0; i < plen; i++) {
              const v = Math.round(c[i] * cs * 255);
              col[op + i] = v < 0 ? 0 : v > 255 ? 255 : v;
            }
          }
        } else {
          for (let i = op, e = op + plen; i < e; i++) col[i] = 255;  // missing → full-bright (no-op multiply)
        }
      }
      op += plen;
      ou += g.attributes.position.count * 2;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    if (col) out.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    return out;
  }

  // Split a large bucket into <=65535-vertex chunks so every merged geometry
  // uses a 16-bit Uint16Array index buffer instead of Uint32Array (50% smaller).
  const MAX_CHUNK_VERTS = 65535;
  function splitChunks(meshes, tops) {
    let total = 0;
    for (let i = 0; i < meshes.length; i++) total += meshes[i].geometry.attributes.position.count;
    if (total <= MAX_CHUNK_VERTS) return [{ meshes: meshes, tops: tops }];
    const chunks = [];
    let cm = [], ct = [], cv = 0;
    for (let i = 0; i < meshes.length; i++) {
      const vc = meshes[i].geometry.attributes.position.count;
      if (cv > 0 && cv + vc > MAX_CHUNK_VERTS) {
        chunks.push({ meshes: cm, tops: ct });
        cm = []; ct = []; cv = 0;
      }
      cm.push(meshes[i]);
      ct.push(tops[i]);
      cv += vc;
    }
    if (cm.length) chunks.push({ meshes: cm, tops: ct });
    return chunks;
  }

  // Pack world-space Float32 positions into local normalized Int16Array (6 B/vert
  // vs 12 B/vert) with a uniform mesh scale s >= 1 (so normals stay undistorted
  // and core/farcull.js's Math.max(scale.x, scale.z, 1) radius is exact).
  // Capped at maxHalf <= 64 (<= 1.95 mm precision across a 112 m tile, <= 0.5 mm
  // inside a building); wider buckets keep Float32 untouched.
  function quantizePosition(pos, nPos, maxHalfLimit) {
    if (!nPos) return null;
    const lim = maxHalfLimit || 64;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    const len = nPos * 3;
    for (let i = 0; i < len; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const hx = (maxX - minX) * 0.5, hy = (maxY - minY) * 0.5, hz = (maxZ - minZ) * 0.5;
    const maxHalf = Math.max(hx, hy, hz);
    if (!isFinite(maxHalf) || maxHalf > lim) return null;
    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    const s = Math.max(maxHalf, 1);
    const inv = 32767 / s;
    const q = roomy(Int16Array, len);
    for (let i = 0; i < len; i += 3) {
      let qx = Math.round((pos[i] - cx) * inv);
      let qy = Math.round((pos[i + 1] - cy) * inv);
      let qz = Math.round((pos[i + 2] - cz) * inv);
      q[i] = qx < -32767 ? -32767 : qx > 32767 ? 32767 : qx;
      q[i + 1] = qy < -32767 ? -32767 : qy > 32767 ? 32767 : qy;
      q[i + 2] = qz < -32767 ? -32767 : qz > 32767 ? 32767 : qz;
    }
    return { attr: new THREE.BufferAttribute(q, 3, true), cx: cx, cy: cy, cz: cz, s: s };
  }

  /* THE BOX AND THE BALL OF A MERGED MESH, FROM ITS NUMBERS. Three asks for every corner
     through three calls and a division each, twice over; this is the same two results, to
     the last bit, in half the time (3.1 ms and 1.5 for a full bucket's 65,000). */
  function bounds(g) {
    const a = g.attributes.position, p = a && a.array;
    if (!p || a.itemSize !== 3 || !(p instanceof Float32Array || (p instanceof Int16Array && a.normalized))) { g.computeBoundingBox(); g.computeBoundingSphere(); return; }
    const n = a.count * 3, d = p instanceof Int16Array ? 32767 : 1;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const B = g.boundingBox || (g.boundingBox = new THREE.Box3()), S = g.boundingSphere || (g.boundingSphere = new THREE.Sphere());
    B.min.set(x0 / d, y0 / d, z0 / d); B.max.set(x1 / d, y1 / d, z1 / d); B.getCenter(S.center);
    const cx = S.center.x, cy = S.center.y, cz = S.center.z; let r2 = 0;
    for (let i = 0; i < n; i += 3) { const x = p[i] / d - cx, y = p[i + 1] / d - cy, z = p[i + 2] / d - cz, q = x * x + y * y + z * z; if (q > r2) r2 = q; }
    S.radius = Math.sqrt(r2);
  }
  CBZ.geoBounds = bounds;
  // V2 merge: ALWAYS emits a colour attribute = (existing colour attr or 1) ×
  // that mesh's material colour, so one white shared material renders every
  // source colour identically (lambert/basic multiply colour and vColor).
  // `tints` is parallel to `geos`: the source material colour per geometry.
  /* THE MERGE THAT DOES NOT TRIPLE THE WORLD.
     Measured 2026-09-01 (tools/load-profile.mjs WEIGHT, then a per-geometry
     probe): the merged "batch-inert" buckets held 215 MB of vertex data — one
     112 m tile was 1.3 MILLION vertices / 55 MB — and the whole visible scene
     358 MB, every byte of which sits in the JS process AND is uploaded to the
     GPU as the player turns. That is the load that killed the tab at "99%".
     Three reasons the old mergeGeometriesV2 was that fat, each fixed here:
       1. it de-indexed every source (toNonIndexed): a box became 36 verts
          instead of 24, a 16x12 sphere 1,152 instead of 221 — the merged copy
          keeps the source indices, offset into one Uint16/Uint32 index buffer.
       2. it stored normals and colours as float32 (12 B each): normals are
          Int8 normalized (3 B), colours Uint8 normalized (3 B). Lambert
          normalizes the normal in the vertex shader; 8 bits of tint is what
          the screen shows anyway. 44 B/vertex -> 18 B/vertex.
       3. it emitted a uv attribute for materials that, by mergeableKeyV2's own
          rule, have no map. Gone.
     Also: no clone()/applyMatrix4() temporaries per source mesh — the world
     bake is done while copying, so the build makes ONE allocation per bucket
     instead of three per mesh (less GC inside the 15-30 s freeze).
     Contract kept: vertices are concatenated in mesh order, so the per-wall /
     per-group slice ledgers (vertex offset + count, used by batchWallHide and
     batchHideGroup to zero a slice's positions) mean exactly what they did. */
  const _nm3 = new THREE.Matrix3();
  const _SP = new Float32Array(72), _SN = new Float32Array(72);   // one trim box (city/buildings.js _cbzBoxSource)
  // (a full bucket is 2,700 boxes, 40 ms: it may stop between two of them, run below)
  /* WHAT A CORNER IS MADE OF (core/wallskin.js) goes in the lowest bit of its r and g and the two lowest of its b. Every corner of a building's own
     buckets is written, those with nothing to say as 0. The side of an outer wall that looks into the room (_cbzWallOut, the
     face it belongs to) is plaster, of a colour of its own where the outside is a metal front's (_cbzWallIn). */
  const SKINNED = (key) => !!CBZ.wallSkin && /^L\|[01]\|[01]\|0\|1$/.test(key);
  function writeKinds(m, g, col, o0, o1) {
    const k = CBZ.wallSkin.kindOf(m.material), side = k || m._cbzWallIn != null ? m._cbzWallOut : undefined;
    if (side === undefined) { const r = k & 1, gg = k >> 1 & 1, b = k >> 2; for (let o = o0; o < o1; o += 3) { col[o] = col[o] & 254 | r; col[o + 1] = col[o + 1] & 254 | gg; col[o + 2] = col[o + 2] & 252 | b; } return; }
    const N = g.attributes.normal, ax = side < 2 ? 2 : 0, sg = side & 1 ? 1 : -1, n = N.array;
    const inn = m._cbzWallIn, c = m.material.color, tr = inn == null ? 0 : (inn >> 16 & 255) / 255 / Math.max(c.r, 0.01), tg = inn == null ? 0 : (inn >> 8 & 255) / 255 / Math.max(c.g, 0.01), tb = inn == null ? 0 : (inn & 255) / 255 / Math.max(c.b, 0.01);
    for (let o = o0, i = ax; o < o1; o += 3, i += 3) { const room = n[i] * sg < 0, q = room ? 0 : k;
      if (inn != null && room) { col[o] = Math.min(255, col[o] * tr); col[o + 1] = Math.min(255, col[o + 1] * tg); col[o + 2] = Math.min(255, col[o + 2] * tb); }
      col[o] = col[o] & 254 | q & 1; col[o + 1] = col[o + 1] & 254 | q >> 1 & 1; col[o + 2] = col[o + 2] & 252 | q >> 2; }
  }
  function bakeMergeV2(meshes, quantPos) { const it = bakeSteps(meshes, quantPos, null); let r; do r = it.next(); while (!r.done); return r.value; }
  function* bakeSteps(meshes, quantPos, tired, skinned) {
    let nPos = 0, nIdx = 0;
    const counts = new Array(meshes.length);
    for (let i = 0; i < meshes.length; i++) {
      const g = meshes[i].geometry, pc = g.attributes.position.count;
      counts[i] = pc; nPos += pc; nIdx += g.index ? g.index.count : pc;
    }
    const pos = roomy(Float32Array, nPos * 3);
    const nrm = roomy(Int8Array, nPos * 3);
    const col = roomy(Uint8Array, nPos * 3);
    const idx = nPos > 65535 ? roomy(Uint32Array, nIdx) : roomy(Uint16Array, nIdx);
    let vo = 0, io = 0;
    for (let mi = 0; mi < meshes.length; mi++) {
      if (tired !== null && (mi & 31) === 31 && tired()) { yield; tired(true); }
      const m = meshes[mi], g = m.geometry;
      const e = m.matrixWorld.elements;      // fresh: run() updated the whole subtree once
      const ne = _nm3.getNormalMatrix(m.matrixWorld).elements;
      // (a trim-box source is read box by box below: never touch its arrays)
      const BS = g._cbzBoxSource && !g._cbzBoxSource.built() && !g.attributes.color ? g._cbzBoxSource : null;
      const pa = g.attributes.position, p = BS ? null : pa.array, pc = pa.count;
      const ps = pa && pa.normalized && !(p instanceof Float32Array) && !(p instanceof Float64Array)
        ? (p instanceof Int16Array ? 1 / 32767 : p instanceof Int8Array ? 1 / 127 : p instanceof Uint16Array ? 1 / 65535 : p instanceof Uint8Array ? 1 / 255 : 1) : 1;
      const na = g.attributes.normal, n = BS ? null : (na ? na.array : null);
      const ns = na && na.normalized && !(n instanceof Float32Array) && !(n instanceof Float64Array)
        ? (n instanceof Int8Array ? 1 / 127 : n instanceof Int16Array ? 1 / 32767 : 1) : 1;
      const ca = g.attributes.color, c = BS ? null : (ca ? ca.array : null);
      // a source colour attribute may itself be 8-bit normalized
      const cs = ca && ca.normalized && !(c instanceof Float32Array) && !(c instanceof Float64Array) ? 1 / 255 : 1;
      const tint = m.material && m.material.color;
      const tr = tint ? tint.r : 1, tg = tint ? tint.g : 1, tb = tint ? tint.b : 1;
      // A rotation-only normal matrix keeps unit normals unit: skip the sqrt.
      // (Uniform scale gives a normal matrix that is rotation × 1/s — also
      // handled: we test the column length, not the matrix shape.)
      const cl = ne[0] * ne[0] + ne[1] * ne[1] + ne[2] * ne[2];
      const ortho = ns === 1 && Math.abs(cl - 1) < 1e-4 &&
        Math.abs(ne[3] * ne[3] + ne[4] * ne[4] + ne[5] * ne[5] - 1) < 1e-4 &&
        Math.abs(ne[6] * ne[6] + ne[7] * ne[7] + ne[8] * ne[8] - 1) < 1e-4;
      const o0 = vo * 3, o1 = (vo + pc) * 3;
      // A TRIM-BOX SOURCE whose arrays were never built is read box by box
      // (identical float32 values to its own arrays, no allocation), then the
      // colour fill and the vertex offset below as for any source.
      if (BS) {
        for (let b = 0; b < BS.n; b++) {
          const ti = BS.box(b, _SP, _SN), ob = o0 + b * 72;
          for (let sIdx = 0, o = ob; sIdx < 72; sIdx += 3, o += 3) {
            const x = _SP[sIdx], y = _SP[sIdx + 1], z = _SP[sIdx + 2];
            pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
            pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
            pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
            const nx0 = _SN[sIdx], ny0 = _SN[sIdx + 1], nz0 = _SN[sIdx + 2];
            let nx = ne[0] * nx0 + ne[3] * ny0 + ne[6] * nz0;
            let ny = ne[1] * nx0 + ne[4] * ny0 + ne[7] * nz0;
            let nz = ne[2] * nx0 + ne[5] * ny0 + ne[8] * nz0;
            if (!ortho) { const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }
            const qx = (nx * 127 + (nx < 0 ? -0.5 : 0.5)) | 0;
            const qy = (ny * 127 + (ny < 0 ? -0.5 : 0.5)) | 0;
            const qz = (nz * 127 + (nz < 0 ? -0.5 : 0.5)) | 0;
            nrm[o] = qx < -127 ? -127 : qx > 127 ? 127 : qx;
            nrm[o + 1] = qy < -127 ? -127 : qy > 127 ? 127 : qy;
            nrm[o + 2] = qz < -127 ? -127 : qz > 127 ? 127 : qz;
          }
          const ib = io + b * 36, vb = vo + b * 24;
          for (let j = 0; j < 36; j++) idx[ib + j] = ti[j] + vb;
        }
        const r8 = q8(tr), g8 = q8(tg), b8 = q8(tb);
        for (let o = o0; o < o1; o += 3) { col[o] = r8; col[o + 1] = g8; col[o + 2] = b8; }
        if (skinned) writeKinds(m, g, col, o0, o1);
        io += BS.n * 36;
        vo += pc;
        continue;
      }
      // positions: affine transform, unrolled (handles normalized Int16/Int8 & Float16 sources)
      if (pa && pa.isFloat16BufferAttribute) {
        for (let vi = 0, o = o0; o < o1; vi++, o += 3) {
          const x = pa.getX(vi), y = pa.getY(vi), z = pa.getZ(vi);
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      } else if (ps !== 1) {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const x = p[sIdx] * ps, y = p[sIdx + 1] * ps, z = p[sIdx + 2] * ps;
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      } else {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const x = p[sIdx], y = p[sIdx + 1], z = p[sIdx + 2];
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      }
      // normals: Int8 normalized. (v*127 + 0.5)|0 rounds half away from zero
      // for v>=0 and toward zero for v<0 — within 1 LSB of Math.round, no call.
      if (n) {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const nx0 = n[sIdx] * ns, ny0 = n[sIdx + 1] * ns, nz0 = n[sIdx + 2] * ns;
          let nx = ne[0] * nx0 + ne[3] * ny0 + ne[6] * nz0;
          let ny = ne[1] * nx0 + ne[4] * ny0 + ne[7] * nz0;
          let nz = ne[2] * nx0 + ne[5] * ny0 + ne[8] * nz0;
          if (!ortho) { const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }
          const qx = (nx * 127 + (nx < 0 ? -0.5 : 0.5)) | 0;
          const qy = (ny * 127 + (ny < 0 ? -0.5 : 0.5)) | 0;
          const qz = (nz * 127 + (nz < 0 ? -0.5 : 0.5)) | 0;
          nrm[o] = qx < -127 ? -127 : qx > 127 ? 127 : qx;
          nrm[o + 1] = qy < -127 ? -127 : qy > 127 ? 127 : qy;
          nrm[o + 2] = qz < -127 ? -127 : qz > 127 ? 127 : qz;
        }
      } else {
        for (let o = o0; o < o1; o += 3) { nrm[o] = 0; nrm[o + 1] = 127; nrm[o + 2] = 0; }
      }
      // colours: Uint8 normalized. Most sources have no colour attribute, so
      // the tint is one constant per mesh — three bytes, filled.
      if (c) {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          let r = c[sIdx] * cs * tr * 255 + 0.5, gg = c[sIdx + 1] * cs * tg * 255 + 0.5, b = c[sIdx + 2] * cs * tb * 255 + 0.5;
          col[o] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
          col[o + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg | 0;
          col[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        }
      } else {
        const r8 = q8(tr), g8 = q8(tg), b8 = q8(tb);
        for (let o = o0; o < o1; o += 3) { col[o] = r8; col[o + 1] = g8; col[o + 2] = b8; }
      }
      if (skinned) writeKinds(m, g, col, o0, o1);
      if (g.index) {
        const ia = g.index.array;
        for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo;
        io += ia.length;
      } else {
        for (let k = 0; k < pc; k++) idx[io + k] = vo + k;
        io += pc;
      }
      vo += pc;
    }
    if (tired !== null && tired()) { yield; tired(true); }
    const out = new THREE.BufferGeometry();
    const xform = quantPos ? quantizePosition(pos, nPos, typeof quantPos === "number" ? quantPos : 64) : null;
    out.setAttribute("position", xform ? xform.attr : new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return { geometry: out, counts, xform };
  }

  // ---- WHAT IS IN THE FAT BUCKETS -----------------------------------------
  // Always-on, cheap (a few pushes per bucket): the 12 biggest merged buckets
  // and the 40 biggest single source meshes, by vertex count, with names —
  // so "why is one tile 1.3 M vertices" is a table (CBZ.batchCensus) and not
  // an afternoon. Read it with tools/probe.mjs 'CBZ.batchCensus'.
  const CENSUS_SRC_MIN = 2000;
  function census(bkey, meshes, counts, total) {
    const C = CBZ.batchCensus || (CBZ.batchCensus = { buckets: [], sources: [] });
    C.buckets.push({ key: bkey, meshes: meshes.length, verts: total });
    C.buckets.sort((a, b) => b.verts - a.verts); if (C.buckets.length > 12) C.buckets.length = 12;
    for (let i = 0; i < meshes.length; i++) {
      if (counts[i] < CENSUS_SRC_MIN) continue;
      const m = meshes[i], g = m.geometry;
      let top = m; while (top.parent && top.parent.parent && top.parent.parent.type !== "Scene") top = top.parent;
      C.sources.push({ verts: counts[i], indexed: !!g.index, geo: g.type, name: m.name || "", parent: (m.parent && m.parent.name) || "", top: top.name || top.type, bucket: bkey });
    }
    if (C.sources.length > 200) { C.sources.sort((a, b) => b.verts - a.verts); C.sources.length = 40; }
  }

  // ---- PER-WALL slice ledger (V2 carveable-wall support) -------------------
  // wall mesh -> {mesh: mergedMesh, start, count, _stash} — lets carveHole hide
  // ONE wall inside a merged shell by zeroing its vertex slice (reversible),
  // exactly like batchHideGroup's shared-range path.
  const wallSlices = new WeakMap();
  function sliceSet(rec, hidden) {
    return rangeSet(rec.mesh.geometry.attributes.position, rec.start, rec.count, hidden, rec, rec.mesh.geometry);
  }
  // Returns true when the wall was batch-merged and the slice op handled it —
  // callers fall back to plain wall.visible toggling when false (flag off,
  // wall not merged, or pre-V2 world).
  CBZ.batchWallHide = function (wall) {
    const rec = wallSlices.get(wall);
    return rec ? sliceSet(rec, true) : false;
  };
  CBZ.batchWallShow = function (wall) {
    const rec = wallSlices.get(wall);
    return rec ? sliceSet(rec, false) : false;
  };

  // the merged shell a wall was baked into (city/collapse.js: a wall whose
  // storey the cut leaves coarse keeps drawing from that shell)
  CBZ.batchWallSliceOf = function (wall) { return wallSlices.get(wall) || null; };
  // a wall whose mesh is rebuilt takes its slice over (city/buildings.js: a
  // far shell's storeys leave as data and come back as new meshes)
  CBZ.batchWallSliceSet = function (wall, rec) { if (wall && rec) wallSlices.set(wall, rec); };

  /* TRIANGLES HIDDEN BY THEIR INDICES. city/collapse.js leaves a struck
     tower's untouched storeys drawing from the merged meshes they were baked
     into (its rooms, its deco) and takes a triangle out only when the piece
     it belongs to comes away. The hide writes the run's indices as one
     repeated vertex (zero-area triangles, nothing rasterizes): it never
     touches the vertices, so it composes with the position-zeroing slice
     hides above (batchHideGroup / batchShowGroup / batchWallHide) in any
     order. `orig` is the caller's copy of the run's indices (it read them
     when it cut the building), written back by batchTriShow. In the
     streamed city a merged index buffer keeps no CPU copy once uploaded:
     the run is written into the GPU buffer through COPY_WRITE_BUFFER (no
     vertex array object is disturbed). A room that is only its recipe keeps
     the hide as a mark, applied to every bake of it (buildRoom). */
  function idxWrite(g, i0, vals) {
    const ix = g && g.index;
    if (!ix) return false;
    if (CBZ.standChanged) CBZ.standChanged(g);
    const own = ix._cbzPkIndex ? ix._cbzPkArr : ix.array;      // (a phone's divided mesh keeps its index in JS: core/drawpack.js)
    if (own) {
      if (i0 + vals.length > own.length) return false;
      own.set(vals, i0);
      uploadRange(ix, i0, vals.length);
      return true;
    }
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    const M = self.__cbzGLAttr, K = M && gl && M.get(gl), b = K && K.get(ix);
    if (!b || !b.buffer || typeof WebGL2RenderingContext === "undefined" || !(gl instanceof WebGL2RenderingContext)) return false;
    const T = b.type === 5125 ? Uint32Array : b.type === 5123 ? Uint16Array : b.type === 5121 ? Uint8Array : null;
    if (!T) return false;
    const data = vals instanceof T ? vals : T.from(vals);
    try {
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, b.buffer);
      gl.bufferSubData(gl.COPY_WRITE_BUFFER, i0 * data.BYTES_PER_ELEMENT, data);
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    } catch (e) { return false; }
    return true;
  }
  let _degen = new Uint32Array(0);
  function degenOf(orig) {
    const n = orig.length;
    if (_degen.length < n) _degen = new Uint32Array(Math.max(n, _degen.length * 2));
    const d = _degen.subarray(0, n);
    d.fill(orig[0]);
    return d;
  }
  CBZ.batchTriHide = function (mesh, i0, orig) {
    if (!mesh || !orig || !orig.length) return false;
    const R = mesh._cbzRoom;
    if (R) (R.triHides || (R.triHides = new Map())).set(i0, orig);
    if (R && !R.built) return true;
    return idxWrite(mesh.geometry, i0, degenOf(orig));
  };
  // the same for corners that are drawn in the order they lie (no index): n of them from i0, for good
  CBZ.batchRunHide = function (mesh, i0, n) {
    const g = mesh && mesh.geometry, P = g && g.attributes.position; if (!P || P.isInterleavedBufferAttribute) return false;
    return rangeSet(P, i0, n, true, {}, g, true);
  };
  CBZ.batchTriShow = function (mesh, i0, orig) {
    if (!mesh || !orig || !orig.length) return false;
    const R = mesh._cbzRoom;
    if (R && R.triHides) R.triHides.delete(i0);
    if (R && !R.built) return true;
    return idxWrite(mesh.geometry, i0, orig);
  };
  // a room's triangles as they are baked, with their arrays, for a caller
  // that needs them while the room is only its recipe (a struck tower's
  // piece coming away while nobody is near enough to have built the room)
  CBZ.batchRoomBake = function (mesh) {
    const R = mesh && mesh._cbzRoom;
    if (!R) return null;
    try {
      const it = bakeRecipeSteps(R, null);
      let r; do r = it.next(); while (!r.done);
      return r.value.geometry;
    } catch (e) { return null; }
  };

  // Spatial tile centre from world-space AABB (works for geo.translate() baked
  // meshes whose matrixWorld translation is (0,0,0), e.g. prisonkit.stat()).
  const _tcVec = new THREE.Vector3();
  function worldCenterXZ(m) {
    const g = m.geometry;
    if (g && g.isBufferGeometry) {
      if (!g.boundingBox && g.attributes && g.attributes.position && g.attributes.position.array) g.computeBoundingBox();
      const bb = g.boundingBox;
      if (bb && !bb.isEmpty()) {
        bb.getCenter(_tcVec).applyMatrix4(m.matrixWorld);
        return _tcVec;
      }
    }
    const e = m.matrixWorld.elements;
    _tcVec.set(e[12], e[13], e[14]);
    return _tcVec;
  }
  // Inert userData keys on static prison meshes (prisonSkin, ground, non-mover
  // static collider) do not disqualify them from batching under prisonRoot.
  const PRISON_INERT_UD = { prisonSkin: 1, ground: 1, collider: 1 };
  function hasBlockingUserData(m, isPrison) {
    const ud = m.userData;
    if (!ud) return false;
    for (const k in ud) {
      if (!Object.prototype.hasOwnProperty.call(ud, k)) continue;
      if (!isPrison) return true;
      if (!PRISON_INERT_UD[k]) return true;
      if (k === "collider") {
        const c = ud.collider;
        if (c && (c._bd || c.door || c.dynamic || c.mover)) return true;
      }
    }
    return false;
  }

  // Merge eligible meshes found under `target`. When `recurse` is true we walk
  // the whole subtree (used for the city, whose thousands of static boxes live
  // nested inside building groups under one root that loads AFTER the page —
  // so the top-level load-time pass below never reached them). Merged meshes are
  // baked to WORLD space and re-parented to `target`, so they inherit its
  // mode-visibility toggle (A.root.visible) while costing one draw call apiece.
  //
  // `late` (CBZ.batchStaticUnder's second argument): content built under a
  // target this pass has ALREADY run on. Only the subtrees in late.tops are
  // walked and only the objects in late.only (a Set: what the late build
  // made) are candidates, so nothing the first pass or anybody else merged
  // is ever merged twice. Everything else is the pass as it always was: the
  // same buckets, the same ledgers appended to (groupRanges, wallSlices,
  // _batchWalls), the same rooms group.
  /* IT MAY STOP between two shells and between two buckets (config.js CBZ.steps): in one
     go it is 270 ms on a Mac, 1.3 s at a quarter of its speed, and it runs behind the menu
     now, where a finger waits for it. Nothing is drawn from this root meanwhile. */
  function run(target, recurse, late) { const it = runSteps(target, recurse, late); let r; do r = it.next(); while (!r.done); return r.value; }
  function* runSteps(target, recurse, late) {
    const tired = CBZ.pacer();
    target = target || scene;
    const only = late ? late.only : null;
    const isPrison = !!(CBZ.prisonRoot && target === CBZ.prisonRoot);
    const v2 = !!(CBZ.CONFIG && CBZ.CONFIG.BATCH_V2);
    const wallBatch = !!CBZ.wallBatch && recurse;   // only the recursive city pass walls-batches
    const losSet = target._streamRefs || new Set(CBZ.losBlockers || []);
    // groups a collider points back at = props gameplay may SHOVE later
    // (knockable cans/cones/meters tip by writing the group transform); their
    // meshes must never bake into a static buffer. (v2 only — the old pass
    // merged some and far-town knockables visibly froze mid-air when hit.)
    // (whose box a mesh is, systems/physics.js: the boxes say it once, as they are filed;
    // a page without it lays all of them in Sets here, as this pass did for every parcel)
    const isRef = CBZ.colliderRefHas || null;
    const liveGroups = new Set();
    if (v2 && !isRef) {
      for (const c of (CBZ.colliders || [])) if (c && c.ref && c.ref.isGroup) liveGroups.add(c.ref);
    }
    // every mesh a collider points back to (buildings register colliders with a
    // `ref` mesh but no userData tag, so this is the only way to spare them) —
    // and platforms, which are stood on. Merging these would orphan the physics
    // /camera-occlusion reference. Keep every referenced mesh's identity.
    const refSet = new Set();
    if (!isRef) for (const c of (CBZ.colliders || [])) if (c && c.ref) refSet.add(c.ref);
    if (!target._streamRefs) for (const p of (CBZ.platforms || [])) if (p && p.ref) refSet.add(p.ref);

    // ---- CARVEABLE-WALL lookup (wall pass only) ----------------------------
    // A wall mesh is "carveable" if some collider that points at it matches the
    // EXACT filter cityFracture.carveHole / RPG cityBreach use to pick a wall to
    // punch a runtime hole through (they then TOGGLE wall.visible + read
    // wall.material/.parent). We mirror that filter verbatim — the UNION of
    // carveHole (height ≥ 1.6) and fracture.resolve (height ≥ 1.0), i.e. the
    // looser 1.0 — and refuse to merge any wall a hole could ever reach, since
    // a shared merged copy can't be punched on a per-wall basis.
    const carveable = new Set();
    if (wallBatch && !v2) {
      // V2 MERGES carveable walls too — each wall's vertex range is recorded
      // in wallSlices and CBZ.batchWallHide/Show zero/restore it when
      // cityFracture punches or repairs a hole, so the exclusion set is only
      // needed on the legacy path.
      const cs = CBZ.colliders || [];
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i];
        if (!c || !c.ref || c.y1 == null) continue;
        if (c.y1 - c.y0 < 1.0) continue;                                  // sills/furniture aren't walls
        if (Math.min(c.maxX - c.minX, c.maxZ - c.minZ) > 0.9) continue;  // thick = counters/plinths (NOT carved)
        const mt = c.ref.material;
        if (mt && (Array.isArray(mt) ? false : mt.transparent)) continue; // glass/doors run their own systems
        carveable.add(c.ref);
      }
    }

    // building-group bucketing: the wall pass merges PER top-level building group
    // so off-screen blocks still frustum-cull (a single city-spanning mesh never
    // would, and its verts still hit the shader on a weak GPU). `grpIndex` maps
    // each candidate to the index of its ancestor that is a direct child of the
    // city root; the inert deco pass ignores this and merges city-wide (groupKey
    // "" → one bucket per colour, exactly as before).
    const grpIndexOf = new Map();   // top-level group object -> stable index
    function topGroupIndex(m) {
      let o = m, prev = m;
      while (o && o.parent && o.parent !== target) { prev = o; o = o.parent; }
      const g = (o && o.parent === target) ? o : prev;   // direct child of the root
      let gi = grpIndexOf.get(g);
      if (gi === undefined) { gi = grpIndexOf.size; grpIndexOf.set(g, gi); }
      return { gi, top: g };
    }

    const buckets = new Map();      // key -> {meshes:[…], tops:[…], hide:bool}

    /* INSIDE A SHELL. A static mesh whose centre lies inside a building's
       walls (city/buildings.js makeBuilding: bgroup.userData.bld) and below
       its roof is furniture, not street: it merges per BUILDING (key
       "I<gi>|"), never into the 112 m street tile it used to share with
       kerbs and lamp posts, so a room is drawn (and uploaded) only when
       somebody is near that building (the interior updater below), instead
       of every time the street tile it stands in is on screen. */
    const bldOf = new Map();        // ancestor group -> { inv, b } | null
    const _iv = new THREE.Vector3();
    const _im = new THREE.Matrix4();
    function interiorOf(m) {
      if (!v2 || !INTERIOR_SPLIT()) return null;
      if (m._cbzExterior) return null;
      for (let o = m.parent; o && o !== target; o = o.parent) {
        const b = o.userData && o.userData.bld;
        if (!b || !(b.w > 0) || !(b.d > 0)) continue;
        let rec = bldOf.get(o);
        if (rec === undefined) { rec = { inv: new THREE.Matrix4().copy(o.matrixWorld).invert(), b: b, g: o }; bldOf.set(o, rec); }
        const g = m.geometry;
        if (g) {
          // Use the mesh's actual geometry bounding box in building-local space
          // rather than its transform origin: merged exterior dressing (flushDeco,
          // facade-beam, civic crowns, clock towers) sits at local (0,0,0) with
          // baked world/local vertices and was being misclassified as indoor
          // furniture and culled past 32-38 m.
          if (!g.boundingBox && g.attributes && g.attributes.position && (!g._cbzBoxSource || g._cbzBoxSource.built())) {
            g.computeBoundingBox();
          }
          const bb = g.boundingBox;
          if (bb && !bb.isEmpty()) {
            _im.multiplyMatrices(rec.inv, CBZ.worldOf ? CBZ.worldOf(m, _im) : m.matrixWorld);
            let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
            for (let c = 0; c < 8; c++) {
              _iv.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(_im);
              if (_iv.x < x0) x0 = _iv.x; if (_iv.x > x1) x1 = _iv.x;
              if (_iv.y < y0) y0 = _iv.y; if (_iv.y > y1) y1 = _iv.y;
              if (_iv.z < z0) z0 = _iv.z; if (_iv.z > z1) z1 = _iv.z;
            }
            const pad = Math.max(0.06, (b.wt || 0.3) * 0.4);
            if (x0 > -b.w / 2 + pad && x1 < b.w / 2 - pad &&
                z0 > -b.d / 2 + pad && z1 < b.d / 2 - pad &&
                y0 >= -0.05 && y1 < (b.h || 0) - 0.05) {
              rec._lastBand = Math.max(0, Math.floor(((y0 + y1) * 0.5) / 12));
              return rec;
            }
            return null;
          }
        }
        const e = m.matrixWorld.elements;
        _iv.set(e[12], e[13], e[14]).applyMatrix4(rec.inv);
        const wt = (b.wt || 0.3) + 0.02;
        if (Math.abs(_iv.x) < b.w / 2 - wt && Math.abs(_iv.z) < b.d / 2 - wt && _iv.y >= -0.05 && _iv.y < (b.h || 0) - 0.05) {
          rec._lastBand = Math.max(0, Math.floor(_iv.y / 12));
          return rec;
        }
        return null;
      }
      return null;
    }

    function add(key, m, top, hide) {
      let b = buckets.get(key);
      if (!b) { b = { meshes: [], tops: [], hide: hide }; buckets.set(key, b); }
      b.meshes.push(m);
      b.tops.push(top);              // parallel array: which top-level group contributed this mesh
    }

    function consider(m) {
      if (!m.isMesh || m.isInstancedMesh) return;
      if (only && !only.has(m)) return;
      // A MESH THAT DOES NOT DRAW MUST NOT BE BAKED INTO ONE THAT DOES. Every
      // collider in the game that wants a body without a picture hangs an
      // invisible proxy box (visible=false) as its c.ref; the wall pass below
      // takes collider refs, and merging ignores .visible, so each proxy came
      // back as a solid opaque box in the merged shell. That was the flat tan
      // slab swallowing the walnut desk on the executive floor and the
      // z-fighting stripes on its sill cabinets. Hidden stays hidden, live.
      if (m.visible === false) return;
      const referenced = losSet.has(m) || refSet.has(m) || (isRef !== null && isRef(m));
      if (referenced) {
        // INERT path can't touch referenced meshes. The WALL path may — but only
        // for provably-static structural boxes that NO runtime system mutates.
        if (!wallBatch) return;
        if (!v2 && carveable.has(m)) return;                           // legacy: a hole could punch it → keep live
        if (hasBlockingUserData(m, isPrison)) return;                  // interactive/mover/door prop — leave it alone
        const key = v2 ? mergeableKeyV2(m) : mergeableKey(m, true);
        if (!key) return;
        // bucket PER BUILDING (or per 112m spatial tile for direct-child prison walls)
        // so each merged shell frustum-culls independently.
        const tg = topGroupIndex(m);
        if (isPrison && tg.top === m) {
          const wc = worldCenterXZ(m);
          add("WT" + Math.floor(wc.x / TILE) + "," + Math.floor(wc.z / TILE) + "|" + key, m, tg.top, true);
        } else {
          add("W" + tg.gi + "|" + key, m, tg.top, true);   // hide=true: original stays for LOS/collider, draws nothing
        }
        return;
      }
      if (hasBlockingUserData(m, isPrison)) return;  // referenced/interactive/mover
      let key = v2 ? mergeableKeyV2(m) : mergeableKey(m, false);
      if (!key) return;
      if (v2) {
        const ir = interiorOf(m);
        if (ir) {
          const tg = topGroupIndex(m);
          // Bucket skyscraper interiors by 12 m vertical floor band (~3 floors) so
          // walking past a 50-story tower on the street draws only the lobby, not
          // 300k+ tris of desks/chairs on Floors 4-50 (while Floors 48-50 still
          // draw in full detail when the player takes the elevator up).
          const ik = "I" + tg.gi + "F" + (ir._lastBand | 0) + "|" + key;
          add(ik, m, tg.top, false);
          buckets.get(ik).interior = ir;
          return;
        }
        // per-TILE buckets: each tile mesh gets a tight bounding sphere, so
        // frustum culling and core/farcull can reject the far ones (the old
        // city-wide colour buckets spanned the map and never culled).
        const wc = worldCenterXZ(m);
        const tg0 = topGroupIndex(m);
        const isBld = !!(tg0.top && tg0.top.userData && tg0.top.userData.bld);
        key = "T" + Math.floor(wc.x / TILE) + "," + Math.floor(wc.z / TILE) + (isBld || (CBZ.wallSkin && CBZ.wallSkin.kindOf(m.material)) ? "|B|" : "|S|") + key;      // (cut stone in the grounds goes with the buildings': a tile's street furniture has no kind to keep)
      }
      // inert deco: removed outright (unchanged) — but remember whose it was,
      // so batchHideGroup can later zero this building's slice of the shared mesh.
      add(key, m, topGroupIndex(m).top, false);
    }
    function walk(o) {
      // never descend into a subtree flagged dynamic (peds/cars/crowd rigs that
      // move every frame — baking them static would freeze them in place).
      if (o.userData && o.userData.dynamic) return;
      // v2: movers (door hinge pivots) and collider-ref'd groups (knockable
      // props) move at runtime — everything under them stays live.
      if (v2 && ((o.userData && o.userData.mover) || (isRef ? o.isGroup && isRef(o) : liveGroups.has(o)))) return;
      if (o.isMesh) { consider(o); return; }
      const kids = o.children ? o.children.slice() : [];
      for (const c of kids) walk(c);
    }
    // ONE matrixWorld refresh for the whole subtree. Nothing moves during this
    // pass, and the per-mesh updateWorldMatrix(true, false) calls below each
    // re-multiplied the mesh's whole ancestor chain — 100k+ meshes × depth 4.
    //
    // …AND IT MUST NOT GO THROUGH updateMatrixWorld. core/matrixskip.js
    // patches that method to RETURN EARLY for a hidden node, and at window
    // load the prison root is hidden behind the title screen — so every inert
    // mesh in the compound reached this bake with an identity matrixWorld and
    // was welded into the merged buffer AT THE ORIGIN. Measured 2026-09-04
    // (tools/visual-presets/prison-cell-free.mjs and a load-time hook): 6,612
    // of the prison's 7,084 meshes untransformed at bake, 3,245 boxes of
    // wall-top trim, walkway kerb, lamp cage, court paint and tower roof in
    // one heap at (0,0,0) — the 60-76 m red trims poking up the cell house's
    // spine were the owner's "weird red line in the middle". updateWorldMatrix
    // is the unpatched path (matrixskip.js says so) and composes the whole
    // subtree whether or not anybody can see it yet.
    if (late) {
      // (the tops alone: the whole root's matrices are 100k+ nodes, and current)
      for (const t of late.tops) { t.updateWorldMatrix(true, true); walk(t); }
    } else {
      // (its own, then each part's with its walk: the same matrices, a part at a time)
      target.updateWorldMatrix(true, !recurse);
      if (recurse) { for (const c of target.children.slice()) { c.updateWorldMatrix(false, true); walk(c); if (tired()) { yield; tired(true); } } }
      else { for (const m of target.children.slice()) consider(m); }
    }

    let mergedMeshes = 0, removed = 0, wallMerged = 0, wallHidden = 0;
    const made = [];                // every merged mesh this pass added
    // Merged-away meshes are detached in ONE filter per parent after the loop.
    // Object3D.remove() is indexOf + splice on the parent's children array,
    // and a building group holds hundreds of props — 100k removes was 0.46 s
    // of the build (load-profile 2026-09-01, `remove` in three.r128).
    const doomed = new Set();
    const canQuantInert = isPrison || !!(CBZ.CONFIG && CBZ.CONFIG.CITY_STREAM === true) || !!CBZ.isMobileDevice;
    for (const [bkey, b] of buckets) {
      if (tired()) { yield; tired(true); }
      if (b.meshes.length < 2 && !b.interior) continue;   // nothing to gain (a room merges even alone: it must join the near-only group)
      const useChunks = v2 && !(b.interior && ROOM_RECIPE());
      const chunks = useChunks ? splitChunks(b.meshes, b.tops) : [{ meshes: b.meshes, tops: b.tops }];
      for (let ci = 0; ci < chunks.length; ci++) {
        if (ci && tired()) { yield; tired(true); }
        const meshes = chunks[ci].meshes, tops = chunks[ci].tops;
        if (!meshes.length) continue;
        let merged, counts, recipe = null, xform = null;
        // v2: shared white vertexColors material per lighting class (the source
        // colour was baked into the verts) — the material half of the key sits
        // after the W<gi>|/T<x>,<z>| prefix.
        const matKey = (bkey.indexOf("|B|") > 0 || bkey.indexOf("|S|") > 0) ? bkey.slice(bkey.indexOf("|") + 3) : bkey.slice(bkey.indexOf("|") + 1);
        const skinned = v2 && !isPrison && !b.interior && bkey.indexOf("|S|") < 0 && SKINNED(matKey);
        if (v2 && b.interior && ROOM_RECIPE()) {
          recipe = roomRecipe(meshes);
          merged = recipe.geo; counts = recipe.counts;
          census(bkey, meshes, counts, recipe.nPos);
        } else if (v2) {
          const quantPos = !b.interior && (b.hide || canQuantInert) ? (isPrison ? 64 : 160) : 0;
          const r = yield* bakeSteps(meshes, quantPos, tired, skinned);
          merged = r.geometry; counts = r.counts; xform = r.xform;
          if (tired()) { yield; tired(true); }
          census(bkey, meshes, counts, r.geometry.attributes.position.count);
        } else {
          const geos = meshes.map((m) => {
            m.updateWorldMatrix(true, false);
            const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
            g.applyMatrix4(m.matrixWorld);            // bake into world space (transforms normals too)
            return g;
          });
          merged = mergeGeometries(geos);
          counts = geos.map((g) => g.attributes.position.count);
          geos.forEach((g) => g.dispose && g.dispose());
        }
        const proto = meshes[0];
        const mesh = new THREE.Mesh(merged, v2 ? v2Material(skinned ? matKey + "|K" : matKey) : proto.material);
        mesh.name = b.hide ? "batch-wall" : "batch-inert";
        mesh.castShadow = proto.castShadow;         // invisible originals can't cast — merged copy carries it
        mesh.receiveShadow = proto.receiveShadow;
        if (xform) {
          mesh.position.set(xform.cx, xform.cy, xform.cz);
          mesh.scale.set(xform.s, xform.s, xform.s);
          mesh.updateMatrix();
        }
        mesh.matrixAutoUpdate = false;              // static — skip per-frame matrix work
        made.push(mesh);
        // a merged-per-building shell (or per-tile bucket) needs a bounding
        // sphere or frustum culling can't reject it.
        if (!recipe) bounds(merged);
        merged._evictable = true;                   // owned by this one mesh: core/farcull.js may drop its GPU copy when far
        if (b.interior) {
          // a room's merged furniture lives in the root's interiors group
          // (farcull hides root children; the interior updater owns these).
          // Indoor furniture inside buildings never needs sun shadow passes.
          mesh.castShadow = false;
          const ib = b.interior.b;
          mesh._cbzInterior = glazing(ib, ib.ox != null ? ib.ox : b.interior.g.matrixWorld.elements[12], ib.oz != null ? ib.oz : b.interior.g.matrixWorld.elements[14]);
          mesh._cbzInteriorBld = ib;
          mesh.visible = false;                     // shown by the updater when somebody is near
          if (ib.group) { const l = roomsOfHouse.get(ib.group); if (l) l.push(new WeakRef(mesh)); else roomsOfHouse.set(ib.group, [new WeakRef(mesh)]); }
          interiorsGroup(target).add(mesh);
          if (recipe) {
            // built the frame it enters the view (roomFrame), unbuilt when left
            // behind or when anything disposes it; held weakly, so a freed stream
            // job's rooms simply go with it
            mesh._cbzRoom = recipe; mesh._cbzPacked = true;
            merged.addEventListener("dispose", roomDisposed(mesh));
            interiorMeshes.push(new WeakRef(mesh));
          } else {
            interiorMeshes.push(mesh);
            merged.addEventListener("dispose", deadMarker(mesh));   // (made outside run(): a closure here would keep run's whole scope, every source mesh, alive)
          }
        } else {
          target.add(mesh);                         // baked to world space (or local+xform); target is identity
          if (xform) mesh.updateWorldMatrix(true, false);
        }
        if (b.hide) {
          // WALL pass: KEEP the originals (LOS raycasts hit visible=false meshes in
          // r128; collider.ref + camera-occlusion read rects, not the mesh) — just
          // stop them drawing and stow leaf meshes inside one invisible identity
          // sibling bin so projectObject/shadowMap skip thousands of dead children.
          let off = 0;
          for (let i = 0; i < meshes.length; i++) {
            const m = meshes[i], cnt = counts[i];
            // v2: remember each wall's slice so carveHole can hide JUST it later
            if (v2) wallSlices.set(m, { mesh, start: off, count: cnt, _stash: null });
            off += cnt;
            m.visible = false; if (m.isPiece === true && CBZ.isMobileDevice) CBZ.thinPiece(m, true);      // (core/piece.js: it has been read)
            if (isPrison) m._cbzBatchHidden = true;
            const par = m.parent;
            if (par && !m.children.length) {
              let bin = par._cbzHiddenBin;
              if (!bin) {
                bin = new THREE.Group();
                bin.name = "cbz-hidden-bin";
                bin.visible = false;
                bin.matrixAutoUpdate = false;
                bin.matrixWorldNeedsUpdate = false;
                bin.matrixWorld.copy(par.matrixWorld);
                par._cbzHiddenBin = bin;
                par.add(bin);
              }
              bin.add(m);
            }
            wallHidden++;
          }
          // the bucket key is per-building ("W<gi>|…") or per-tile direct-child prison walls ("WT…")
          if (bkey.charCodeAt(0) === 87 && bkey.charCodeAt(1) === 84) {
            let rOff = 0;
            for (let i = 0; i < counts.length; i++) {
              addRange(tops[i], { mesh, start: rOff, count: counts[i] });
              rOff += counts[i];
            }
          } else {
            const ownerTop = tops[0];
            addRange(ownerTop, v2 ? { mesh, whole: true, walls: meshes.slice() } : { mesh, whole: true });
            if (ownerTop) {
              mesh.userData._batchTop = ownerTop;
              if (ownerTop.userData) {
                (ownerTop.userData._batchWalls || (ownerTop.userData._batchWalls = [])).push(mesh);
                if (ownerTop.userData.keepFar || ownerTop.userData.landmark) mesh.userData.keepFar = true;
              }
            }
          }
          wallMerged++;
        } else {
          // INERT deco: nothing references these — remove + dispose outright.
          // Before disposing, ledger each top group's vertex range in the shared
          // merged buffer (consecutive meshes from one group coalesce into one
          // range — walk order is depth-first per building, so slices are contiguous).
          let off = 0, runTop = null, runStart = 0;
          const uniqTops = [];
          const seenTops = new Set();
          let allBld = true, anyKeepFar = false;
          for (let i = 0; i < counts.length; i++) {
            const cnt = counts[i];
            const top = tops[i];
            if (top && !seenTops.has(top)) {
              seenTops.add(top);
              uniqTops.push(top);
              const tud = top.userData;
              if (!tud || !tud.bld) allBld = false;
              if (tud && (tud.keepFar || tud.landmark)) anyKeepFar = true;
            } else if (!top) {
              allBld = false;
            }
            if (top !== runTop) {
              if (runTop && off > runStart) addRange(runTop, { mesh, start: runStart, count: off - runStart });
              runTop = top; runStart = off;
            }
            off += cnt;
          }
          if (runTop && off > runStart) addRange(runTop, { mesh, start: runStart, count: off - runStart });
          if (!b.interior) {
            if (allBld && uniqTops.length) {
              mesh.userData._batchBldOnly = true;
              mesh.userData._batchTops = uniqTops;
            }
            if (anyKeepFar) mesh.userData.keepFar = true;
          }
          for (let i = 0; i < meshes.length; i++) { const m = meshes[i]; if (m.parent) doomed.add(m); m.geometry.dispose && m.geometry.dispose(); removed++; }
          mergedMeshes++;
        }
      }
    }

    if (doomed.size) {
      const parents = new Set();
      doomed.forEach((m) => { if (m.parent) parents.add(m.parent); });      // (a merge takes several frames: his district may have been put away meanwhile)
      if (tired()) { yield; tired(true); }
      for (const p of parents) {
        p.children = p.children.filter((c) => !doomed.has(c));
        if (tired()) { yield; tired(true); }
      }
      // what Object3D.remove() does per child, minus the splice
      const removedEvent = { type: "removed" };
      for (const m of doomed) { m.parent = null; m.dispatchEvent(removedEvent); if (tired()) { yield; tired(true); } }
    }
    if (CBZ.batchCensus) { const S = CBZ.batchCensus.sources; S.sort((a, b) => b.verts - a.verts); if (S.length > 40) S.length = 40; }
    // the shadow map was baked from the pre-merge scene; schedule one refresh
    if (CBZ.requestShadowUpdate) CBZ.requestShadowUpdate(false);
    else if (CBZ.renderer) CBZ.renderer.shadowMap.needsUpdate = true;
    const prev = CBZ.batchStats || { mergedMeshes: 0, removed: 0, wallMerged: 0, wallHidden: 0 };
    CBZ.batchStats = {
      mergedMeshes: (prev.mergedMeshes || 0) + mergedMeshes,
      removed: (prev.removed || 0) + removed,
      wallMerged: (prev.wallMerged || 0) + wallMerged,     // merged structural shells added
      wallHidden: (prev.wallHidden || 0) + wallHidden,     // originals hidden (kept for LOS/collision)
    };
    return { mergedMeshes, removed, wallMerged, wallHidden, made };
  }

  // Collapse the static geometry under a freshly-built root (the city). Call
  // ONCE, after the world is assembled but BEFORE any dynamic actors (peds /
  // cars) are added to it — they'd otherwise be baked static. Idempotent guard
  // per-root so a re-entered mode can't double-merge.
  /* ---- ROOMS ARE DRAWN NEAR THEIR BUILDING ----------------------------
     The merged interior buckets (interiorOf above) show when the player is
     within INTERIOR_R of the building's edge, and hide past it + 25 m. From
     further, a room is a few pixels behind a window; drawing it cost a
     draw call and its whole buffer on the GPU for every building on screen.
     ?cfg_BATCH_INTERIOR_SPLIT=0 merges rooms into the street tiles again. */
  /* WHICH WALLS CAN YOU SEE IN THROUGH. A room is visible from outside only
     through glass in the facade: a face with panes in it (the building's
     `windows` ledger, city/buildings.js addCityGlass) is a window face. The
     room hides at INTERIOR_R only for a viewer who cannot see a glazed face
     (behind brick, or on the blind side); through glass it draws to the fog's
     end, where the fog has already hidden it (owner: nothing pops in view). */
  const glazeCache = new WeakMap();
  function glazing(b, x, z) {
    let g = glazeCache.get(b);
    if (g) return g;
    let faces = 0;
    const hw = b.w / 2, hd = b.d / 2, W = b.windows || [];
    for (let i = 0; i < W.length; i++) {
      const p = W[i]; if (!p || p.x == null) continue;
      const lx = p.x - x, lz = p.z - z;
      if (Math.abs(lx - hw) < 1.2) faces |= 1; else if (Math.abs(lx + hw) < 1.2) faces |= 2;
      if (Math.abs(lz - hd) < 1.2) faces |= 4; else if (Math.abs(lz + hd) < 1.2) faces |= 8;
    }
    g = { x: x, z: z, hw: hw, hd: hd, r: Math.hypot(b.w, b.d) / 2, faces: faces };
    glazeCache.set(b, g);
    return g;
  }
  function seesGlass(I, px, pz) {
    const f = I.faces;
    if (!f) return false;
    return ((f & 1) && px > I.x + I.hw) || ((f & 2) && px < I.x - I.hw) || ((f & 4) && pz > I.z + I.hd) || ((f & 8) && pz < I.z - I.hd);
  }
  // (for a room that is not merged here: the gun store, city/gunstore.js)
  CBZ.roomGlass = function (b, x, z) { return !!(b && b.w > 0 && b.d > 0 && b.ox != null) && seesGlass(glazing(b, b.ox, b.oz), x, z); };
  // a room left behind gives its GPU buffers back (read back and packed first
  // when it kept no JS copy), and comes back through roomFrame like any packed one
  let _roomJob = null, _roomDeadline = 0;
  function _roomTired(reset) {
    if (reset) return false;
    return performance.now() >= _roomDeadline;
  }
  function evictRoom(m) {
    if (_roomJob && _roomJob.m === m) _roomJob = null;
    if (m._cbzRoom) { if (m._cbzRoom.built) unbuildRoom(m); return; }
    const g = m.geometry, a = g && g.attributes.position;
    if (!a || !a._cbzUploaded) return;
    CBZ.batchQueueEvict(g, function () { return !m._want; }, function () {
      if (CBZ.geoCompactOwned) CBZ.geoCompactOwned(g);
      g.dispose();
      for (const k in g.attributes) g.attributes[k]._cbzUploaded = false;
      if (g.index) g.index._cbzUploaded = false;
      m._cbzPacked = !!g._cbzNoDraw;
      if (m._cbzPacked) m.visible = false;
    });
  }
  function packRoom(m) {
    if (m._cbzRoom) { unbuildRoom(m); return; }
    const g = m.geometry, a = g && g.attributes.position;
    if (!a || a._cbzUploaded || !CBZ.geoCompactOwned) { m._cbzPacked = true; return; }
    CBZ.geoCompactOwned(g);
    m._cbzPacked = true;
  }
  function expandRoom(m) {
    if (m._cbzRoom) { buildRoom(m); return; }
    const g = m.geometry;
    if (g && CBZ.geoExpandAll) CBZ.geoExpandAll(g);
    m._cbzPacked = false;
  }
  function deadMarker(mesh) { return function () { mesh._cbzDead = true; }; }

  /* ---- A ROOM IS A RECIPE UNTIL SOMEBODY LOOKS IN ----------------------
     Measured 2026-10-14 (phone boot, streamed downtown): the merged rooms
     (furniture and fit-out seen through windows, ~105 buckets, 3.1 M
     vertices) were 41 MB of geometry that was NEVER drawn at the boot: baked
     to floats (42 MB of garbage on the boot peak), packed to 16 bits, and
     held, while a room only draws within 130 m of its building (or through
     its glass to the fog). 84 % of those vertices come from trim box lists
     (city/buildings.js mergedBoxGeometry: 6 numbers a box, 24 vertices when
     baked) and most of the rest from shared unit boxes. So a room is now
     its recipe: per source mesh, in merge order, the box list or the shared
     geometry it was made of, its world matrix and its tint (about a tenth of
     the packed bytes). The room is baked by the very same bakeMergeV2 the
     frame it enters the view (roomFrame), its CPU arrays drop once on the
     GPU in the streamed city, and it goes back to its recipe when it is left
     behind or disposed (a parked or freed stream job). The output is the
     bake the room always had, at full float precision (the 16-bit packing
     is gone with it). A hidden building's slice is a mark until the room is
     built, then zeroed in the fresh bake. An evicted room used to be marked
     dead by its own dispose (deadMarker) and never came back; a recipe room
     is only dropped when its mesh is collected (a freed job).
     ?cfg_BATCH_ROOM_RECIPE=0: the baked-and-packed rooms. */
  function ROOM_RECIPE() { return !(CBZ.CONFIG && CBZ.CONFIG.BATCH_ROOM_RECIPE === false); }
  const _rbox = new THREE.Box3(), _rv = new THREE.Vector3();
  const INV255 = 1 / 255;
  function q8(v) { return v <= 0 ? 0 : (v >= 1 ? 255 : Math.round(v * 255)); }
  function roomRecipe(meshes) {
    const n = meshes.length;
    const src = new Array(n), counts = new Array(n), mats = new Float32Array(n * 16), tints = new Uint8Array(n * 3);
    let nPos = 0;
    _rbox.makeEmpty();
    for (let i = 0; i < n; i++) {
      const m = meshes[i], g = m.geometry, pc = g.attributes.position.count;
      const BS = g._cbzBoxSource && !g._cbzBoxSource.built() && !g.attributes.color ? g._cbzBoxSource : null;
      // a box list keeps only itself (its closure holds the 6 numbers a box);
      // anything else keeps its geometry (shared unit boxes, a stair core)
      src[i] = BS ? { bs: BS, pc: pc, ic: BS.n * 36 } : g;
      counts[i] = pc; nPos += pc;
      const e = m.matrixWorld.elements;
      for (let k = 0; k < 16; k++) mats[i * 16 + k] = e[k];
      const t = m.material && m.material.color;
      tints[i * 3] = t ? q8(t.r) : 255; tints[i * 3 + 1] = t ? q8(t.g) : 255; tints[i * 3 + 2] = t ? q8(t.b) : 255;
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox;
      if (bb && !bb.isEmpty()) {
        for (let c = 0; c < 8; c++) {
          _rv.set(c & 1 ? bb.max.x : bb.min.x, c & 2 ? bb.max.y : bb.min.y, c & 4 ? bb.max.z : bb.min.z).applyMatrix4(m.matrixWorld);
          _rbox.expandByPoint(_rv);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.boundingBox = _rbox.clone();
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    geo._cbzNoDraw = true;                         // never drawn unbuilt (vendor three projectObject)
    return { geo: geo, src: src, counts: counts, mats: mats, tints: tints, nPos: nPos, ranges: [], built: false };
  }
  // Re-entrant recipe baker mirroring bakeSteps directly on the immutable room
  // recipe R (R.src, R.counts, R.mats, R.tints, R.nPos). Local m4/nm3 keep
  // yielded room slices isolated from synchronous CBZ.batchRoomBake calls.
  function* bakeRecipeSteps(R, tired) {
    const src = R.src, counts = R.counts, mats = R.mats, tints = R.tints, len = src.length;
    const nPos = R.nPos;
    let nIdx = 0;
    for (let i = 0; i < len; i++) {
      const s = src[i];
      if (s.bs) nIdx += s.ic;
      else nIdx += s.index ? s.index.count : counts[i];
    }
    const pos = roomy(Float32Array, nPos * 3);
    const nrm = roomy(Int8Array, nPos * 3);
    const col = roomy(Uint8Array, nPos * 3);
    const idx = nPos > 65535 ? roomy(Uint32Array, nIdx) : roomy(Uint16Array, nIdx);
    const m4 = new THREE.Matrix4(), e = m4.elements;
    const nm3 = new THREE.Matrix3(), ne = nm3.elements;
    let vo = 0, io = 0;
    for (let mi = 0; mi < len; mi++) {
      if (tired !== null && (mi & 31) === 31 && tired()) { yield; tired(true); }
      const s = src[mi];
      const mo = mi * 16, to = mi * 3;
      for (let k = 0; k < 16; k++) e[k] = mats[mo + k];
      nm3.getNormalMatrix(m4);
      const isBs = !!s.bs;
      const g = isBs ? null : s;
      const BS = isBs ? s.bs : (g._cbzBoxSource && !g._cbzBoxSource.built() && !g.attributes.color ? g._cbzBoxSource : null);
      const pa = BS ? null : g.attributes.position, p = BS ? null : pa.array, pc = isBs ? s.pc : pa.count;
      const ps = pa && pa.normalized && !(p instanceof Float32Array) && !(p instanceof Float64Array)
        ? (p instanceof Int16Array ? 1 / 32767 : p instanceof Int8Array ? 1 / 127 : p instanceof Uint16Array ? 1 / 65535 : p instanceof Uint8Array ? 1 / 255 : 1) : 1;
      const na = BS ? null : g.attributes.normal, n = BS ? null : (na ? na.array : null);
      const ns = na && na.normalized && !(n instanceof Float32Array) && !(n instanceof Float64Array)
        ? (n instanceof Int8Array ? 1 / 127 : n instanceof Int16Array ? 1 / 32767 : 1) : 1;
      const ca = BS ? null : g.attributes.color, c = BS ? null : (ca ? ca.array : null);
      const cs = ca && ca.normalized && !(c instanceof Float32Array) && !(c instanceof Float64Array) ? 1 / 255 : 1;
      const cl = ne[0] * ne[0] + ne[1] * ne[1] + ne[2] * ne[2];
      const ortho = ns === 1 && Math.abs(cl - 1) < 1e-4 &&
        Math.abs(ne[3] * ne[3] + ne[4] * ne[4] + ne[5] * ne[5] - 1) < 1e-4 &&
        Math.abs(ne[6] * ne[6] + ne[7] * ne[7] + ne[8] * ne[8] - 1) < 1e-4;
      const o0 = vo * 3, o1 = (vo + pc) * 3;
      if (BS) {
        for (let b = 0; b < BS.n; b++) {
          if (tired !== null && (b & 63) === 63 && tired()) { yield; tired(true); }
          const ti = BS.box(b, _SP, _SN), ob = o0 + b * 72;
          for (let sIdx = 0, o = ob; sIdx < 72; sIdx += 3, o += 3) {
            const x = _SP[sIdx], y = _SP[sIdx + 1], z = _SP[sIdx + 2];
            pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
            pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
            pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
            const nx0 = _SN[sIdx], ny0 = _SN[sIdx + 1], nz0 = _SN[sIdx + 2];
            let nx = ne[0] * nx0 + ne[3] * ny0 + ne[6] * nz0;
            let ny = ne[1] * nx0 + ne[4] * ny0 + ne[7] * nz0;
            let nz = ne[2] * nx0 + ne[5] * ny0 + ne[8] * nz0;
            if (!ortho) { const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }
            const qx = (nx * 127 + (nx < 0 ? -0.5 : 0.5)) | 0;
            const qy = (ny * 127 + (ny < 0 ? -0.5 : 0.5)) | 0;
            const qz = (nz * 127 + (nz < 0 ? -0.5 : 0.5)) | 0;
            nrm[o] = qx < -127 ? -127 : qx > 127 ? 127 : qx;
            nrm[o + 1] = qy < -127 ? -127 : qy > 127 ? 127 : qy;
            nrm[o + 2] = qz < -127 ? -127 : qz > 127 ? 127 : qz;
          }
          const ib = io + b * 36, vb = vo + b * 24;
          for (let j = 0; j < 36; j++) idx[ib + j] = ti[j] + vb;
        }
        const r8 = tints[to], g8 = tints[to + 1], b8 = tints[to + 2];
        for (let o = o0; o < o1; o += 3) { col[o] = r8; col[o + 1] = g8; col[o + 2] = b8; }
        io += BS.n * 36;
        vo += pc;
        continue;
      }
      if (pa && pa.isFloat16BufferAttribute) {
        for (let vi = 0, o = o0; o < o1; vi++, o += 3) {
          const x = pa.getX(vi), y = pa.getY(vi), z = pa.getZ(vi);
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      } else if (ps !== 1) {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const x = p[sIdx] * ps, y = p[sIdx + 1] * ps, z = p[sIdx + 2] * ps;
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      } else {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const x = p[sIdx], y = p[sIdx + 1], z = p[sIdx + 2];
          pos[o]     = e[0] * x + e[4] * y + e[8] * z + e[12];
          pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
      }
      if (n) {
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          const nx0 = n[sIdx] * ns, ny0 = n[sIdx + 1] * ns, nz0 = n[sIdx + 2] * ns;
          let nx = ne[0] * nx0 + ne[3] * ny0 + ne[6] * nz0;
          let ny = ne[1] * nx0 + ne[4] * ny0 + ne[7] * nz0;
          let nz = ne[2] * nx0 + ne[5] * ny0 + ne[8] * nz0;
          if (!ortho) { const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; }
          const qx = (nx * 127 + (nx < 0 ? -0.5 : 0.5)) | 0;
          const qy = (ny * 127 + (ny < 0 ? -0.5 : 0.5)) | 0;
          const qz = (nz * 127 + (nz < 0 ? -0.5 : 0.5)) | 0;
          nrm[o] = qx < -127 ? -127 : qx > 127 ? 127 : qx;
          nrm[o + 1] = qy < -127 ? -127 : qy > 127 ? 127 : qy;
          nrm[o + 2] = qz < -127 ? -127 : qz > 127 ? 127 : qz;
        }
      } else {
        for (let o = o0; o < o1; o += 3) { nrm[o] = 0; nrm[o + 1] = 127; nrm[o + 2] = 0; }
      }
      if (c) {
        const tr = tints[to] * INV255, tg = tints[to + 1] * INV255, tb = tints[to + 2] * INV255;
        for (let sIdx = 0, o = o0; o < o1; sIdx += 3, o += 3) {
          let r = c[sIdx] * cs * tr * 255 + 0.5, gg = c[sIdx + 1] * cs * tg * 255 + 0.5, b = c[sIdx + 2] * cs * tb * 255 + 0.5;
          col[o] = r < 0 ? 0 : r > 255 ? 255 : r | 0;
          col[o + 1] = gg < 0 ? 0 : gg > 255 ? 255 : gg | 0;
          col[o + 2] = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        }
      } else {
        const r8 = tints[to], g8 = tints[to + 1], b8 = tints[to + 2];
        for (let o = o0; o < o1; o += 3) { col[o] = r8; col[o + 1] = g8; col[o + 2] = b8; }
      }
      if (g.index) {
        const ia = g.index.array;
        for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo;
        io += ia.length;
      } else {
        for (let k = 0; k < pc; k++) idx[io + k] = vo + k;
        io += pc;
      }
      vo += pc;
    }
    if (tired !== null && tired()) { yield; tired(true); }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return { geometry: out, counts, xform: null };
  }
  // (a phone packs it instead: core/heldpack.js after)
  function dropUploaded() { CBZ.held?.after(this); }
  function finishRoomBuild(m, r) {
    const R = m._cbzRoom, g = m.geometry;
    if (!R || R.built) { m._cbzPacked = false; return; }
    const P = r.attributes.position.array;
    // a building hidden while this room was a recipe: its slice is zeroed now
    for (let i = 0; i < R.ranges.length; i++) {
      const e = R.ranges[i]; if (!e._stash) continue;
      const i0 = e.start * 3, n = e.count * 3;
      e._stash = P.slice(i0, i0 + n); e._stashQ = null;
      P.fill(0, i0, i0 + n);
    }
    // one CPU copy: in the streamed (phone) city the arrays go once uploaded
    // (slice hides then write the GPU buffer, rangeSet), as for every merged mesh
    const gpuOnly = CBZ.CONFIG && CBZ.CONFIG.CITY_STREAM === true && CBZ.batchGpuSliceable && CBZ.batchGpuSliceable();
    for (const k in r.attributes) { const a = r.attributes[k]; if (gpuOnly) a.onUpload(dropUploaded); g.setAttribute(k, a); }
    // a struck tower's triangles taken out of this room (batchTriHide)
    if (R.triHides && R.triHides.size) {
      const ia = r.index.array;
      R.triHides.forEach(function (orig, i0) { if (i0 + orig.length <= ia.length) ia.fill(orig[0], i0, i0 + orig.length); });
    }
    if (gpuOnly) r.index.onUpload(dropUploaded);
    g.setIndex(r.index);
    g._cbzNoDraw = false;
    R.built = true;
    m._cbzPacked = false;
    CBZ.roomStats.built++;
  }
  function buildRoom(m) {
    const R = m._cbzRoom;
    if (R.built) { m._cbzPacked = false; return; }
    if (_roomJob && _roomJob.m === m) _roomJob = null;
    const it = bakeRecipeSteps(R, null);
    let step; do step = it.next(); while (!step.done);
    finishRoomBuild(m, step.value.geometry);
  }
  // back to the recipe: the GPU copy and every array go (the dispose event
  // lands in roomDisposed, which drops the attributes)
  function unbuildRoom(m) {
    if (_roomJob && _roomJob.m === m) _roomJob = null;
    if (!m._cbzRoom.built) { m._cbzPacked = true; m.visible = false; return; }
    const g = m.geometry, atts = Object.assign({}, g.attributes), idx = g.index;
    g.dispose();                                   // (every dispose listener has run when this returns)
    dropRoomArrays(g, atts, idx);
  }
  // the attributes go AFTER three's own dispose listener has freed their GL
  // buffers (it walks geometry.attributes; dropping them first would leak
  // the buffers): only those exact attributes, never a rebuilt room's
  function dropRoomArrays(g, atts, idx) {
    for (const k in atts) if (g.attributes[k] === atts[k]) g.deleteAttribute(k);
    if (g.index === idx) g.index = null;
  }
  function roomDisposed(m) {
    return function () {
      const R = m._cbzRoom, g = m.geometry;
      if (!R || !R.built) return;
      // a hidden slice is a mark again: the next bake zeroes it
      for (let i = 0; i < R.ranges.length; i++) {
        const e = R.ranges[i]; if (!e._stash) continue;
        if (e._stash.glBuf) { try { CBZ.renderer.getContext().deleteBuffer(e._stash.glBuf); } catch (er) {} }
        e._stash = ROOM_HIDDEN; e._stashQ = null;
      }
      g._cbzNoDraw = true;
      R.built = false;
      m._cbzPacked = true; m.visible = false;
      CBZ.roomStats.unbuilt++;
      const atts = Object.assign({}, g.attributes), idx = g.index;
      queueMicrotask(function () { dropRoomArrays(g, atts, idx); });
    };
  }
  CBZ.roomStats = { built: 0, unbuilt: 0 };
  function INTERIOR_SPLIT() { return !(CBZ.CONFIG && CBZ.CONFIG.BATCH_INTERIOR_SPLIT === false); }
  const INTERIOR_R = CBZ.isMobileDevice ? 24 : 32;
  /* THROUGH THE GLASS (city/interiorlight.js THE VEIL). A shop's window shows its painted room past VEIL.far metres from the
     eye and thins from there; so what is really in there is built before that (eight metres on), and drawn from two metres
     before it on. It used to be thirty metres (from the body, the eye behind it) with nothing painted: one saw the counters
     come. Nothing is drawn that a painting covers. */
  const VEIL = CBZ.roomVeil || { near: 26, far: 34 };
  const ROOM_MAKE = VEIL.far + 8, ROOM_SHOW = VEIL.far + 2;
  const interiorMeshes = [], _wantedRooms = [], roomsOfHouse = new WeakMap();       // (house's group -> its merged rooms)
  function interiorsGroup(target) {
    let g = target.userData._cbzInteriors;
    if (!g || g.parent !== target) {
      g = new THREE.Group(); g.name = "batch-interiors"; g.userData.dynamic = true;   // (farcull/prune/batch: never measured, hidden or re-merged whole)
      target.add(g); target.userData._cbzInteriors = g;
    }
    return g;
  }
  function isInteriorHostDown(m) {
    const ib = m && m._cbzInteriorBld;
    if (!ib) return false;
    const g = ib.group;
    const rb = g && g.userData && g.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(null, ib)) return true;
      if (rb && rb !== ib && CBZ.isBuildingDown(null, rb)) return true;
    }
    if (ib._tornDown || ib.fallen) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g && g.userData && (g.userData._cbzDown || g.userData._cbzGroupHidden)) return true;
    if (g && !g.visible && !g._cbzFarcullHid) return true;
    return false;
  }
  // in an aircraft with the eye over the roofs: no room can be seen into
  function planeHigh() {
    const pl = CBZ.player, cam = CBZ.camera;
    return !!(pl && (cam ? cam.position.y : (pl.pos ? pl.pos.y || 0 : 0)) > 45 && (pl._aircraft || CBZ.aloft(45)));
  }
  let _intT = 0;
  function interiorTick(dt) {
    _intT -= dt || 0.016;
    if (_intT > 0 || !interiorMeshes.length) return;
    _intT = 0.2;
    const P = CBZ.player && CBZ.player.pos;
    if (!P) return;
    const pl = CBZ.player;
    const sc = CBZ.scene, fogEnd = ((sc && sc.fog && sc.fog.far) || CBZ.cityFogFar || 760) + 30;
    const fastDrive = !!(pl && pl.driving && Math.abs(pl.speed || 0) > 18);       // (the painting stays in the glass meanwhile)
    const glassR = Math.min(fogEnd, fastDrive ? 28 : ROOM_MAKE), cam = CBZ.camera && CBZ.camera.position;
    const py = P.y || 0;
    const inPlaneHigh = planeHigh();
    const breaches = CBZ.cityBreaches;
    const hasBreaches = !!(breaches && breaches.length);
    _wantedRooms.length = 0;
    let w = 0;
    for (let i = 0; i < interiorMeshes.length; i++) {
      const it = interiorMeshes[i], m = it.deref ? it.deref() : it;
      if (!m || m._cbzDead) continue;                              // its geometry was disposed / its job freed and collected
      interiorMeshes[w++] = it;
      if (isInteriorHostDown(m)) {
        if (m._want) { m._want = false; evictRoom(m); }
        m.visible = false;
        continue;
      }
      const I = m._cbzInterior;
      const dxI = Math.abs(P.x - I.x), dzI = Math.abs(P.z - I.z);
      const d2d = Math.max(0, Math.hypot(dxI, dzI) - I.r);
      let dy = 0;
      const bb = m.geometry && m.geometry.boundingBox;
      const bs = m.geometry && m.geometry.boundingSphere;
      if (bb) {
        if (py < bb.min.y) dy = bb.min.y - py; else if (py > bb.max.y) dy = py - bb.max.y;
      } else if (bs) {
        const yLo = bs.center.y - bs.radius, yHi = bs.center.y + bs.radius;
        if (py < yLo) dy = yLo - py; else if (py > yHi) dy = py - yHi;
      }
      const d = dy > 0 ? Math.hypot(d2d, dy) : (Math.hypot(P.x - I.x, P.z - I.z) - I.r);
      // GTA V MLO-STYLE INTERIOR PORTAL CULL:
      // - Indoors / approaching doorway (within building footprint + 4.5 m): draw floor +/- 1 (dy <= 8.5 m).
      // - Outdoors, a house with glass: its ground floor (dy <= 5.2 m) is built out to glassR, shown where he sees in (seesGlass).
      // - Outdoors facing solid opaque wall (!seesGlass, not breached): stay culled until within 5.5 m of entry.
      const insideOrEntry = dxI <= (I.hw || 8) + 4.5 && dzI <= (I.hd || 8) + 4.5;
      let breached = false;
      if (hasBreaches && d2d < 45) {
        for (let k = 0; k < breaches.length; k++) {
          const br = breaches[k];
          if (br && Math.abs(br.x - I.x) < (I.hw || 8) + 3 && Math.abs(br.z - I.z) < (I.hd || 8) + 3) { breached = true; break; }
        }
      }
      let R;
      if (inPlaneHigh) R = -100;
      else if (insideOrEntry || breached) R = dy <= 8.5 ? Math.max(INTERIOR_R, 28) : -100;
      else if (I.faces) R = dy <= 5.2 ? glassR + (CBZ.roomIsGoal && CBZ.roomIsGoal(m._cbzInteriorBld) ? 12 : 0) : -100;            // (made whichever side he is on: he comes round the corner)
      else R = dy <= 5.2 ? 5.5 : -100;
      if (m._want) { if (d > R + (R < 0 ? 0 : 14)) { m._want = false; evictRoom(m); } }
      else if (d < R) m._want = true;
      // a room nobody has drawn yet keeps half-size positions (core/citystream.js)
      // until the frame it enters the view (roomFrame below)
      if (!m._cbzPacked && !(m.geometry.attributes.position && m.geometry.attributes.position._cbzUploaded) && !(m._cbzRoom && m._want)) packRoom(m);
      // (nor what its glass does not show yet)
      m._near = insideOrEntry || breached || seesGlass(I, P.x, P.z) && d < ROOM_SHOW || !!cam && seesGlass(I, cam.x, cam.z) && Math.hypot(cam.x - I.x, cam.z - I.z) - I.r < ROOM_SHOW || !I.faces;
      m.visible = !!m._want && !m._cbzPacked && m._near;      // (a boolean: three draws anything whose visible is not === false)
      if (m._want) _wantedRooms.push(m);
    }
    interiorMeshes.length = w;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(98.7, interiorTick);
  /* EVERY FRAME, the packed rooms that are wanted: the one entering the
     camera's view (with a margin) is expanded and shown on this very frame,
     before it renders, which is exactly when it would have drawn anyway;
     then, with what is left of the time, those he would see if he turned
     round (two came into the picture at once, and the second was a picture
     or three late). */
  const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
  const _rfList = [], _rfPool = [];
  let _rfFrame = 0, _rfCX = NaN, _rfCY = NaN, _rfCZ = NaN, _rfQX = 0, _rfQY = 0, _rfQZ = 0, _rfQW = 1;
  (CBZ.eyeHides || (CBZ.eyeHides = [])).push(function (L) { for (let i = 0; i < _wantedRooms.length; i++) { const m = _wantedRooms[i]; if (m && m._eyeHid && m._near && m._want && !m._cbzPacked) L.push(m); } });
  function _cmpRf(a, b) { return a.d2 - b.d2; }
  function roomFrame() {
    if (!_wantedRooms.length) return;
    const cam = CBZ.camera; if (!cam) return;
    // Flying an aircraft above rooftops: building interior rooms are invisible
    // from outside — never stall flight expanding indoor furniture meshes.
    const pl = CBZ.player;
    if (planeHigh()) return;
    _rfFrame++;
    const fastDrive = !!(pl && pl.driving && Math.abs(pl.speed || 0) > 18);
    const occOn = !!(CBZ.viewOcclusionValid && CBZ.viewOcclusionValid());
    const shFrame = !!(occOn && CBZ.viewOcclusionShadowFrame && CBZ.viewOcclusionShadowFrame());
    let prepared = false, nCand = 0;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const cq = cam.quaternion;
    const camMoved = isNaN(_rfCX) ||
      (cx - _rfCX) * (cx - _rfCX) + (cy - _rfCY) * (cy - _rfCY) + (cz - _rfCZ) * (cz - _rfCZ) > 0.01 ||
      (cq ? Math.abs(cq.x * _rfQX + cq.y * _rfQY + cq.z * _rfQZ + cq.w * _rfQW) < 0.999996875 : true);
    if (camMoved) {
      _rfCX = cx; _rfCY = cy; _rfCZ = cz;
      if (cq) { _rfQX = cq.x; _rfQY = cq.y; _rfQZ = cq.z; _rfQW = cq.w; }
    }
    const budgetMs = CBZ.isMobileDevice ? 1.5 : 1.8;
    const t0 = performance.now();
    let didWork = false;
    if (_roomJob) {
      const jm = _roomJob.m, jR = _roomJob.R;
      if (!jm || !jm._want || jm._cbzDead || jR.built || isInteriorHostDown(jm)) {
        _roomJob = null;
      } else {
        const jbs = jm.geometry && jm.geometry.boundingSphere;
        let jd2 = 0;
        if (jbs) {
          const dx = jbs.center.x - cx, dy = jbs.center.y - cy, dz = jbs.center.z - cz;
          jd2 = dx * dx + dy * dy + dz * dz;
        }
        _roomDeadline = t0 + (jd2 < 144 && jR.nPos <= 16000 ? budgetMs * 2 : budgetMs);
        let step;
        try { step = _roomJob.it.next(); } catch (e) { _roomJob = null; throw e; }
        didWork = true;
        if (!step.done) return;
        _roomJob = null;
        finishRoomBuild(jm, step.value.geometry);
        jm.visible = !!jm._near;
        if (performance.now() - t0 >= budgetMs) return;
      }
    }
    for (let i = 0; i < _wantedRooms.length; i++) {
      const m = _wantedRooms[i];
      if (!m || !m._want || m._cbzDead || isInteriorHostDown(m)) {
        if (m && isInteriorHostDown(m)) { m._want = false; m.visible = false; }
        continue;
      }
      if (!m._cbzPacked) {
        if (!m._near) { m.visible = false; continue; }
        // Also occlusion-cull already-expanded outdoor interior rooms behind skyscrapers
        if (occOn && !shFrame && m.geometry && m.geometry.boundingSphere) {
          if (camMoved || ((_rfFrame + i) & 3) === 0 || m._eyeHid == null) {
            const bs0 = m.geometry.boundingSphere;
            const dx0 = bs0.center.x - cx, dy0 = bs0.center.y - cy, dz0 = bs0.center.z - cz;
            if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > 18 * 18) {
              // (one looks in at a house's windows: its own walls do not hide its rooms, only other houses do)
              const occ = CBZ.isSphereOccluded(bs0.center.x, bs0.center.y, bs0.center.z, bs0.radius + 1.0) && !(CBZ.occ && CBZ.occ.indoors(bs0.center.x, bs0.center.y, bs0.center.z));
              m.visible = !occ; m._eyeHid = occ;
            } else { m._eyeHid = false; if (!m.visible) m.visible = true; }
          }
        } else { m._eyeHid = false; if (!m.visible) m.visible = true; }
        continue;
      }
      if (!prepared) { cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); prepared = true; }
      const bs = m.geometry.boundingSphere;
      let d2 = 0;
      if (bs) {
        const dx = bs.center.x - cx, dy = bs.center.y - cy, dz = bs.center.z - cz;
        d2 = dx * dx + dy * dy + dz * dz;
        if (fastDrive && d2 > 26 * 26) continue;
        _sp.center.copy(bs.center); _sp.radius = bs.radius * 1.3 + 8;
        if (CBZ.roomIsGoal && CBZ.roomIsGoal(m._cbzInteriorBld)) d2 = Math.min(d2, 1);      // (the house he is making for: before all others)
        else if (!_fr.intersectsSphere(_sp) || occOn && d2 > 18 * 18 && CBZ.isSphereOccluded(bs.center.x, bs.center.y, bs.center.z, bs.radius + 1.5) && !(CBZ.occ && CBZ.occ.indoors(bs.center.x, bs.center.y, bs.center.z))) d2 += 1e6;
      }
      let rec = _rfPool[nCand];
      if (!rec) _rfPool[nCand] = rec = { m: null, d2: 0 };
      rec.m = m; rec.d2 = d2;
      _rfList[nCand++] = rec;
    }
    if (!nCand) return;
    _rfList.length = nCand;
    if (nCand > 1) _rfList.sort(_cmpRf);
    for (let i = 0; i < nCand; i++) {
      if ((didWork || i > 0) && performance.now() - t0 >= budgetMs) break;
      const rec = _rfList[i], m = rec.m;
      if ((didWork || i > 0) && rec.d2 >= 1e6 && performance.now() - t0 > 0.4) break;       // (out of his sight: only in a picture that had nothing to do)
      const R = m._cbzRoom;
      if (R) {
        if (!m._want || m._cbzDead || isInteriorHostDown(m)) continue;
        if (R.built) { m._cbzPacked = false; m.visible = !!m._near; continue; }
        _roomDeadline = t0 + (rec.d2 < 144 && R.nPos <= 16000 ? budgetMs * 2 : budgetMs);
        const it = bakeRecipeSteps(R, _roomTired);
        let step;
        try { step = it.next(); } catch (e) { _roomJob = null; throw e; }
        didWork = true;
        if (!step.done) { _roomJob = { m: m, R: R, it: it }; break; }
        finishRoomBuild(m, step.value.geometry);
        m.visible = !!m._near;
      } else {
        expandRoom(m);
        m.visible = !!m._near;
        didWork = true;
      }
    }
    for (let i = 0; i < nCand; i++) _rfList[i].m = null;
    _rfList.length = 0;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.9, roomFrame);
  // is something of the ground floor's furniture still to come (city/fitout.js: its glass is not cleared before)
  CBZ.batchRoomDue = function (b) {
    const g = b && b.group; if (!g) return false;
    if (lazyWork && !lazyWork.job.done && lazyWork.rec.b && lazyWork.rec.b.group === g && lazyWork.rec.minY == null) return true;
    for (let i = 0; i < lazyQueue.length; i++) { const q = lazyQueue[i]; if (!q.done && q.minY == null && q.b && q.b.group === g) return true; }
    const l = roomsOfHouse.get(g); if (!l) return false;
    for (let i = 0; i < l.length; i++) {
      const m = l[i].deref(); if (!m || m._cbzDead) { l.splice(i--, 1); continue; }
      const bb = m.geometry && m.geometry.boundingBox; if (bb && bb.min.y > (g.position.y || 0) + (b.FH || 4)) continue;
      if (m._want && m._cbzPacked) return true;
    }
    return false;
  };
  /* HE IS SET DOWN IN THERE (city/fitout.js roomHere): what is owed of this house is furnished, merged and baked now, not two
     thousandths of a second a picture while he stands in it. Only the floor he stands on of what is packed; the ones over
     and under it come as ever. inside(x, z): within its walls; tall: how high a floor is there (the upper
     half of a bank's hall is a piece of its own). -> had it anything to do with a house here */
  CBZ.batchRoomNow = function (p, inside, tall) {
    const A = CBZ.city && CBZ.city.arena, cur = A && A.root, y = p.y || 0;
    const owed = function (rec) {
      const b = rec.b; if (!b || !b.group || !b.group.parent || lazyDown(b) || rec.root && cur && rec.root !== cur || rec.minY != null && y < rec.minY - 1 || y > lazyTop(b) + 2) return false;
      const r = b.frameYaw ? Math.max(b.w || 16, b.d || 16) / 2 : 0;
      return Math.abs(p.x - rec.ox) < (r || (b.w || 16) / 2) + 0.5 && Math.abs(p.z - rec.oz) < (r || (b.d || 16) / 2) + 0.5;
    };
    let any = false;
    if (lazyWork && !lazyWork.job.done && owed(lazyWork.rec)) { lazyWork.job.finish(); any = true; }
    if (lazyWork && lazyWork.job.done) lazyWork = null;
    for (const rec of lazyQueue.filter(function (q) { return !q.done && owed(q); })) {
      const i = lazyQueue.indexOf(rec); if (i < 0 || !lazyStands(rec.b.group)) continue;
      lazyQueue.splice(i, 1); any = true;
      if (LAZY_MERGE()) lazyDrain(lazySteps(rec)); else lazyFurnish(rec);
    }
    _intT = 0; interiorTick(0);
    for (const m of _wantedRooms.slice()) {
      const I = m._cbzInterior; if (!m._cbzPacked || m._cbzDead || Math.abs(p.x - I.x) > (I.hw || 8) + 0.5 || Math.abs(p.z - I.z) > (I.hd || 8) + 0.5 || inside && !inside(I.x, I.z)) continue;
      const bb = m.geometry && m.geometry.boundingBox; if (bb && (bb.min.y > y + (tall || 4) || y > bb.max.y + 1)) continue;
      const R = m._cbzRoom; any = true;
      if (!R) expandRoom(m);
      else if (R.built) m._cbzPacked = false;
      else {
        _roomDeadline = Infinity;
        const it = _roomJob && _roomJob.m === m ? _roomJob.it : bakeRecipeSteps(R, _roomTired); if (_roomJob && _roomJob.m === m) _roomJob = null;
        let q; do q = it.next(); while (!q.done);
        finishRoomBuild(m, q.value.geometry);
      }
      m.visible = !!m._near;
    }
    return any;
  };
  (CBZ.atCut = CBZ.atCut || []).push(function () { _intT = 0; interiorTick(0); });       // (set down somewhere: the rooms seen from there, in that picture)
  CBZ.batchInteriorAudit = function () { let on = 0, built = 0; for (const it of interiorMeshes) { const m = it.deref ? it.deref() : it; if (!m) continue; if (m.visible) on++; if (m._cbzRoom && m._cbzRoom.built) built++; } return { meshes: interiorMeshes.length, shown: on, built: built, R: INTERIOR_R }; };

  /* ---- THE FAR INTERIOR: NOT BUILT UNTIL SOMEBODY CAN USE IT, THEN BATCHED
     LIKE THE REST ---------------------------------------------------------
     A phone does not furnish a building that stands more than 85 m from the
     eye at world build: city/buildings.js and city/expansion.js queue the
     furnishing here instead (the Spire's upper floors alone are ~11,000
     boxes), and it runs when somebody comes near.

     MEASURED 2026-12-20 (phone profile, the player pinned 150 m up and 350 m
     from the core, looking at it): 20,654 draw calls and 2.76 M triangles
     in one frame, against 1,977 standing in a downtown street. 20,217 of
     them were single boxes and cylinders standing loose in six building
     groups, each with a live matrix: the Spire (11,180), whose 50th floor
     is the campaign's spawn, and the five lots at its foot, every one of
     them inside the plan reach of a player standing 125 m over its roof.
     So a phone built all six in the first second of every session. The
     late furnishing ran after the root's batch pass, whose guard made every
     later call a no-op, so nothing ever merged what it built: a chair
     stayed a draw call of its own for the rest of the session, and only its
     own frustum test stood between it and the GPU. In the street the lens
     and the buildings in front (core/viewscope.js) take most of them; from
     a low pass nothing does. And since the rule that started a build was
     plan distance alone, an aircraft crossing downtown at any height
     furnished every building under its track, two a tick.

     Two rules now (CBZ.CONFIG.LAZY_INTERIOR_MERGE, read every tick):

       1. WHAT A LATE BUILD MAKES GOES THROUGH THE WORLD'S OWN PASSES, in the
          tick that built it, so none of it is ever drawn loose: this file's
          merge (CBZ.batchStaticUnder's late form: furniture becomes room
          recipes in the near-only group, shown by interiorTick exactly like
          a boot-built room; solid pieces join the building's merged shell,
          their slices ledgered for a carve or a demolition), then
          city/localinst.js's pools for the lamps and screens a merge cannot
          take, then core/staticfreeze.js. Only the objects that build made
          are offered (late.only): nothing is merged twice, and the fit-out's
          or an occupation's own merged meshes are never touched.
       2. THE HEIGHT COUNTS. A viewer more than LAZY_ABOVE over the roof, or
          flying (planeHigh: the very test that hides every room), can
          neither see in nor walk in, so the building waits. One building a
          tick, the nearest first.

     Off (false): the old behaviour, exactly (plan distance, two a tick,
     loose meshes). Turned on again, the buildings furnished while it was
     off are batched on the following ticks, one a tick, so both can be
     measured in one world. The furnishing itself is still one synchronous
     call per building. CBZ.lazyInteriorAudit() counts, and times both halves. */
  function LAZY_MERGE() { return !(CBZ.CONFIG && CBZ.CONFIG.LAZY_INTERIOR_MERGE === false); }
  const LAZY_ABOVE = 24;          // m over the roof from which a viewer still starts the build
  const lazyQueue = [];           // queued, not furnished
  const lazyLoose = [];           // furnished, its meshes still loose (the flag was off, or its root's pass had not run)
  let lazyRoot = null, lazyT = 0, lazyWork = null;             // (lazyWork: the house in hand, { rec, job })
  const LZ = CBZ.lazyInteriorStats = { furnished: 0, batched: 0, minted: 0, removed: 0, walls: 0, merged: 0, pooled: 0,
    furnishMs: 0, furnishMaxMs: 0, batchMs: 0, batchMaxMs: 0 };
  function lazyTime(key, t0) { const ms = performance.now() - t0; LZ[key + "Ms"] += ms; if (ms > LZ[key + "MaxMs"]) LZ[key + "MaxMs"] = ms; }
  CBZ.cityLazyInteriorReset = function (root) { if (lazyWork) { lazyGone(lazyWork.rec); lazyWork.job.drop(); lazyWork = null; } lazyQueue.length = 0; lazyLoose.length = 0; lazyRoot = root || null; };
  // fn furnishes building b (centre ox, oz); opts.r: plan reach (45 m), opts.minY: not below this height
  CBZ.cityQueueLazyInterior = function (b, ox, oz, fn, opts) {
    opts = opts || {};
    // (before its glass shows it, from any side of the house, with the time it takes to make)
    const rec = { b: b, ox: ox, oz: oz, fn: fn, done: false, r: Math.max(opts.r != null ? opts.r : 45, opts.minY != null ? 0 : VEIL.far + 12 + Math.max((b && b.w) || 16, (b && b.d) || 16) / 2),
      minY: opts.minY != null ? opts.minY : null, root: lazyRoot, minted: null };
    lazyQueue.push(rec);
    return rec;
  };
  /* IS IT DUE. (px, py, pz) the body, (cx, cy, cz) the eye, `top` the roof's
     height. strict false is the old rule: inside the plan reach of either,
     and (minY) one of them at that height or over it. */
  function lazyDue(rec, top, px, py, pz, cx, cy, cz, flying, strict) {
    const r = rec.r + (rec.minY == null && CBZ.roomIsGoal && CBZ.roomIsGoal(rec.b) ? 30 : 0), r2 = r * r;       // (he runs straight at it)
    const pIn = (px - rec.ox) * (px - rec.ox) + (pz - rec.oz) * (pz - rec.oz) <= r2;
    const cIn = (cx - rec.ox) * (cx - rec.ox) + (cz - rec.oz) * (cz - rec.oz) <= r2;
    if (!pIn && !cIn) return false;
    if (rec.minY != null && py < rec.minY && cy < rec.minY) return false;
    if (!strict) return true;
    if (flying) return false;
    return (pIn && py <= top + LAZY_ABOVE) || (cIn && cy <= top + LAZY_ABOVE);
  }
  CBZ.lazyInteriorDue = lazyDue;
  function lazyTop(b) { const g = b.group; return ((g && g.position.y) || 0) + (b.h || 0); }
  function lazyDown(b) { return !!(CBZ.isBuildingDown && CBZ.isBuildingDown(null, b)); }
  /* A FLOOR AT A TIME. A house was furnished and merged in the step it was due in: 78 to
     219 ms on the Mac (looks/r78 to r81), a second and more for the tower of fifty floors,
     and three times that on a phone, as you came up to its door. Now a furnisher that can
     pause (CBZ.steps) is taken a floor at a time after the step (core/loop.js inPieces),
     and the passes after it in pieces too. WHAT IS MADE IS NOT SHOWN BEFORE IT IS MERGED:
     loose it is a draw call a box, so it stands on no layer until the passes are through.
     It begins forty-five metres off; who is at the wall before it is done gets the rest
     at a quicker pace. */
  function* lazyFurnishSteps(rec) {
    const g = rec.b.group;
    let ms = 0;
    rec.done = true;
    if (!rec.had) {
      rec.had = new Set(); rec.minted = new Set(); rec.hid = new Map();
      g.traverse(function (o) { rec.had.add(o); });
      const fn = rec.fn; rec.fn = null;            // (its closure holds the lot, the door and the planner)
      rec.it = fn.steps ? fn.steps() : (function* () { fn(); })();
    }
    const had = rec.had, minted = rec.minted, hid = rec.hid;
    for (let over = false; !over;) {
      const t0 = performance.now(), one = function () { over = !!rec.it.next().done; };
      // (what it files is its parcel's: core/citystream.js streamInto)
      try { if (CBZ.streamInto) CBZ.streamInto(g, one, true); else one(); } catch (e) { over = true; console.error("[lazy interior]", e); }
      // (the walls it pushed are filed by whoever asks next, systems/physics.js gridFresh: said to be dirty,
      // the grid of the whole city was built anew, fifty thousand boxes, and now it would be so a floor)
      g.traverse(function (o) { if (had.has(o)) return; had.add(o); minted.add(o); o.updateWorldMatrix(false, false); if (o.layers.mask) { hid.set(o, o.layers.mask); o.layers.mask = 0; } });
      const d = performance.now() - t0; ms += d; if (d > (LZ.pieceMaxMs || 0)) LZ.pieceMaxMs = d;
      if (over) break;
      yield;
      // (its parcel went away meanwhile: the rest waits with it, and is done when it stands again)
      if (rec.gone || lazyDown(rec.b)) return false;
      // (or he is making for another one: it goes on from here when that stands)
      if (rec.wait || !lazyStands(g)) { rec.wait = false; rec.done = false; lazyQueue.push(rec); return false; }
    }
    rec.had = rec.it = null;
    // (a furnisher's boxes do not know one another: a leaf's plate in the leaf's own face, a partition's end in the next one's.
    //  No two of them in one plane: before they are merged, city/facade_openings.js)
    if (minted.size > 1 && CBZ.facadeOpenings) {
      let t0 = performance.now(); const long = function (again) { if (again) t0 = performance.now(); return performance.now() - t0 > 3; };
      try { yield* CBZ.facadeOpenings.apartMeshesSteps(g, { only: minted, room: true, tired: long }); } catch (e) { console.error("[lazy interior] apart", e); }
      if (rec.gone) return false;
    }
    LZ.furnished++; LZ.minted += minted.size;
    LZ.furnishMs += ms; if (ms > LZ.furnishMaxMs) LZ.furnishMaxMs = ms;
    if (minted.size) lazyLoose.push(rec); else rec.minted = null;
    return true;
  }
  // (its house is torn down or let go of for good)
  function lazyGone(rec) { rec.gone = true; rec.fn = rec.it = rec.had = rec.minted = rec.hid = null; }
  function lazyShow(rec) { if (!rec.hid) return; rec.hid.forEach(function (m, o) { if (!o.layers.mask) o.layers.mask = m; }); rec.hid = null; }
  function lazyDrain(it) { let q; do q = it.next(); while (!q.done); return q.value; }
  function lazyFurnish(rec) { if (lazyDrain(lazyFurnishSteps(rec))) lazyShow(rec); }
  // in the scene now (a parked stream job's objects are detached whole: core/citystream.js park)
  function lazyStands(o) { let r = o; while (r.parent) r = r.parent; return !!r.isScene; }
  // the batched container a group stands in: the city root, or its stream job's group
  function batchedHome(o) {
    for (let a = o.parent; a; a = a.parent) if (a.userData && a.userData._batched) return a;
    return null;
  }
  /* the passes, over what the build made. False: the container's own pass has
     not run yet (a stream job still building): that pass takes these with the
     rest of the job, and the next tick finds nothing left to do. */
  function* lazyBatchSteps(rec) {
    const g = rec.b.group, home = batchedHome(g);
    if (!home) return false;
    const late = { tops: [g], only: rec.minted }, t0 = performance.now();
    rec.minted = null;
    let res = null, inst = null;
    try { res = yield* CBZ.stepped(CBZ.batchStaticUnder, null, [home, late]); } catch (e) { console.error("[lazy interior] batch", e); }
    yield;
    try { if (CBZ.instanceStaticUnder) inst = yield* CBZ.stepped(CBZ.instanceStaticUnder, null, [home, late]); } catch (e) { console.error("[lazy interior] pools", e); }
    yield;
    try { if (CBZ.freezeStaticUnder) yield* CBZ.stepped(CBZ.freezeStaticUnder, null, [g, late.only]); } catch (e) { console.error("[lazy interior] freeze", e); }
    const made = (res && res.made) || [];
    // (let go of while the passes were at it: nobody will ask for these again)
    if (rec.gone) { for (const m of made) { m._cbzDead = true; if (m.parent) m.parent.remove(m); if (m.geometry) m.geometry.dispose(); } return true; }
    for (let i = 0; i < made.length; i++) {
      // one copy of a merged buffer (the GPU's), and judged by the far cull before a frame draws it
      try { if (CBZ.freeStaticArrays) yield* CBZ.stepped(CBZ.freeStaticArrays, null, [made[i]]); } catch (e) {}
      try { if (CBZ.farcullAdopt) CBZ.farcullAdopt(made[i]); } catch (e) {}
    }
    LZ.batched++; LZ.merged += made.length;
    if (res) { LZ.removed += res.removed; LZ.walls += res.wallHidden; }
    if (inst) LZ.pooled += inst.collapsed;
    lazyTime("batch", t0);
    return true;
  }
  function lazyBatch(rec) { return lazyDrain(lazyBatchSteps(rec)); }
  // both halves, one after the other: what a house is owed when somebody comes near it
  function* lazySteps(rec) {
    if (!(yield* lazyFurnishSteps(rec))) return;                       // (put off: what there is stays unseen)
    try {
      yield;
      const i = lazyLoose.indexOf(rec);
      if (i >= 0 && rec.minted && lazyStands(rec.b.group) && !lazyDown(rec.b) && (yield* lazyBatchSteps(rec))) { const k = lazyLoose.indexOf(rec); if (k >= 0) lazyLoose.splice(k, 1); }
    } finally { lazyShow(rec); }
  }
  // how much of a step it may have: more when he is at its wall, or inside
  function lazyPace() {
    const rec = lazyWork && lazyWork.rec, P = CBZ.player && CBZ.player.pos, b = rec && rec.b, l = CBZ.stepLoad ? CBZ.stepLoad() : 0;
    if (!P || !b) return 2.5;
    if (CBZ.roomIsGoal && CBZ.roomIsGoal(b)) return CBZ.roomPace(b, 99);
    const dx = Math.max(0, Math.abs(P.x - rec.ox) - (b.w || 16) / 2), dz = Math.max(0, Math.abs(P.z - rec.oz) - (b.d || 16) / 2);
    return dx * dx + dz * dz < 12 * 12 ? 4 : l > 1 ? 1.5 : l ? 2 : 3;
  }
  function lazyNearest(px, py, pz, cx, cy, cz, flying, curRoot) {
    let best = null, bestD = Infinity;
    for (let i = lazyQueue.length - 1; i >= 0; i--) {
      const rec = lazyQueue[i], b = rec.b;
      if (rec.done || (rec.root && curRoot && rec.root !== curRoot)) { lazyQueue.splice(i, 1); continue; }
      if (!b || !b.group || !b.group.parent || lazyDown(b)) continue;
      if (!lazyDue(rec, lazyTop(b), px, py, pz, cx, cy, cz, flying, true)) continue;
      const d = CBZ.roomIsGoal && CBZ.roomIsGoal(b) && rec.minY == null ? -1 : Math.min((px - rec.ox) * (px - rec.ox) + (pz - rec.oz) * (pz - rec.oz), (cx - rec.ox) * (cx - rec.ox) + (cz - rec.oz) * (cz - rec.oz));
      if (d < bestD) { bestD = d; best = rec; }
    }
    return best;
  }
  /* The houses that are due where he will stand are furnished from the menu (config.js
     CBZ.atStart, city/mode.js roundHim): he and the lens stand there while this is asked. */
  if (CBZ.atStart) CBZ.atStart(function* () {
    const near = function () {
      const P = CBZ.player && CBZ.player.pos, c = CBZ.camera && CBZ.camera.position, A = CBZ.city && CBZ.city.arena;
      return P && c && A && LAZY_MERGE() ? lazyNearest(P.x, P.y, P.z, c.x, c.y, c.z, false, A.root) : null;
    };
    for (let rec = near(); rec; rec = near()) { lazyQueue.splice(lazyQueue.indexOf(rec), 1); yield* lazySteps(rec); yield; }
  });
  function lazyTick(dt) {
    if (lazyWork && lazyWork.job.done) lazyWork = null;
    if (!lazyQueue.length && !lazyLoose.length) return;
    const gm = CBZ.game;
    if (!gm || gm.mode !== "city") return;
    const P0 = CBZ.player;
    if (P0 && (P0._aircraft || CBZ.aloft(45) || P0.driving && Math.abs(P0.speed || 0) > 18)) return;       // (at the wheel too, it goes in pieces: he pulled up before an empty shop)
    lazyT += dt || 0.016;
    if (lazyT < 0.15) return;
    lazyT = 0;
    const merge = LAZY_MERGE();
    const A = CBZ.city && CBZ.city.arena, curRoot = A && A.root;
    if (lazyQueue.length) {
      const P = CBZ.player, cam = CBZ.camera;
      const px = P && P.pos ? P.pos.x : 1e9, py = P && P.pos ? P.pos.y : 0, pz = P && P.pos ? P.pos.z : 1e9;
      const cx = cam && cam.position ? cam.position.x : px, cy = cam && cam.position ? cam.position.y : py, cz = cam && cam.position ? cam.position.z : pz;
      const flying = planeHigh();
      let built = 0;
      if (!merge) for (let i = lazyQueue.length - 1; i >= 0; i--) {
        const rec = lazyQueue[i], b = rec.b;
        if (rec.done || (rec.root && curRoot && rec.root !== curRoot)) { lazyQueue.splice(i, 1); continue; }
        if (!b || !b.group || !b.group.parent || lazyDown(b)) continue;
        if (!lazyDue(rec, lazyTop(b), px, py, pz, cx, cy, cz, flying, merge)) continue;
        lazyQueue.splice(i, 1);
        lazyFurnish(rec);
        if (++built >= 2) break;
      }
      if (merge && lazyWork && CBZ.roomGoal && CBZ.roomGoal.b) {
        const mine = CBZ.roomIsGoal(lazyWork.rec.b);
        if (mine || lazyQueue.some(function (q) { return !q.done && q.minY == null && CBZ.roomIsGoal(q.b) && lazyStands(q.b.group) && !lazyDown(q.b) && lazyDue(q, lazyTop(q.b), px, py, pz, cx, cy, cz, flying, true); })) { lazyWork.job.first(0, -1); if (!mine) lazyWork.rec.wait = true; }
      }
      if (merge && !lazyWork) {
        const best = lazyNearest(px, py, pz, cx, cy, cz, flying, curRoot);
        if (best) {
          lazyQueue.splice(lazyQueue.indexOf(best), 1);
          if (CBZ.inPieces) lazyWork = { rec: best, job: CBZ.inPieces(lazySteps(best), { name: "rooms", soon: true, ms: lazyPace }) };
          else lazyDrain(lazySteps(best));
        }
      }
    }
    if (merge) {
      for (let i = 0; i < lazyLoose.length; i++) {
        const rec = lazyLoose[i], b = rec.b;
        if (lazyWork && lazyWork.rec === rec) continue;                // (in hand)
        if (!rec.minted || (rec.root && curRoot && rec.root !== curRoot)) { lazyLoose.splice(i--, 1); continue; }
        if (!lazyStands(b.group) || lazyDown(b)) continue;           // parked with its job, or torn down: as it stands
        if (lazyBatch(rec)) { lazyLoose.splice(i, 1); break; }       // one building a tick
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.1, lazyTick);
  CBZ.lazyInteriorAudit = function () {
    let looseMeshes = 0;
    for (const rec of lazyLoose) if (rec.minted) rec.minted.forEach(function (o) { if (o.isMesh && o.parent && o.visible !== false) looseMeshes++; });
    return Object.assign({ on: LAZY_MERGE(), inHand: lazyWork ? [lazyWork.rec.ox, lazyWork.rec.oz, lazyWork.job.done] : null, waits: lazyQueue.map(function (q) { return [Math.round(q.ox), Math.round(q.oz), q.minY, q.b && q.b.w, q.b && q.b.d, !!(q.b && q.b.group && lazyStands(q.b.group))]; }), queued: lazyQueue.length, loose: lazyLoose.length, looseMeshes: looseMeshes }, LZ);
  };

  // TIER-1 REUSABLE VERTEX-COLOR STATIC SUBTREE MERGER:
  // Collapses unbatched static opaque MeshLambert/MeshStandard leaf meshes of
  // ANY solid color under a landmark/building subtree into 1-2 vertex-colored
  // draw calls per material class (preserving cast/receiveShadow, envMap,
  // roughness/metalness, and existing vertex colors; textured meshes fold by
  // exact material id). Skips dynamic, mover, collider-ref, glass, emissive,
  // animated, or custom-shader meshes. Zero visual change.
  const _msMatCache = new Map();
  const _msCol = new THREE.Color();
  /* A RUN OF ONE GEOMETRY IS DRAWN FROM THAT GEOMETRY, NOT COPIED N TIMES.
     The per-material merge below writes every source out in full, so a
     hundred meshes that share ONE geometry became a hundred copies of it.
     Measured 2026-12-20 in the phone world: three bank vaults' shelves of
     cash (city/bank.js cashBrick: 91 to 103 bricks each, every one the same
     1,944-vertex baked brick with the note atlas) were three merged meshes of
     177k to 200k vertices at 44 B a vertex, 24.1 MB of the 25.5 MB this
     function held at spawn, a second time on the GPU once a vault had been
     in view. The pass that follows this one (city/localinst.js) draws such
     a run as one pool from the one geometry, 64 B a brick, and bank.js
     already clears those bricks' userData so that it will: but this merge
     ran first and took them.
     So when the caller says the pools follow (opts.pools), a run that pass
     will pool (its own rule: CBZ.localInstRule) and that the merge would
     write more than POOL_RUN_VERTS extra vertices for is left where it is.
     A light run still merges: it costs little here and would be one more
     draw as a pool. CBZ.CONFIG.MERGE_LEAVES_POOL_RUNS === false: merge all. */
  const POOL_RUN_VERTS = 4096;
  // what was left to the pools (CBZ.mergePoolRuns): runs, their meshes, the vertices not written
  const RUNS = CBZ.mergePoolRuns = { runs: 0, meshes: 0, vertices: 0 };
  function lessPoolRuns(list) {
    const R = CBZ.localInstRule;
    if (!R) return list;
    // the bucket is one material already: a family is one geometry
    const fam = new Map();
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!R.poolable(o)) continue;
      const run = fam.get(o.geometry);
      if (run) run.push(o); else fam.set(o.geometry, [o]);
    }
    const min = R.min();
    let left = null, plats = null;
    fam.forEach(function (run, g) {
      const v = g.attributes.position.count;
      if (run.length < min || (run.length - 1) * v < POOL_RUN_VERTS) return;
      // a platform's own mesh keeps its identity there too (the walk above already left out collider and LOS refs)
      if (!plats) { plats = new Set(); const P = CBZ.platforms; if (P) for (let i = 0; i < P.length; i++) if (P[i] && P[i].ref) plats.add(P[i].ref); }
      if (plats.size) { run = run.filter(function (o) { return !plats.has(o); }); if (run.length < min || (run.length - 1) * v < POOL_RUN_VERTS) return; }
      // pooled a building at a time (city/localinst.js A HEAVY RUN), so asked for by that key
      const by = new Map();
      for (let i = 0; i < run.length; i++) {
        const o = run[i]; R.tight.add(o);
        const k = R.key(o), sub = by.get(k);
        if (sub) sub.push(o); else by.set(k, [o]);
      }
      by.forEach(function (sub) {
        // too few on this side of a tile line to make a pool: they merge, as before
        if (sub.length < min) { for (let i = 0; i < sub.length; i++) R.tight.delete(sub[i]); return; }
        if (!left) left = new Set();
        for (let i = 0; i < sub.length; i++) left.add(sub[i]);
        RUNS.runs++; RUNS.meshes += sub.length; RUNS.vertices += (sub.length - 1) * v;
      });
    });
    return left ? list.filter(function (o) { return !left.has(o); }) : list;
  }
  const FLAT = CBZ.mergeFlat = { roots: 0, meshes: 0, draws: 0 };
  function flatLike(m, g) {
    return (m.isMeshLambertMaterial || m.isMeshStandardMaterial) && !m.map && !m.alphaMap && !m.roughnessMap && !m.metalnessMap && !m.normalMap && !m.bumpMap && !m.emissiveMap &&
      !m.lightMap && !m.aoMap && !m.transparent && !m.alphaTest && !m.polygonOffset && !m.wireframe && !m.flatShading && m.fog !== false && m.depthWrite !== false && m.toneMapped !== false &&
      !(m.emissive && m.emissive.getHex() !== 0) && !(m.isMeshLambertMaterial && m.envMap) && !(m.userData && m.userData.groundSkin) && (!!m.vertexColors === !!g.attributes.color);
  }
  // BGU's merge of plain corners, one after the other, that may stop between two of them. Anything else is BGU's
  function* joinSteps(geos, tired) {
    const A = geos[0].attributes, names = Object.keys(A);
    for (const g of geos) { const B = g.attributes; if (g.index || g.morphAttributes && Object.keys(g.morphAttributes).length || Object.keys(B).length !== names.length || !names.every(function (k) { const a = A[k], b = B[k]; return b && !b.isInterleavedBufferAttribute && a.array.constructor === b.array.constructor && a.itemSize === b.itemSize && a.normalized === b.normalized; })) return THREE.BufferGeometryUtils.mergeBufferGeometries(geos, false); }
    const out = new THREE.BufferGeometry();
    for (const k of names) {
      let n = 0; for (const g of geos) n += g.attributes[k].array.length; const to = new A[k].array.constructor(n); let o = 0;
      for (const g of geos) { const a = g.attributes[k].array; to.set(a, o); o += a.length; if (tired()) { yield; tired(true); } }
      out.setAttribute(k, new THREE.BufferAttribute(to, A[k].itemSize, A[k].normalized));
    }
    return out;
  }
  // (in pieces as well, config.js CBZ.stepped: a field's terminal, or its hangars, was forty milliseconds of this in one frame)
  CBZ.mergeStaticSubtree = function () { const it = subtreeSteps.apply(this, arguments); let r; while (!(r = it.next()).done); return r.value; };
  CBZ.mergeStaticSubtree.steps = function () { return subtreeSteps.apply(this, arguments); };
  function* subtreeSteps(root, label, opts) {
    const tired = CBZ.pacer ? CBZ.pacer(3) : function () { return false; };
    const BGU = THREE.BufferGeometryUtils;
    if (!root || !BGU || !BGU.mergeBufferGeometries) return 0;
    opts = opts || {};
    const skipNames = opts.skipNames || /radar|windsock|asr|beacon|door|lift|elevator|rotor|prop|flag|fan|screen|sign|glass|window|pane/i;
    try {
      root.updateMatrixWorld(true);
      const invR = new THREE.Matrix4().copy(root.matrixWorld).invert();
      let refSet = opts.refSet;
      if (!refSet) {
        refSet = new Set();
        const cols = CBZ.colliders;
        if (cols) for (let i = 0; i < cols.length; i++) if (cols[i] && cols[i].ref) refSet.add(cols[i].ref);
        const los = CBZ.losBlockers;
        if (los) for (let i = 0; i < los.length; i++) if (los[i]) refSet.add(los[i]);
      }
      const vcBuckets = new Map(), flatOf = new Map();
      const exactBuckets = new Map();
      const walkM = function (o) {
        if (!o || o.visible === false) return;
        if (o !== root && o.isGroup && refSet.has(o)) return;    // a knockable moves as a unit
        if (o.userData && (o.userData.dynamic || o.userData.mover || o.userData.adBoard || o.userData._anim || o.userData.noBatch || o.userData.glassPool || o.userData.terrain || o.userData.underlay)) return;
        if (o.name && skipNames.test(o.name)) return;
        if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.children.length && !refSet.has(o)) {
          if (o.renderOrder || (o.layers && o.layers.mask !== 1) || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || o.frustumCulled === false) return;
          if (o.matrixWorld && o.matrixWorld.determinant() <= 0) return;
          const m = o.material, g = o.geometry;
          if (m && !Array.isArray(m) && !m._afNight && !m._ad && g && g.isBufferGeometry && !g._cbzFreed && g.attributes && g.attributes.position &&
              !(g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length)) {
            const udKeys = o.userData ? Object.keys(o.userData) : null;
            const udClean = !udKeys || udKeys.length === 0 ||
              (udKeys.length === 1 && (udKeys[0] === "_cbzStatic" || (opts.allowFrozen && (udKeys[0] === "frozen" || udKeys[0] === "_motel"))));
            if (!udClean) return;
            /* THIS HAS BEEN FALSE FOR EVERYTHING SINCE r187, where every material has an
               onBeforeCompile (an empty one on the prototype): plain colours are merged a
               material at a time below, never into one mesh with a colour a corner. It stays
               so until it is known that it pays: as written that merge forgets flat shading, a
               fog switched off and how strong a reflection is, and writes every corner out in
               floats, more memory than it saves draws. CBZ.mergeFlat counts what it could save:
               the draws less, had the ones that lose nothing by it been one mesh. */
            if (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile && flatLike(m, g)) {
              const fk = (m.isMeshStandardMaterial ? "S" + m.roughness + "|" + m.metalness + "|" + m.envMapIntensity + "|" + (m.envMap ? m.envMap.id : 0) : "L") + "|" + m.side + (o.castShadow ? "c" : "") + (o.receiveShadow ? "r" : "");
              let S = flatOf.get(fk); if (!S) flatOf.set(fk, S = new Set()); S.add(m.id); FLAT.meshes++;
            }
            const isFlatColor = (m.isMeshLambertMaterial || m.isMeshStandardMaterial) && !m.map && !m.alphaMap && !m.roughnessMap &&
              !m.metalnessMap && !m.normalMap && !m.bumpMap && !m.emissiveMap && !m.transparent && (m.opacity == null || m.opacity >= 0.99) &&
              !(m.emissive && (m.emissive.r > 0.02 || m.emissive.g > 0.02 || m.emissive.b > 0.02)) &&
              !m.polygonOffset && !m.wireframe && !m.onBeforeCompile;
            if (isFlatColor) {
              const rQ = m.isMeshStandardMaterial ? Math.round((m.roughness != null ? m.roughness : 0.8) * 10) : -1;
              const mQ = m.isMeshStandardMaterial ? Math.round((m.metalness != null ? m.metalness : 0) * 10) : -1;
              const envId = m.envMap ? m.envMap.id : 0;
              const k = (m.isMeshStandardMaterial ? "S" : "L") + "|" + rQ + "|" + mQ + "|" + (m.side | 0) + "|" + envId + "|" + (o.castShadow ? 1 : 0) + "|" + (o.receiveShadow ? 1 : 0);
              let bk = vcBuckets.get(k);
              if (!bk) { bk = { key: k, std: !!m.isMeshStandardMaterial, rough: rQ / 10, metal: mQ / 10, side: m.side, envMap: m.envMap || null, cast: !!o.castShadow, recv: !!o.receiveShadow, list: [] }; vcBuckets.set(k, bk); }
              bk.list.push(o);
              return;
            }
            const hasUv = !!g.attributes.uv, hasCol = !!g.attributes.color, hasNrm = !!g.attributes.normal;
            const k = m.id + "|" + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + "|" + (hasUv ? 1 : 0) + (hasCol ? 1 : 0) + (hasNrm ? 1 : 0);
            let bk = exactBuckets.get(k);
            if (!bk) { bk = { mat: m, cast: !!o.castShadow, recv: !!o.receiveShadow, list: [] }; exactBuckets.set(k, bk); }
            bk.list.push(o);
            return;
          }
        }
        const ch = o.children;
        for (let i = 0; i < ch.length; i++) walkM(ch[i]);
      };
      walkM(root);
      flatOf.forEach(function (S) { FLAT.draws += S.size - 1; }); FLAT.roots++;
      const rel = new THREE.Matrix4();
      const toFloat32Attr = function (g, name) {
        const a = g.attributes && g.attributes[name];
        if (!a || !a.array || a.array instanceof Float32Array) return;
        const src = a.array, n = src.length;
        const dst = new Float32Array(n);
        if (a.normalized) {
          const inv = src instanceof Int8Array ? (1 / 127)
            : src instanceof Uint8Array ? (1 / 255)
            : src instanceof Int16Array ? (1 / 32767)
            : src instanceof Uint16Array ? (1 / 65535) : 1;
          for (let k = 0; k < n; k++) dst[k] = src[k] * inv;
        } else {
          for (let k = 0; k < n; k++) dst[k] = src[k];
        }
        g.setAttribute(name, new THREE.BufferAttribute(dst, a.itemSize, false));
      };
      let mergedCalls = 0;
      for (const bk of vcBuckets.values()) {
        if (bk.list.length < 2) continue;
        const geos = [];
        for (let i = 0; i < bk.list.length; i++) {
          const o = bk.list[i], m = o.material;
          const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
          if (g0.attributes.uv) g0.deleteAttribute("uv");
          if (g0.attributes.uv2) g0.deleteAttribute("uv2");
          toFloat32Attr(g0, "position");
          toFloat32Attr(g0, "normal");
          rel.multiplyMatrices(invR, o.matrixWorld);
          g0.applyMatrix4(rel);
          if (!g0.attributes.normal) g0.computeVertexNormals();
          const nV = g0.attributes.position.count;
          const colArr = new Uint8Array(nV * 3);
          const mc = m.color ? _msCol.copy(m.color) : _msCol.setRGB(1, 1, 1);
          const mr = mc.r, mg = mc.g, mb = mc.b;
          const srcC = g0.attributes.color;
          if (srcC && srcC.array) {
            const isU8 = srcC.array instanceof Uint8Array;
            const sc = isU8 ? (1 / 255) : 1;
            const item = srcC.itemSize || 3;
            for (let v = 0; v < nV; v++) {
              const r = srcC.array[v * item] * sc * mr;
              const gr = srcC.array[v * item + 1] * sc * mg;
              const b = srcC.array[v * item + 2] * sc * mb;
              colArr[v * 3] = r >= 1 ? 255 : (r <= 0 ? 0 : Math.round(r * 255));
              colArr[v * 3 + 1] = gr >= 1 ? 255 : (gr <= 0 ? 0 : Math.round(gr * 255));
              colArr[v * 3 + 2] = b >= 1 ? 255 : (b <= 0 ? 0 : Math.round(b * 255));
            }
          } else {
            const r8 = mr >= 1 ? 255 : (mr <= 0 ? 0 : Math.round(mr * 255));
            const g8 = mg >= 1 ? 255 : (mg <= 0 ? 0 : Math.round(mg * 255));
            const b8 = mb >= 1 ? 255 : (mb <= 0 ? 0 : Math.round(mb * 255));
            for (let v = 0; v < nV; v++) { colArr[v * 3] = r8; colArr[v * 3 + 1] = g8; colArr[v * 3 + 2] = b8; }
          }
          g0.setAttribute("color", new THREE.BufferAttribute(colArr, 3, true));
          geos.push(g0); if (tired()) { yield; tired(true); }
        }
        const merged = yield* joinSteps(geos, tired);
        for (let i = 0; i < geos.length; i++) geos[i].dispose();
        if (!merged) continue;
        bounds(merged);
        let mat = _msMatCache.get(bk.key);
        if (!mat) {
          mat = bk.std
            ? new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: bk.rough, metalness: bk.metal, side: bk.side, envMap: bk.envMap })
            : new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: bk.side });
          mat._shared = true;
          _msMatCache.set(bk.key, mat);
        }
        const mm = new THREE.Mesh(merged, mat);
        mm.name = label || "static-vc-merged";
        mm.castShadow = bk.cast; mm.receiveShadow = bk.recv;
        root.add(mm);
        for (let i = 0; i < bk.list.length; i++) { const o = bk.list[i]; if (o.parent) o.parent.remove(o); }
        mergedCalls += bk.list.length - 1;
      }
      for (const bk of exactBuckets.values()) {
        if (opts.pools) bk.list = lessPoolRuns(bk.list);
        if (bk.list.length < 2) continue;
        const geos = [];
        for (let i = 0; i < bk.list.length; i++) {
          const o = bk.list[i];
          const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
          for (const an in g0.attributes) toFloat32Attr(g0, an);
          rel.multiplyMatrices(invR, o.matrixWorld);
          g0.applyMatrix4(rel);
          geos.push(g0); if (tired()) { yield; tired(true); }
        }
        const merged = yield* joinSteps(geos, tired);
        for (let i = 0; i < geos.length; i++) geos[i].dispose();
        if (!merged) continue;
        bounds(merged);
        const mm = new THREE.Mesh(merged, bk.mat);
        mm.name = label || "static-merged";
        mm.castShadow = bk.cast; mm.receiveShadow = bk.recv;
        root.add(mm);
        for (let i = 0; i < bk.list.length; i++) { const o = bk.list[i]; if (o.parent) o.parent.remove(o); }
        mergedCalls += bk.list.length - 1;
      }
      return mergedCalls;
    } catch (e) { return 0; }
  }

  /* LATE CONTENT (the second argument). What is built under a root AFTER its
     pass ran used to have no way in: the guard below made every later call
     a no-op, so a phone's deferred interiors (THE FAR INTERIOR, further
     down) stayed one draw call a box for the rest of the session.
     `late = { tops: [Object3D], only: Set<Object3D> }` runs the same pass
     over just the tops' subtrees and just the objects the late build made
     (see run). It needs a root the pass has already run on, and returns
     what run returns (`made`: the merged meshes it added). */
  CBZ.batchStaticUnder = CBZ.steps(function* (root, late) {
    if (!root) return null;
    if (late) {
      if (!root.userData._batched || !late.tops || !late.only) return null;
      // (a geometry packed away with a parked job comes back before it is read: core/citystream.js expandTree)
      if (CBZ.geoExpandAll) late.only.forEach(function (o) {
        const g = o.geometry, A = g && g.attributes;
        if (A && ((A.position && A.position._cbzQ) || (A.normal && A.normal._cbzQn))) CBZ.geoExpandAll(g);
      });
      if (CBZ.goreNoteStatics) { try { for (const t of late.tops) CBZ.goreNoteStatics(t); } catch (e) { console.error("[gore statics]", e); } }
      // (no follow-up VC merge: mergeStaticSubtree walks a whole shell and
      // would take the fit-out's and the occupation's own merged meshes with it)
      return yield* runSteps(root, true, late);
    }
    if (root.userData._batched) return null;
    root.userData._batched = true;
    // the drawn boxes no collider stands for (door frames, sills, rails) are
    // written down for the blood's sweep BEFORE they merge into buffers that
    // keep no CPU copy (systems/gore.js THE DRAWN BOXES)
    if (CBZ.goreNoteStatics) { try { yield* CBZ.stepped(CBZ.goreNoteStatics, null, [root]); } catch (e) { console.error("[gore statics]", e); } }
    yield;
    const res = yield* runSteps(root, true);
    const tired = CBZ.pacer();
    // TIER-1 FOLLOW-UP VC MERGE: fold leftover static Standard/Lambert leaf
    // meshes inside building shells (bld:b) and _builder landmark subtrees
    // that the main flat-Lambert batcher left as hundreds of tiny 50-tri draws.
    try {
      // The follow-up must honour the same movable groups and floor refs as
      // runSteps. Query the physics index instead of copying every city box.
      const isRef = CBZ.colliderRefHas;
      const refs = root._streamRefs || new Set(CBZ.losBlockers || []);
      if (!isRef) for (const c of (CBZ.colliders || [])) if (c && c.ref) refs.add(c.ref);
      if (!root._streamRefs) for (const p of (CBZ.platforms || [])) if (p && p.ref) refs.add(p.ref);
      const refSet = isRef ? { has(o) { return refs.has(o) || isRef(o); } } : refs;
      // the pools follow this pass on every root that carries these groups
      // (city/mode.js, core/citystream.js: batch, then CBZ.instanceStaticUnder),
      // unless they are off or have already been over this root
      const LR = CBZ.localInstRule;
      const pools = !!(LR && LR.on() && !root.userData._localInstanced && !(CBZ.CONFIG && CBZ.CONFIG.MERGE_LEAVES_POOL_RUNS === false));
      const kids = root.children;
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (!ch || !ch.isGroup || !ch.children.length) continue;
        const ud = ch.userData;
        if (!ud || (!ud.bld && !ud._builder)) continue;
        if (ud.dynamic || ud.mover) continue;
        CBZ.mergeStaticSubtree(ch, ud.bld ? "bld-vc-merge" : "landmark-vc-merge", { refSet: refSet, pools: pools });
        if (tired()) { yield; tired(true); }
      }
    } catch (e) {}
    return res;
  });

  /* ---- TEXTURED STATICS: merge per MATERIAL per tile ----------------------
     Everything above refuses a mesh with a map (a merged V2 bucket shares ONE
     white vertex-colour material, and a texture cannot ride a vertex colour).
     But two static meshes that already share the SAME material object — the
     same map, the same shader, the same uniforms — draw identically from one
     buffer: nothing is re-coloured, the material is the one they had. So this
     pass buckets what batch and localinst LEFT (visible, unreferenced, no
     userData, single material with a map, opaque) by material + 112 m tile +
     shadow flags + attribute layout, bakes world matrices while copying, and
     draws each bucket once. Float32 normals are kept (Standard/Phong
     specular reads them), uv/uv2/colour copied as they are.
     Run by CBZ.ensurePrisonBatched (measured: 26,639 jail meshes into 188
     draws; it replaced world/prisonkit.js's private merger). The city does
     not call it: 9 buckets / 32 meshes, since nearly every textured city mesh
     carries userData. A root that also uses localinst must run this AFTER it,
     or a prop repeated in a 672 m cell becomes one draw per 112 m tile.
     Skipped, kept live: mirrored meshes (a negative determinant flips the
     winding), morph targets, custom onBeforeRender,
     renderOrder, frustumCulled=false, non-default layers, transparent.
     Originals are removed and ledgered per top group exactly like the inert
     pass, so demolition's batchHideGroup still zeroes a building's slice. */
  const _texAttrs = ["position", "normal", "uv", "uv2", "color"];
  const _defaultOBR = THREE.Object3D.prototype.onBeforeRender;
  function texKey(m) {
    const mat = m.material;
    if (!mat || Array.isArray(mat) || !mat.map) return null;
    // cut-out alpha (alphaTest + depth writes: the jail's chain-link) sorts
    // like an opaque surface; real blending does not survive a merge
    if ((mat.transparent && !(mat.alphaTest > 0 && mat.depthWrite)) || mat.opacity < 1) return null;
    if (m.renderOrder || m.frustumCulled === false || m.layers.mask !== 1) return null;
    if (m.onBeforeRender !== _defaultOBR) return null;
    const g = m.geometry;
    if (!g || !g.isBufferGeometry || !g.attributes.position || !g.attributes.normal) return null;
    const pa = g.attributes.position, na = g.attributes.normal;
    if (!(pa.array instanceof Float32Array)) return null;
    if (!(na.array instanceof Float32Array || (na.normalized && na.array instanceof Int8Array))) return null;
    // geometry groups only matter to an ARRAY material; a single material draws
    // the whole range (r128 renderObject with group null), so a BoxGeometry's
    // six face groups are no reason to keep it live
    if (g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return null;
    if (g.morphAttributes && Object.keys(g.morphAttributes).length) return null;
    let sig = "";
    for (const name in g.attributes) {
      const i = _texAttrs.indexOf(name);
      if (i < 0) return null;                         // tangents, skin, custom: keep live
      const a = g.attributes[name];
      if (a.isInterleavedBufferAttribute || !a.array) return null;
      if (name === "normal" || name === "color") sig += name + a.itemSize + ";";
      else sig += name + a.itemSize + (a.normalized ? "n" : "") + a.array.constructor.name + ";";
    }
    if (m.matrixWorld.determinant() < 0) return null;
    return mat.uuid + "|" + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0) + "|" + sig;
  }
  const _tn3 = new THREE.Matrix3();
  function canWrapTexUV(mat) {
    if (!mat) return false;
    const maps = [mat.map, mat.bumpMap, mat.roughnessMap, mat.metalnessMap, mat.alphaMap, mat.aoMap, mat.emissiveMap];
    let hasAny = false;
    for (let i = 0; i < maps.length; i++) {
      const t = maps[i];
      if (!t) continue;
      hasAny = true;
      if (t.wrapS !== THREE.RepeatWrapping || t.wrapT !== THREE.RepeatWrapping) return false;
      if (t.offset && (t.offset.x !== 0 || t.offset.y !== 0)) return false;
      if (t.repeat && (t.repeat.x !== 1 || t.repeat.y !== 1)) return false;
      if (t.rotation) return false;
    }
    return hasAny;
  }
  function bakeMergeTextured(meshes, quantPos) {
    const g0 = meshes[0].geometry;
    const names = Object.keys(g0.attributes);
    let nPos = 0, nIdx = 0;
    const counts = new Array(meshes.length);
    for (let i = 0; i < meshes.length; i++) {
      const g = meshes[i].geometry, pc = g.attributes.position.count;
      counts[i] = pc; nPos += pc; nIdx += g.index ? g.index.count : pc;
    }
    const out = new THREE.BufferGeometry();
    const pos = roomy(Float32Array, nPos * 3);
    const nrm = roomy(Int8Array, nPos * 3);
    const dst = { position: pos, normal: nrm };
    for (const name of names) {
      if (name === "position" || name === "normal") continue;
      const a = g0.attributes[name];
      if (name === "color" && a.itemSize === 3) {
        dst[name] = roomy(Uint8Array, nPos * 3);
      } else {
        dst[name] = new a.array.constructor(nPos * a.itemSize);
      }
    }
    const wrapUV = canWrapTexUV(meshes[0].material);
    const idx = nPos > 65535 ? roomy(Uint32Array, nIdx) : roomy(Uint16Array, nIdx);
    let vo = 0, io = 0;
    for (let mi = 0; mi < meshes.length; mi++) {
      const m = meshes[mi], g = m.geometry, pc = counts[mi];
      const e = m.matrixWorld.elements;
      const ne = _tn3.getNormalMatrix(m.matrixWorld).elements;
      const pa = g.attributes.position, p = pa.array;
      const ps = pa.normalized && !(p instanceof Float32Array) && !(p instanceof Float64Array)
        ? (p instanceof Int16Array ? 1 / 32767 : p instanceof Int8Array ? 1 / 127 : p instanceof Uint16Array ? 1 / 65535 : p instanceof Uint8Array ? 1 / 255 : 1) : 1;
      for (let s = 0, o = vo * 3; s < pc * 3; s += 3, o += 3) {
        const x = p[s] * ps, y = p[s + 1] * ps, z = p[s + 2] * ps;
        pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      const na = g.attributes.normal, n = na.array;
      const ns = na.normalized && n instanceof Int8Array ? 1 / 127 : 1;
      for (let s = 0, o = vo * 3; s < pc * 3; s += 3, o += 3) {
        const a = n[s] * ns, b = n[s + 1] * ns, c = n[s + 2] * ns;
        let nx = ne[0] * a + ne[3] * b + ne[6] * c, ny = ne[1] * a + ne[4] * b + ne[7] * c, nz = ne[2] * a + ne[5] * b + ne[8] * c;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= l; ny /= l; nz /= l;
        const qx = (nx * 127 + (nx < 0 ? -0.5 : 0.5)) | 0;
        const qy = (ny * 127 + (ny < 0 ? -0.5 : 0.5)) | 0;
        const qz = (nz * 127 + (nz < 0 ? -0.5 : 0.5)) | 0;
        nrm[o] = qx < -127 ? -127 : qx > 127 ? 127 : qx;
        nrm[o + 1] = qy < -127 ? -127 : qy > 127 ? 127 : qy;
        nrm[o + 2] = qz < -127 ? -127 : qz > 127 ? 127 : qz;
      }
      for (const name of names) {
        if (name === "position" || name === "normal") continue;
        const a = g.attributes[name];
        if (name === "color" && a.itemSize === 3) {
          const C = dst.color, src = a.array, o0 = vo * 3, len = pc * 3;
          if (a.normalized && src instanceof Uint8Array) {
            C.set(src.subarray(0, len), o0);
          } else {
            const cs = a.normalized && !(src instanceof Float32Array) && !(src instanceof Float64Array) ? 1 / 255 : 1;
            for (let k = 0; k < len; k++) {
              const v = Math.round(src[k] * cs * 255);
              C[o0 + k] = v < 0 ? 0 : v > 255 ? 255 : v;
            }
          }
        } else if ((name === "uv" || name === "uv2") && wrapUV && a.itemSize === 2 && a.array instanceof Float32Array) {
          const src = a.array, U = dst[name], o0 = vo * 2, len = pc * 2;
          let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
          for (let k = 0; k < len; k += 2) {
            const u = src[k], v = src[k + 1];
            if (u < uMin) uMin = u; if (u > uMax) uMax = u;
            if (v < vMin) vMin = v; if (v > vMax) vMax = v;
          }
          // Exact integer UV shift is mathematically lossless under RepeatWrapping
          // and brings worldUV patches near zero so Float16 packing keeps <0.002 UV precision.
          const su = isFinite(uMin) ? Math.round((uMin + uMax) * 0.5) : 0;
          const sv = isFinite(vMin) ? Math.round((vMin + vMax) * 0.5) : 0;
          if (su || sv) {
            for (let k = 0; k < len; k += 2) { U[o0 + k] = src[k] - su; U[o0 + k + 1] = src[k + 1] - sv; }
          } else {
            U.set(src.subarray(0, len), o0);
          }
        } else {
          dst[name].set(a.array.subarray(0, pc * a.itemSize), vo * a.itemSize);
        }
      }
      if (g.index) {
        const ia = g.index.array;
        for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo;
        io += ia.length;
      } else {
        for (let k = 0; k < pc; k++) idx[io + k] = vo + k;
        io += pc;
      }
      vo += pc;
    }
    const xform = quantPos ? quantizePosition(pos, nPos, 96) : null;
    out.setAttribute("position", xform ? xform.attr : new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
    const canHalfUV = !!(THREE.Float16BufferAttribute && THREE.DataUtils && THREE.DataUtils.toHalfFloat && goGL());
    for (const name of names) {
      if (name === "position" || name === "normal") continue;
      const a = g0.attributes[name];
      if (name === "color" && a.itemSize === 3) {
        out.setAttribute("color", new THREE.BufferAttribute(dst.color, 3, true));
      } else if (canHalfUV && (name === "uv" || name === "uv2") && dst[name] instanceof Float32Array) {
        const arr = dst[name];
        let maxAbs = 0;
        for (let i = 0; i < arr.length; i++) { const av = arr[i] < 0 ? -arr[i] : arr[i]; if (av > maxAbs) maxAbs = av; }
        if (maxAbs <= 8.0) {
          const ha = new THREE.Float16BufferAttribute(arr.length, a.itemSize);
          const haArr = ha.array, toHF = THREE.DataUtils.toHalfFloat;
          for (let i = 0; i < arr.length; i++) haArr[i] = toHF(arr[i]);
          out.setAttribute(name, ha);
        } else {
          out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
        }
      } else {
        out.setAttribute(name, new THREE.BufferAttribute(dst[name], a.itemSize, a.normalized));
      }
    }
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return { geometry: out, counts, xform };
  }
  // (it may stop between two buckets, as the pass above does)
  CBZ.batchTexturedUnder = CBZ.steps(function* (target) {
    const tired = CBZ.pacer();
    if (!target || target.userData._texBatched) return null;
    target.userData._texBatched = true;
    const isPrison = !!(CBZ.prisonRoot && target === CBZ.prisonRoot);
    const losSet = new Set(CBZ.losBlockers || []);
    const refSet = new Set(), liveGroups = new Set();
    for (const c of (CBZ.colliders || [])) if (c && c.ref) { refSet.add(c.ref); if (c.ref.isGroup) liveGroups.add(c.ref); }
    for (const p of (CBZ.platforms || [])) if (p && p.ref) refSet.add(p.ref);
    const buckets = new Map();
    function topOf(m) {
      let o = m, prev = m;
      while (o && o.parent && o.parent !== target) { prev = o; o = o.parent; }
      return (o && o.parent === target) ? o : prev;
    }
    function walk(o) {
      if (o.visible === false) return;                 // hidden stays hidden, live (localinst originals too)
      if (o.userData && (o.userData.dynamic || o.userData.mover)) return;
      if (liveGroups.has(o)) return;
      if (o.isMesh) {
        if (o.isInstancedMesh || o.isSkinnedMesh) return;
        if (hasBlockingUserData(o, isPrison)) return;
        const referenced = losSet.has(o) || refSet.has(o);
        if (referenced && !isPrison) return;
        const k = texKey(o);
        if (!k) return;
        const wc = worldCenterXZ(o);
        const key = (referenced ? "XW" : "X") + Math.floor(wc.x / TILE) + "," + Math.floor(wc.z / TILE) + "|" + k;
        let b = buckets.get(key);
        if (!b) { b = { meshes: [], tops: [], hide: referenced }; buckets.set(key, b); }
        b.meshes.push(o); b.tops.push(topOf(o));
        return;
      }
      const kids = o.children;
      for (let i = 0; i < kids.length; i++) walk(kids[i]);
    }
    target.updateWorldMatrix(true, true);
    for (const c of target.children.slice()) walk(c);
    let merged = 0, removed = 0;
    const doomed = new Set();
    for (const b of buckets.values()) {
      if (tired()) { yield; tired(true); }
      if (b.meshes.length < 2) continue;
      const chunks = splitChunks(b.meshes, b.tops);
      for (let ci = 0; ci < chunks.length; ci++) {
        const meshes = chunks[ci].meshes, tops = chunks[ci].tops;
        if (!meshes.length) continue;
        const r = bakeMergeTextured(meshes, true);
        bounds(r.geometry);
        const proto = meshes[0];
        const mesh = new THREE.Mesh(r.geometry, proto.material);
        mesh.name = "batch-tex";
        mesh.castShadow = proto.castShadow;
        mesh.receiveShadow = proto.receiveShadow;
        if (r.xform) {
          mesh.position.set(r.xform.cx, r.xform.cy, r.xform.cz);
          mesh.scale.set(r.xform.s, r.xform.s, r.xform.s);
          mesh.updateMatrix();
        }
        mesh.matrixAutoUpdate = false;
        target.add(mesh);
        if (r.xform) mesh.updateWorldMatrix(true, false);
        if (b.hide) {
          // Referenced prison walls stay invisible in the graph for LOS/collider identity;
          // each wall's slice is recorded in wallSlices so C4 carving (batchWallHide) works.
          let off = 0;
          for (let i = 0; i < meshes.length; i++) {
            const m = meshes[i], cnt = r.counts[i];
            wallSlices.set(m, { mesh, start: off, count: cnt, _stash: null });
            addRange(tops[i], { mesh, start: off, count: cnt });
            off += cnt;
            m.visible = false; if (m.isPiece === true && CBZ.isMobileDevice) CBZ.thinPiece(m, true);      // (core/piece.js: it has been read)
            if (isPrison) m._cbzBatchHidden = true;
            const par = m.parent;
            if (par && !m.children.length) {
              let bin = par._cbzHiddenBin;
              if (!bin) {
                bin = new THREE.Group();
                bin.name = "cbz-hidden-bin";
                bin.visible = false;
                bin.matrixAutoUpdate = false;
                bin.matrixWorldNeedsUpdate = false;
                bin.matrixWorld.copy(par.matrixWorld);
                par._cbzHiddenBin = bin;
                par.add(bin);
              }
              bin.add(m);
            }
            removed++;
          }
        } else {
          let off = 0, runTop = null, runStart = 0;
          for (let i = 0; i < r.counts.length; i++) {
            const top = tops[i];
            if (top !== runTop) {
              if (runTop && off > runStart) addRange(runTop, { mesh, start: runStart, count: off - runStart });
              runTop = top; runStart = off;
            }
            off += r.counts[i];
          }
          if (runTop && off > runStart) addRange(runTop, { mesh, start: runStart, count: off - runStart });
          // geometry is NOT disposed: textured kit geometry is often shared with
          // live meshes elsewhere; the detached originals simply go to the GC
          for (const m of meshes) { if (m.parent) doomed.add(m); removed++; }
        }
        merged++;
      }
    }
    if (doomed.size) {
      const parents = new Set();
      doomed.forEach((m) => { if (m.parent) parents.add(m.parent); });      // (a merge takes several frames: his district may have been put away meanwhile)
      parents.forEach((p) => { p.children = p.children.filter((c) => !doomed.has(c)); });
      doomed.forEach((m) => { m.parent = null; m.dispatchEvent({ type: "removed" }); });
    }
    const st = CBZ.batchStats || (CBZ.batchStats = {});
    st.texMerged = (st.texMerged || 0) + merged;
    st.texRemoved = (st.texRemoved || 0) + removed;
    return { merged, removed };
  });

  const _noop = function () {};
  function packPrisonGeoAttrs(g, mesh, canQuantPos) {
    const canHalf = !!(THREE.Float16BufferAttribute && THREE.DataUtils && THREE.DataUtils.toHalfFloat && goGL());
    const na = g.attributes.normal;
    if (na && !na.isInterleavedBufferAttribute && !na._cbzUploaded && na.itemSize === 3 && na.array instanceof Float32Array) {
      const src = na.array, dst = roomy(Int8Array, src.length);
      for (let i = 0; i < src.length; i++) {
        const v = (src[i] * 127 + (src[i] < 0 ? -0.5 : 0.5)) | 0;
        dst[i] = v < -127 ? -127 : v > 127 ? 127 : v;
      }
      g.setAttribute("normal", new THREE.BufferAttribute(dst, 3, true));
    }
    const ca = g.attributes.color;
    if (ca && !ca.isInterleavedBufferAttribute && !ca._cbzUploaded && ca.itemSize === 3 && ca.array instanceof Float32Array) {
      const src = ca.array, dst = roomy(Uint8Array, src.length);
      for (let i = 0; i < src.length; i++) {
        const v = Math.round(src[i] * 255);
        dst[i] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      g.setAttribute("color", new THREE.BufferAttribute(dst, 3, true));
    }
    if (canHalf) {
      const toHF = THREE.DataUtils.toHalfFloat;
      for (const uk of ["uv", "uv2"]) {
        const ua = g.attributes[uk];
        if (!ua || ua.isInterleavedBufferAttribute || ua._cbzUploaded || !(ua.array instanceof Float32Array)) continue;
        const arr = ua.array;
        let maxAbs = 0;
        for (let i = 0; i < arr.length; i++) { const av = arr[i] < 0 ? -arr[i] : arr[i]; if (av > maxAbs) maxAbs = av; }
        if (maxAbs <= 8.0) {
          const ha = new THREE.Float16BufferAttribute(arr.length, ua.itemSize);
          const haArr = ha.array;
          for (let i = 0; i < arr.length; i++) haArr[i] = toHF(arr[i]);
          g.setAttribute(uk, ha);
        }
      }
    }
    if (canQuantPos && mesh) {
      const pa = g.attributes.position;
      if (pa && !pa.isInterleavedBufferAttribute && !pa._cbzUploaded && pa.itemSize === 3 && pa.array instanceof Float32Array) {
        const isIdentity = mesh.children.length === 0 &&
          mesh.position.x === 0 && mesh.position.y === 0 && mesh.position.z === 0 &&
          mesh.quaternion.x === 0 && mesh.quaternion.y === 0 && mesh.quaternion.z === 0 && mesh.quaternion.w === 1 &&
          mesh.scale.x === 1 && mesh.scale.y === 1 && mesh.scale.z === 1 &&
          (!mesh.userData || Object.keys(mesh.userData).length === 0);
        if (isIdentity) {
          const q = quantizePosition(pa.array, pa.count, 64);
          if (q) {
            g.setAttribute("position", q.attr);
            mesh.position.set(q.cx, q.cy, q.cz);
            mesh.scale.set(q.s, q.s, q.s);
            mesh.updateMatrix();
            mesh.updateWorldMatrix(true, false);
            g.boundingBox = null;
            g.boundingSphere = null;
          }
        } else if (canHalf) {
          const arr = pa.array;
          let maxAbs = 0;
          for (let i = 0; i < arr.length; i++) { const av = arr[i] < 0 ? -arr[i] : arr[i]; if (av > maxAbs) maxAbs = av; }
          if (maxAbs <= 4.0) {
            const ha = new THREE.Float16BufferAttribute(arr.length, 3);
            const haArr = ha.array, toHF = THREE.DataUtils.toHalfFloat;
            for (let i = 0; i < arr.length; i++) haArr[i] = toHF(arr[i]);
            g.setAttribute("position", ha);
          }
        }
      }
    }
  }
  function freePrisonNonMergedArrays(R) {
    if (!R || (CBZ.CONFIG && CBZ.CONFIG.FREE_STATIC_ARRAYS === false)) return 0;
    const losSet = new Set(CBZ.losBlockers || []);
    const skipGeos = new Set();
    const dynGeos = new Set();
    const dynOnlyGeos = new Set();
    const visGeos = new Set();
    const geoRefCount = new Map();
    for (const m of losSet) if (m && m.geometry) skipGeos.add(m.geometry);
    function scanGeos(o, dyn, mover) {
      const isDyn = dyn || !!(o.userData && o.userData.dynamic) || o.isInstancedMesh || o.isSkinnedMesh;
      const isMov = mover || !!(o.userData && o.userData.mover);
      if (o.isMesh && o.geometry) {
        geoRefCount.set(o.geometry, (geoRefCount.get(o.geometry) || 0) + 1);
        if (isDyn) { skipGeos.add(o.geometry); dynGeos.add(o.geometry); dynOnlyGeos.add(o.geometry); }
        else if (isMov) { skipGeos.add(o.geometry); dynGeos.add(o.geometry); }
        if (o.visible !== false) visGeos.add(o.geometry);
      }
      const kids = o.children;
      if (kids) for (let i = 0; i < kids.length; i++) scanGeos(kids[i], isDyn, isMov);
    }
    scanGeos(R, false, false);
    const gpuOnly = !!(CBZ.batchGpuSliceable && CBZ.batchGpuSliceable());
    let freed = 0;
    function walkFree(o, inMover) {
      if (o.userData && o.userData.dynamic) return;
      const mv = inMover || !!(o.userData && o.userData.mover);
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) {
        const g = o.geometry;
        if (o.visible === false) {
          // Permanently hidden batched prison walls & invisible LOS blockers are
          // kept ONLY for THREE.Raycaster (which computes face.normal from position);
          // strip normal/uv/color when the geometry is not shared with any visible mesh.
          if ((o._cbzBatchHidden || losSet.has(o)) && g && g.isBufferGeometry &&
              !g._shared && !(g.userData && g.userData._shared) && !visGeos.has(g) && !dynGeos.has(g)) {
            if (g.attributes.normal) { g.deleteAttribute("normal"); freed++; }
            if (g.attributes.uv) { g.deleteAttribute("uv"); freed++; }
            if (g.attributes.uv2) { g.deleteAttribute("uv2"); freed++; }
            if (g.attributes.color) { g.deleteAttribute("color"); freed++; }
          }
        } else if (g && g.isBufferGeometry && !g._shared && !(g.morphAttributes && Object.keys(g.morphAttributes).length)) {
          const isMerged = o.name === "batch-inert" || o.name === "batch-wall" || o.name === "batch-tex";
          if (!mv && !losSet.has(o) && !g._cbzFreed && !skipGeos.has(g)) {
            g._cbzFreed = true;
            if (!isMerged) {
              packPrisonGeoAttrs(g, o, (geoRefCount.get(g) || 0) === 1);
            }
            if (gpuOnly) {
              if (!g.boundingSphere) g.computeBoundingSphere();
              if (!g.boundingBox) g.computeBoundingBox();
              g.computeBoundingSphere = _noop;
              g.computeBoundingBox = _noop;
              o.raycast = _noop;
              const ix = g.index;
              if (ix && ix.array) {
                if (ix._cbzUploaded && (!CBZ.onCard || CBZ.onCard(ix))) dropUploaded.call(ix);
                else ix.onUpload(dropUploaded);
              }
            }
            for (const k in g.attributes) {
              if (!gpuOnly && k === "position") continue;
              const a = g.attributes[k];
              if (!a || a.isInterleavedBufferAttribute || !a.array) continue;
              if (a._cbzUploaded && (!CBZ.onCard || CBZ.onCard(a))) dropUploaded.call(a);
              else a.onUpload(dropUploaded);
              freed++;
            }
          } else if (!isMerged && !dynOnlyGeos.has(g) && !g._cbzPackedAttrs) {
            // Visible static LOS blockers & mover doors/lockers keep position/index
            // and raycast intact, while safely packing Float32 normal/color/uv.
            g._cbzPackedAttrs = true;
            packPrisonGeoAttrs(g, null, false);
          }
        }
      }
      const kids = o.children;
      if (kids) for (let i = 0; i < kids.length; i++) walkFree(kids[i], mv);
    }
    walkFree(R, false);
    return freed;
  }

  // Run after every load-time world/entity module has populated the scene.
  // The window 'load' event fires once all scripts have executed, so the
  // scene is fully built. Guard so it can only ever collapse once.
  let done = false;
  // The jail is a real mode root, so it is recursed exactly like the lazily-
  // built city: dynamic inmate/guard subtrees carry userData.dynamic and are
  // skipped; static prison decoration is merged, then matrix-frozen. It is
  // batched when it is first SHOWN, not at page load: a Gang City, island or
  // shark start never draws the prison, so paying its batch on the way to
  // the title was pure load time. systems/state.js (setMode) and
  // modes/gungame.js (the JAIL map) call this when they unhide it; the load
  // pass below still does it at once when the page opens on the prison.
  CBZ.ensurePrisonBatched = CBZ.steps(function* () {
    const R = CBZ.prisonRoot;
    if (!R || R.userData._batched) return;
    yield* CBZ.stepped(CBZ.batchStaticUnder, null, [R]);
    yield* CBZ.stepped(CBZ.batchTexturedUnder, null, [R]);            // the kit's textured pieces (world/prisonkit.js stat)
    yield;
    if (CBZ.freezeStaticUnder) yield* CBZ.stepped(CBZ.freezeStaticUnder, null, [R]);
    yield;
    // Release duplicate CPU Float32Arrays after GPU upload for both merged shells
    // and non-merged static prison meshes (preserving dynamic/mover & losBlockers).
    if (CBZ.freeStaticArrays) {
      try {
        CBZ.freeStaticArrays(R, { merged: true });
        CBZ.freeStaticArrays(R, { merged: false });
      } catch (e) { console.error("[free arrays prison]", e); }
    }
    yield;
    try { freePrisonNonMergedArrays(R); } catch (e) { console.error("[free prison non-merged]", e); }
    yield;
    if (CBZ.prisonLook && CBZ.prisonLook.sweep) { try { CBZ.prisonLook.sweep(); } catch (e) {} }
  });
  function runOnce() {
    if (done) return;
    done = true;
    if (CBZ.prisonRoot && CBZ.prisonRoot.visible !== false) CBZ.ensurePrisonBatched();
    // Keep the conservative top-level pass for shared/global scene objects.
    run();
  }
  if (document.readyState === "complete") runOnce();
  else addEventListener("load", runOnce, { once: true });
  CBZ.runStaticBatch = runOnce;
})();
