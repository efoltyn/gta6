/* ============================================================
   world/far_stand.js: WHAT STANDS FAR OFF UNTIL THE REAL THING IS BUILT.

   A place that is built when the player comes near it (core/citystream.js)
   is not there before. Its houses have far copies (city/metro.js BUILT);
   its trees had none, nor had the snow country's mountains, which are seen
   from five kilometres and stood up in one frame at one. This file keeps the
   stand-in: a cheap copy that is there from the start and gives way softly.

     const S = CBZ.farStand.open(key)     one per place; the same key again
                                          (a new world) lets the old one go
     S.wear(mat, "near" | "far")          the material that gives way
                                          (core/sight.js sightFade)
     S.add(mesh)                          a stand-in, in the city's root
     S.real(obj)                          the real thing: while it hangs in
                                          the scene the stand-in gives way,
                                          when it is parked it is back (or a
                                          function that says if it stands)
     CBZ.farStand.later(gen)              work for a generator, a few
                                          milliseconds a frame, once in play
     CBZ.farStand.trees(key, root, list)  far trees: [{ x, y, z, h (metres),
                                          r (crown), top, conifer, hex, ry }]
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const GIVE_S = 1.5, STEP_MS = 3, FAR_AWAY = 1e9;
  let played = 0;
  const LEAVE_MS = 700;
  const whens = []; let whenT = 0;
  const stands = new Map(), early = new Map(), queue = [];

  function open(key) {
    const old = stands.get(key);
    if (old) for (const m of old.far) { if (m.parent) m.parent.remove(m); if (m.geometry && !m.geometry._shared) m.geometry.dispose(); m.material.dispose(); }
    const S = {
      key: key, far: [], obj: null, k: 0, shown: 0, near: { value: 0 }, gone: { value: 1 },
      wear: function (mat, which) {
        return CBZ.sightFade ? CBZ.sightFade(mat, which, { anchor: "object", swap: { value: FAR_AWAY }, ready: which === "near" ? S.near : S.gone }) : mat;
      },
      // (dynamic: what of it is seen is said here, not by the culler of near things, core/farcull.js; and it is no part to merge)
      add: function (m) { m.userData.farLod = "stand"; m.userData.dynamic = true; m.raycast = function () {}; m.castShadow = false; m.visible = false; S.far.push(m); return m; },
      real: function (o) { S.obj = o; if (!S.far.length) { S.k = 1; S.near.value = 1; } },
    };
    if (early.has(key)) S.obj = early.get(key);
    stands.set(key, S);
    return S;
  }
  // (hidden for its distance, core/farcull.js, is as good as gone)
  function hangs(o) { let p = o, n = 0; while (p && n++ < 12) { if (p._cbzFarcullHid) return false; if (p === CBZ.scene) return true; p = p.parent; } return false; }
  function step(v, to, dt) { return to > v ? Math.min(to, v + dt / GIVE_S) : Math.max(to, v - dt / GIVE_S); }
  function tick(dt) {
    const quick = CBZ.cardUp || !CBZ.game || CBZ.game.state !== "playing";
    dt = quick ? 1e3 : Math.min(0.1, +dt || 0.016);
    const SG = CBZ.sight ? CBZ.sight() : null;
    stands.forEach(function (S) {
      const here = typeof S.obj === "function" ? !!S.obj() : !!(S.obj && hangs(S.obj));
      // parked, the real thing is gone at once, and so its copy is there at once
      const goes = S.leave && performance.now() - S.leave < LEAVE_MS;
      S.k = here ? goes ? step(S.k, 0, dt) : (S.shown > 0 ? step(S.k, 1, dt) : 1) : 0;        // (nothing stood in for it yet: it is simply there)
      S.shown = S.far.length ? step(S.shown, 1, dt) : here ? 1 : 0;
      S.near.value = S.shown < 1 && here && S.far.length ? Math.max(S.k, 1 - S.shown) : S.k;
      S.gone.value = 1 - (1 - S.k) * S.shown;
      for (const m of S.far) {
        let on = S.gone.value < 1;
        if (on && SG && S.reach && m.boundingSphere) {
          const c = m.boundingSphere, r = (SG.horizonReach || SG.reach) + c.radius;
          on = Math.hypot(c.center.x - SG.x, c.center.z - SG.z) < r;
        }
        if (m.visible !== on) m.visible = on;
      }
    });
    /* (behind the card as much as it can take: the mountains were begun in the first picture of play, three
       milliseconds of each of the first thirty. In play a little a frame, and in the first seconds, when everybody
       has something to do, only where the step has time for it) */
    const card = !!CBZ.cardUp && !!CBZ.game && CBZ.game.state === "playing";
    if (!card && !quick) played += dt;
    const share = card ? 24 : quick ? 0 : played < 4 ? (CBZ.frameWorkMs < 14 ? 1 : 0) : STEP_MS;
    if (whens.length && SG && !CBZ.cardUp && CBZ.game && CBZ.game.state === "playing" && performance.now() > whenT) {
      whenT = performance.now() + 1000;
      for (let i = whens.length - 1; i >= 0; i--) {
        const r = whens[i].r, d = Math.hypot(Math.max(r.minX - SG.x, 0, SG.x - r.maxX), Math.max(r.minZ - SG.z, 0, SG.z - r.maxZ));
        if (d < (SG.horizonReach || SG.reach) + 400) queue.push(whens.splice(i, 1)[0].gen);
      }
    }
    if (queue.length && share > 0) {
      const t0 = performance.now();
      // Several small jobs can finish in one loading slice. A room waits
      // for this queue, so don't spend a whole GPU frame per completed job.
      const batch = card && CBZ.net && CBZ.net.active;
      try {
        do {
          if (queue[0].next().done) {
            queue.shift();
            if (!batch || !queue.length) break;
          }
        } while (performance.now() - t0 < share);
      }
      catch (e) { queue.shift(); console.error("[far stand]", e); }
    }
  }

  /* THE FAR TREE. One bole of four sides, and the crown every street tree
     has with every other leaf card (world/vegetation.js midOf, thin): some
     seventy triangles, the same green, the same outline. One pair of draws a
     place. */
  let kit = null;
  function treeKit() {
    if (kit) return kit;
    const VK = CBZ.vegetationKit;
    if (!VK || !VK.midOf || !CBZ.treeCrownGeo) return null;
    const crown = function (o) {
      const g = CBZ.treeCrownGeo(o), m = VK.midOf(g), t = m && VK.thin ? VK.thin(m) : null, q = (t || m || g).clone();
      q.computeBoundingBox(); const b = q.boundingBox, r = Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z);
      q.translate(0, -b.min.y, 0); q.scale(1 / r, 1 / (b.max.y - b.min.y), 1 / r);      // (a crown one metre high, one metre from its middle)
      q._shared = true; return { geo: q, thin: !!t };
    };
    const bole = new THREE.CylinderGeometry(0.62, 1, 1, 4, 1, true); bole.translate(0, 0.5, 0); bole._shared = true;
    kit = { bole: bole, broad: crown({ tiers: 2, r: 1.25, h: 2.7, seg: 7, taper: 0.66, site: "street", leaf: true, cards: 12 }),
      fir: crown({ tiers: 3, r: 1.05, h: 3.9, seg: 7, site: "street", leaf: true, cards: 12 }) };
    return kit;
  }
  function dressed(base) {                       // a clone keeps no hook of its own
    const m = base.clone();
    m.onBeforeCompile = base.onBeforeCompile;
    if (Object.prototype.hasOwnProperty.call(base, "customProgramCacheKey")) m.customProgramCacheKey = base.customProgramCacheKey;
    return m;
  }
  function trees(key, root, list) {
    const K = list && list.length && root ? treeKit() : null;
    if (!K) return null;
    const VK = CBZ.vegetationKit, S = open(key), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    const P = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Color();
    S.reach = true;
    const lay = function (geo, mat, items, put, name) {
      if (!items.length) return;
      const im = new THREE.InstancedMesh(geo, S.wear(mat, "far"), items.length);
      items.forEach(function (t, i) { Q.setFromAxisAngle(Y, t.ry || 0); put(t, i, im); im.setMatrixAt(i, M.compose(P, Q, Z)); });
      im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.receiveShadow = false; im.name = "far-trees-" + name;
      root.add(S.add(im));
    };
    const bark = new THREE.MeshLambertMaterial({ color: 0x4a3626 });
    lay(K.bole, bark, list, function (t) { const r = t.bole || 0.16; P.set(t.x, t.y || 0, t.z); Z.set(r, t.h, r); }, "boles");
    for (const kind of ["broad", "fir"]) {
      const leaf = K[kind].thin ? VK.thinMaterial() : VK.material("foliage");
      lay(K[kind].geo, dressed(leaf), list.filter(function (t) { return !!t.conifer === (kind === "fir"); }), function (t, i, im) {
        P.set(t.x, (t.y || 0) + t.h, t.z); Z.set(t.r, t.top - t.h, t.r); im.setColorAt(i, t.rgb ? C.setRGB(t.rgb[0], t.rgb[1], t.rgb[2]) : C.setHex(t.hex));
      }, kind);
    }
    return S;
  }

  CBZ.farStand = {
    open: open, trees: trees,
    get: function (key) { return stands.get(key) || null; },
    // (a town in sight of the start is built before its far trees are laid: who comes first is remembered)
    real: function (key, o) { early.set(key, o); const S = stands.get(key); if (S) S.real(o); },
    // (a phone builds its places as it comes to them; elsewhere they stand from the start)
    wanted: function () { return !!(CBZ.slice && CBZ.slice.stream && CBZ.sliceAt); },
    /* A PLACE GOES THE WAY IT CAME: before the streamer puts it away its stand-ins are back (core/citystream.js takeOut asks,
       ten times a second; not asked again, it stays). -> the stands whose real thing hangs under these objects */
    under: function (objs) {
      const tops = new Set(), out = []; for (const it of objs || []) if (it && it.o) tops.add(it.o);
      stands.forEach(function (S) { let p = S.far.length && S.obj && typeof S.obj !== "function" ? S.obj : null, n = 0; while (p && n++ < 12) { if (tops.has(p)) { out.push(S); return; } p = p.parent; } });
      return out;
    },
    leave: function (list) {
      let still = false; const now = performance.now();
      for (const S of list) if (S.k > 0 && S.shown > 0) { S.leave = now; still = true; }
      return still;
    },
    later: function (gen) { queue.push(gen); },
    // the same, once the eye is so near to a rectangle that what stands in it will soon be seen
    when: function (rect, gen) { whens.push({ r: rect, gen: gen }); },
    tick: tick, stands: stands, queue: queue, whens: whens,
  };
  if (CBZ.onAlways) CBZ.onAlways(97.35, tick);
})();
