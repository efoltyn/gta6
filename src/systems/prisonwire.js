/* ============================================================
   systems/prisonwire.js: CUTTING THE FENCE.

   Every chain-link fence in the prison is a real mesh of fifty millimeter
   diamonds (world/prisonkit.js), and until now every one of them was a wall.
   A man with a pair of cutters goes through one a strand at a time. He
   kneels at it, holds the mesh still with one hand and snips fifteen wires
   straight up and thirteen across. A hacksaw blade does it too, in four
   times as long, and it can be heard across the yard.

   THE CUT is where the wires were. The slit opens behind the jaws, the cut
   ends stand out bright, and when the last strand goes the corner springs
   loose and shivers. It is a flap from then on: it swings on the side that
   was left, it is pushed out of the way by the man crawling under it and it
   falls back behind him. He can pull it into line again and twist the ends
   together by hand. Left hanging, anybody walking past sees it.

   THE FENCE IS LOOKED AT. An officer finds a cut by seeing it, from as far
   off as it shows. And now and then a man on the perimeter road leaves his
   line and walks the fence with a hand trailing on the mesh, which is how a
   cut that was closed badly gets found. He calls it in, the whole prison is
   counted, and he wires a new piece over it.

   Past the inner fence is the patrol road, the towers and the wall
   (entities/towerwatch.js: a rope tied to a tower's rail goes over it).

   CBZ.prisonWire.cuts, .audit()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const hash = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  const has = (n) => !!(CBZ.econ && CBZ.econ.hasItem && CBZ.econ.hasItem(n));
  const P = () => CBZ.player;
  const Wk = () => CBZ.prisonWork || null;
  const live = () => !!(g && g.mode === "escape" && g.state === "playing");
  const sfx = (n, x, z, o) => { if (CBZ.worldSfx) { try { CBZ.worldSfx(n, x, z, o); } catch (e) {} } };
  const say = (gd, line, secs) => { if (gd && CBZ.prisonSay) { try { CBZ.prisonSay(gd, line, { force: true, secs: secs || 2 }); } catch (e) {} } };
  const fit = (gd) => !!(gd && gd.group && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied);
  const sees = (gd, x, y, z) => { try { return !!(CBZ.guardSeesPoint && CBZ.guardSeesPoint(gd, x, y, z, 1)); } catch (e) { return false; } };

  /* THE MESH. prisonkit draws it on a 2 m tile of 50 mm diamonds in metres
     along the run, so every wire's place is known: a vertical line at a
     multiple of 25 mm meets one crossing every 50 mm. */
  const Q = 1 / 40, NV = 15, NH = 13, N = NV + NH, WIDE = 0.65, MAX = 6;
  const cuts = [];
  const WR = CBZ.prisonWire = { cuts: cuts };

  /* ==========================================================
     1. A HOLE IN A MESH THAT IS ONE BIG BATCH. The chain-link is merged by
        core/batch.js and shares one material, so nothing about one bay can
        be moved or hidden. The material throws the wires away where a cut
        is: a slit as wide as it has opened, then the whole flap.
          uA  x, z of the cut's foot, and the way along the fence to the hinge
          uB  width, top, how far up it is cut, how far across (< 0: none)
     ========================================================== */
  const uA = [], uB = [];
  for (let i = 0; i < MAX; i++) { uA.push(new THREE.Vector4(0, 0, 1, 0)); uB.push(new THREE.Vector4(WIDE, 0, -1, -1)); }
  const U = { cbzCutA: { value: uA }, cbzCutB: { value: uB }, cbzCuts: { value: 0 } };
  let flapMat = null;
  function patchMesh() {
    const K = CBZ.prisonKit;
    if (!K || !K.skin) return;
    const m = K.skin("chainlink", 0xb9c0c7);
    if (m.userData.cbzWire) { flapMat = m.userData.cbzWire; return; }
    flapMat = m.clone(); flapMat.name = "prison-wire-flap"; flapMat.userData = { prisonKit: "chainlink" };
    if (m.isMeshStandardMaterial && CBZ.gfxRegisterPbr) { try { CBZ.gfxRegisterPbr(flapMat); } catch (e) {} }
    Object.defineProperty(m.userData, "cbzWire", { value: flapMat, enumerable: false, configurable: true });
    const prev = m.onBeforeCompile, own = Object.prototype.hasOwnProperty.call(m, "customProgramCacheKey") ? m.customProgramCacheKey : null;
    m.customProgramCacheKey = function () { return (own ? own.call(this) : "") + "|cbzwire"; };
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.vertexShader.indexOf("#include <project_vertex>") < 0 || sh.fragmentShader.indexOf("#include <clipping_planes_fragment>") < 0) return;
      sh.uniforms.cbzCutA = U.cbzCutA; sh.uniforms.cbzCutB = U.cbzCutB; sh.uniforms.cbzCuts = U.cbzCuts;
      sh.vertexShader = "varying vec3 vCbzWire;\n" + sh.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n#ifdef USE_INSTANCING\n  vCbzWire = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;\n#else\n  vCbzWire = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n#endif");
      sh.fragmentShader = "varying vec3 vCbzWire;\nuniform vec4 cbzCutA[ " + MAX + " ];\nuniform vec4 cbzCutB[ " + MAX + " ];\nuniform int cbzCuts;\n" +
        sh.fragmentShader.replace("#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\n" +
          "if ( cbzCuts > 0 && vCbzWire.y < 1.0 ) {\n  for ( int i = 0; i < " + MAX + "; i ++ ) {\n" +
          "    vec4 A = cbzCutA[ i ], B = cbzCutB[ i ];\n    if ( B.z < 0.0 ) continue;\n" +
          "    vec2 d = vCbzWire.xz - A.xy;\n    if ( abs( d.x * A.w - d.y * A.z ) > 0.05 ) continue;\n" +
          "    float s = dot( d, A.zw ), y = vCbzWire.y;\n" +
          "    if ( B.w >= B.x ) { if ( s > 0.0 && s < B.x && y < B.y ) discard; continue; }\n" +
          "    float gap = 0.004 + 0.010 * clamp( ( B.z - y ) / 0.5, 0.0, 1.0 ) + 0.010 * max( B.w, 0.0 );\n" +
          "    if ( abs( s ) < gap && y < B.z ) discard;\n" +
          "    if ( B.w > 0.0 && s > 0.0 && s < B.w && abs( y - B.y ) < 0.004 + 0.012 * ( 1.0 - s / B.x ) ) discard;\n" +
          "  }\n}\n");
    };
    m.needsUpdate = true;
  }

  /* ==========================================================
     2. ONE CUT. `al` is metres along the fence from the cut to the hinge,
        y is up, off is out along the run's normal.
     ========================================================== */
  function runs() { return (CBZ.prisonKit && CBZ.prisonKit.fenceRuns) || []; }
  // the fence the man is standing at, and where along it
  const NR = { r: null, s: 0, d: 0 };
  function nearRun(x, z, reach) {
    NR.r = null; let bd = reach;
    for (const r of runs()) {
      if (!r.solid || !(r.h >= 3.3)) continue;
      const dx = x - r.x0, dz = z - r.z0, d = -dx * r.uz + dz * r.ux;
      if (d > bd || d < -bd) continue;
      const s = dx * r.ux + dz * r.uz;
      if (s < 0.3 || s > r.len - 0.3) continue;
      bd = Math.abs(d); NR.r = r; NR.s = s; NR.d = d;
    }
    return NR.r;
  }
  // the bay (post to post) at s, and room in it for a flap
  function bayAt(r, s) {
    for (const q of r.segs) {
      if (s < q[0] || s > q[1]) continue;
      const L = q[1] - q[0], n = Math.max(1, Math.round(L / 3)), b = L / n, i = Math.min(n - 1, Math.floor((s - q[0]) / b));
      if (b < WIDE + 0.34) return null;
      return [q[0] + i * b, q[0] + (i + 1) * b];
    }
    return null;
  }
  function plan(r, s, d) {
    const bay = bayAt(r, s);
    if (!bay) return null;
    const lo = clamp(s - WIDE / 2, bay[0] + 0.14, bay[1] - 0.14 - WIDE), sg = d < 0 ? -1 : 1;
    for (const c of cuts) if (c.r === r && Math.abs(c.mid - (lo + WIDE / 2)) < WIDE + 0.5) return null;
    // the upright cut goes under his right hand: facing the fence, his right is (-fz, fx)
    const fx = r.uz * sg, fz = -r.ux * sg, right = -fz * r.ux + fx * r.uz, dir = right > 0 ? -1 : 1;
    const m = Math.round((dir > 0 ? lo : lo + WIDE) / Q), s0 = m * Q, k0 = m & 1 ? 3 : 4;
    return { r: r, s0: s0, dir: dir, k0: k0, mid: s0 + dir * WIDE / 2 };
  }
  function make(pl) {
    const r = pl.r;
    if (cuts.length >= MAX) {
      // a fence somebody only nicked is forgotten before a hole is
      let w = -1; for (let i = 0; i < cuts.length; i++) if (cuts[i].n < 4 && (w < 0 || cuts[i].n < cuts[w].n)) w = i;
      if (w < 0) return null;
      drop(cuts[w]); cuts.splice(w, 1);
    }
    const C = {
      r: r, s0: pl.s0, dir: pl.dir, k0: pl.k0, mid: pl.mid, ux: r.ux * pl.dir, uz: r.uz * pl.dir, nx: -r.uz, nz: r.ux,
      x: r.x0 + r.ux * pl.s0, z: r.z0 + r.uz * pl.s0, top: (pl.k0 + 2 * (NV - 1) + 1) * Q,
      n: 0, k: 0, open: false, th: 0, v: 0, rest: 0, side: 1, hold: false, tie: 0, mesh: null, patch: null, drawn: 9,
      found: false, foundT: 0, mended: false, felt: null, salt: Math.round(pl.s0 * 40) + Math.round(r.x0 * 7 + r.z0 * 13),
    };
    C.mx = C.x + C.ux * WIDE / 2; C.mz = C.z + C.uz * WIDE / 2;
    cuts.push(C);
    return C;
  }
  function drop(C) {
    for (const k of ["mesh", "patch"]) if (C[k]) { if (C[k].parent) C[k].parent.remove(C[k]); C[k].traverse((o) => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); }); C[k] = null; }
    C.gone = true;
  }
  const at = (C, al, y, off, out) => out.set(C.x + C.ux * al + C.nx * off, y, C.z + C.uz * al + C.nz * off);
  // strand i: how far along and how high
  function strand(C, i, out) {
    if (i < NV) { out.al = 0; out.y = (C.k0 + 2 * i) * Q; } else { out.al = Q + 2 * Q * (i - NV); out.y = C.top; }
    return out;
  }
  /* The flap bends like a sheet held down one side: it curves through its
     first third and runs straight from there, the loose lower corner a
     little further than the upper one. */
  function flapAt(C, al, y, out) {
    const p = WIDE - al, pc = WIDE * 0.42, th = C.th * (1.12 - 0.24 * clamp(y / C.top, 0, 1));
    let a, o;
    if (Math.abs(th) < 1e-3) { a = p; o = 0; }
    else if (p < pc) { const q = th * p / pc; a = Math.sin(q) * pc / th; o = (1 - Math.cos(q)) * pc / th; }
    else { a = Math.sin(th) * pc / th + (p - pc) * Math.cos(th); o = (1 - Math.cos(th)) * pc / th + (p - pc) * Math.sin(th); }
    return at(C, WIDE - a, y, o, out);
  }
  const FX = 11, FY = 9, _p = V3(), _q = new THREE.Quaternion(), _s = V3(), _d = V3(), _m = new THREE.Matrix4(), _up = V3(0, 1, 0), _st = { al: 0, y: 0 };
  function buildFlap(C) {
    const geo = new THREE.BufferGeometry(), idx = [], uv = new Float32Array(FX * FY * 2);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FX * FY * 3), 3));
    for (let r = 0, n = 0; r < FY; r++) for (let c = 0; c < FX; c++, n++) {
      uv[n * 2] = (C.s0 + C.dir * WIDE * c / (FX - 1)) / 2; uv[n * 2 + 1] = (0.05 + (C.top - 0.05) * r / (FY - 1)) / 2;
      if (r < FY - 1 && c < FX - 1) idx.push(n, n + 1, n + FX, n + 1, n + FX + 1, n + FX);
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const m = C.mesh = new THREE.Mesh(geo, flapMat || CBZ.prisonKit.skin("chainlink", 0xb9c0c7));
    m.userData.dynamic = true; m.receiveShadow = true; m.castShadow = false;
    (CBZ.prisonRoot || CBZ.scene).add(m);
  }
  function drawFlap(C) {
    if (!C.mesh) return;
    const pos = C.mesh.geometry.attributes.position;
    for (let r = 0, n = 0; r < FY; r++) for (let c = 0; c < FX; c++, n++) { flapAt(C, WIDE * c / (FX - 1), 0.05 + (C.top - 0.05) * r / (FY - 1), _p); pos.setXYZ(n, _p.x, _p.y, _p.z); }
    pos.needsUpdate = true; C.mesh.geometry.computeVertexNormals(); C.mesh.geometry.computeBoundingSphere();
    C.drawn = C.th;
  }

  /* THE CUT ENDS: two bright stubs a strand, one on each side of the cut */
  let ends = null;
  function drawEnds() {
    if (!cuts.length && !ends) return;
    if (!ends || !ends.parent) {
      const c = new THREE.CylinderGeometry(0.0024, 0.0024, 0.026, 5);
      ends = new THREE.InstancedMesh(c, CBZ.cmat(0xe6ecef), MAX * N * 2);
      ends.userData.dynamic = true; ends.frustumCulled = false; ends.castShadow = false;
      (CBZ.prisonRoot || CBZ.scene).add(ends);
    }
    let n = 0;
    for (const C of cuts) {
      for (let i = 0; i < C.n; i++) {
        strand(C, i, _st);
        for (let sd = 0; sd < 2; sd++) {
          const h = hash(i, sd + C.salt, 911) - 0.5, j = hash(i + 40, sd + C.salt, 912) - 0.5, flip = i & 1 ? 1 : -1;
          // sd 0 stays with the fence, sd 1 goes with the flap
          if (i < NV) _d.set((sd ? 1 : -1) * 0.8, flip * 0.6 + h * 0.5, 0); else _d.set(flip * 0.6 + h * 0.5, sd ? -0.8 : 0.8, 0);
          const al = _st.al + _d.x * 0.012, y = _st.y + _d.y * 0.012;
          if (sd && C.open) flapAt(C, clamp(al, 0, WIDE), y, _p); else at(C, al, y, 0, _p);
          const px = _d.x, py = _d.y, out = 0.55 * j + 0.35 * h;
          _d.set(C.ux * px + C.nx * out, py, C.uz * px + C.nz * out).normalize();
          _p.x += C.nx * out * 0.012; _p.z += C.nz * out * 0.012;
          _q.setFromUnitVectors(_up, _d); _s.set(1, 1, 1);
          ends.setMatrixAt(n++, _m.compose(_p, _q, _s));
        }
      }
    }
    ends.count = n; ends.visible = n > 0; ends.instanceMatrix.needsUpdate = true;
  }
  function show(C) {
    for (let i = 0; i < MAX; i++) {
      const c = cuts[i], A = uA[i], B = uB[i];
      if (!c || !(c.n > 0)) { B.z = B.w = -1; continue; }
      A.set(c.x, c.z, c.ux, c.uz);
      const v = Math.min(c.n, NV), h = Math.max(0, c.n - NV);
      B.set(WIDE, c.top, (c.k0 + 2 * (v - 1) + 1) * Q, c.open ? WIDE + 1 : h * 2 * Q);
    }
    U.cbzCuts.value = cuts.length;
    if (C && C.open && !C.mesh) buildFlap(C);
    if (C && C.mesh) drawFlap(C);
    drawEnds();
  }
  // the last strand: the corner jumps off the tension it was under
  function letGo(C, sg) {
    C.open = true; C.side = -sg; C.th = 0.02 * -sg; C.v = -sg * 2.6; C.tie = 0;
    show(C);
    sfx("shell", C.x, C.z, { y: 0.4, ref: 3.4, volume: 0.30, gap: 0.2, pitch: 1.35 });
    if (Wk()) Wk().noise(C.x, C.z, 8, "metal");
  }
  function springs(dt) {
    let moved = false;
    for (const C of cuts) {
      if (!C.open) continue;
      if (!C.hold) {
        const rest = C.mended ? 0 : C.side * (0.17 * (1 - C.tie) + 0.012);
        if (Math.abs(C.th - rest) > 0.002 || Math.abs(C.v) > 0.01) { C.v += (-46 * (C.th - rest) - 4.6 * C.v) * dt; C.th = clamp(C.th + C.v * dt, -1.5, 1.5); }
        else { C.th = rest; C.v = 0; }
      }
      if (Math.abs(C.th - C.drawn) > 0.0015) { drawFlap(C); moved = true; }
    }
    if (moved) drawEnds();
  }

  /* ==========================================================
     3. HIS HANDS ON IT (systems/prisonwork.js drives the body)
     ========================================================== */
  function sideOf(C, x, z) { return (x - C.x) * C.nx + (z - C.z) * C.nz < 0 ? -1 : 1; }
  const faceOf = (C, sg) => Math.atan2(-C.nx * sg, -C.nz * sg);
  function toolNow() { return has("Wire Cutters") ? "Wire Cutters" : has("Hacksaw Blade") ? "Hacksaw Blade" : null; }

  function cutJob(C, sg, tool) {
    const saw = tool !== "Wire Cutters", fx = -C.nx * sg, fz = -C.nz * sg;
    let k = 0, beat = 0, stroke = -1, snapped = false, i = C.n, loud = 0, done = 0;
    const from = { al: 0, y: 0.4 }, to = { al: 0, y: 0 };
    strand(C, Math.max(0, C.n - 1), from);
    const h = 0.28;                       // he kneels a little to the hinge side of the upright cut, so both cuts are in reach
    return {
      id: "wire", tool: tool, face: faceOf(C, sg), posture: "kneel", y: P().pos.y || 0, C: C,
      at: { x: C.x + C.ux * h + C.nx * sg * 0.56, z: C.z + C.uz * h + C.nz * sg * 0.56 },
      tick: function (dt, j, H) {
        strand(C, i, to);
        const lh = H.l, tireless = 1 + 0.22 * Math.min(1, done / 22);            // his grip goes as he works
        let al = to.al, y = to.y, press = 0;
        if (saw) {
          beat += dt * 2.1; k += dt / 3.5;
          const st = Math.sin(beat * Math.PI * 2), c = Math.floor(beat * 2), move = ease(k / 0.10);
          al = from.al + (to.al - from.al) * move; y = from.y + (to.y - from.y) * move;
          H.dir.set(fx, -0.10 - 0.75 * (1 - y / 0.8), fz).normalize();
          at(C, al, y, 0, H.tip).addScaledVector(H.dir, 0.062 + 0.050 * st * move); j.roll = i < NV ? 0.75 : 0;
          press = 0.02 * st;
          if (c !== stroke) {
            stroke = c; sfx("shell", H.tip.x, H.tip.z, { y: y, ref: 2.6, volume: c % 2 ? 0.17 : 0.11, gap: 0.08, pitch: c % 2 ? 0.95 : 0.85 });
            if (Wk()) Wk().crumbs(C.x + C.ux * al, y, C.z + C.uz * al, 1, { r: 0.0028, color: 0xd4d9dc, vy: 0.1, floor: P().pos.y || 0 });
          }
          loud += dt; if (loud > 1.6) { loud = 0; Wk().noise(C.x, C.z, 11, "metal"); }
          if (k >= 1) snap(0.16);
        } else {
          k += dt / (1.16 * tireless);
          // over to the next wire, on to it, squeeze, and it goes
          const move = ease(k / 0.32), on = ease((k - 0.28) / 0.16), sq = ease((k - 0.46) / 0.24), back = ease((k - 0.80) / 0.20);
          al = from.al + (to.al - from.al) * move; y = from.y + (to.y - from.y) * move;
          const off = 0.030 * (1 - on) + 0.026 * back, shake = sq * (1 - back) * (snapped ? 0 : 0.0012) * Math.sin(j.t * 92);
          H.dir.set(fx, -0.08 - 0.90 * (1 - y / 0.8), fz).normalize();
          at(C, al, y, 0, H.tip).addScaledVector(H.dir, -(off + shake)); H.tip.y += shake; j.roll = i < NV ? Math.PI / 2 : 0;
          press = 0.035 * sq * (1 - back);
          if (j._mesh && j._mesh.userData.jaw) j._mesh.userData.jaw(snapped ? 1 - back * 0.9 : 0.35 * on + 0.35 * sq);
          if (k >= 0.72 && !snapped) snap(0.3);
          if (k >= 1) next();
        }
        H.tool = true;
        // the other hand has its fingers through the mesh beside the cut, holding it still
        lh.on = true; lh.kind = "handle"; lh.stiff = 12;
        const hy = clamp(y + 0.16, 0.34, 0.92), ha = Math.max(0.30, al + (i < NV ? 0.30 : 0.18));
        at(C, ha, hy, sg * 0.022, lh.p); lh.axis.set(C.ux, 0, C.uz); lh.n.set(C.nx * sg, 0.15, C.nz * sg).normalize();
        H.lean = 0.12 + (0.82 - y) * 0.98 + press; H.twist = clamp((al - h) * 0.5, -0.25, 0.25) * (C.dir * -sg); H.side = 0;
        if (saw && k >= 1) next();
        return C.open;

        function snap(vol) {
          snapped = true; done++;
          C.n = Math.max(C.n, i + 1);
          const sx = C.x + C.ux * to.al, sz = C.z + C.uz * to.al;
          sfx("click", sx, sz, { y: to.y, ref: 2.4, volume: vol, gap: 0.05, pitch: 0.82 + 0.1 * hash(i, 3, 913) });
          sfx("metal_hit", sx, sz, { y: to.y, ref: 2.2, volume: vol * 0.32, gap: 0.05, pitch: 1.9 });
          Wk().crumbs(sx, to.y, sz, 1, { r: 0.004, color: 0xe6ecef, vy: 0.35, floor: P().pos.y || 0 });
          Wk().noise(sx, sz, saw ? 7 : 5.5, "metal");
          if (C.n >= N) { letGo(C, sg); return; }
          show(C);
        }
        function next() { if (C.n >= N) return; from.al = to.al; from.y = to.y; i = C.n; k = 0; snapped = false; }
      },
      onEnd: function () { if (!C.n) { const q = cuts.indexOf(C); if (q >= 0) cuts.splice(q, 1); show(null); } },      // he never got through a wire
    };
  }

  // pulled back into line and the ends twisted together, from the ground up and along the top
  const TIES = [[0, 0.22], [0, 0.40], [0, 0.58], [0.02, 0.76], [0.24, -1], [0.48, -1]];
  function tieJob(C, sg) {
    const h = 0.18, th0 = C.th, fx = -C.nx * sg, fz = -C.nz * sg, T0 = 0.95, T1 = 0.86;
    let last = -1;
    return {
      id: "wire-tie", face: faceOf(C, sg), posture: "kneel", y: P().pos.y || 0, C: C,
      at: { x: C.x + C.ux * h + C.nx * sg * 0.54, z: C.z + C.uz * h + C.nz * sg * 0.54 },
      tick: function (dt, j, H) {
        const t = j.pht, r = H.r, l = H.l;
        C.hold = true; r.on = l.on = true; r.kind = l.kind = "handle";
        if (t < T0) {
          const u = ease((t - 0.2) / (T0 - 0.25));
          C.th = th0 * (1 - u);
          flapAt(C, 0.03, 0.36, r.p); flapAt(C, 0.05, 0.62, l.p);
          for (const q of [r, l]) { q.axis.set(0, 1, 0); q.n.set(C.nx * sg, 0.1, C.nz * sg).normalize(); }
          H.lean = 0.62 - 0.06 * u; H.twist = 0;
          return false;
        }
        const i = Math.floor((t - T0) / T1), u = ((t - T0) / T1) % 1;
        if (i >= TIES.length) { C.tie = 1; return true; }
        const q = TIES[i], y = q[1] < 0 ? C.top : q[1], a = Math.sin(clamp((u - 0.18) / 0.7, 0, 1) * Math.PI * 4) * 1.0;
        C.th = 0; C.tie = Math.max(C.tie, i / TIES.length);
        // finger and thumb, over and back; the other hand pinches the two edges shut under it
        at(C, q[0], y, sg * 0.018, r.p); r.axis.set(fx, 0, fz); r.n.set(C.ux * Math.sin(a), Math.cos(a), C.uz * Math.sin(a)); r.stiff = 16;
        at(C, q[0] + 0.08, y - 0.02, sg * 0.018, l.p); l.axis.set(C.ux, 0, C.uz); l.n.set(C.nx * sg, 0.1, C.nz * sg).normalize(); l.stiff = 14;
        H.lean = 0.14 + (0.80 - y) * 0.95; H.twist = 0.03 * Math.sin(a);
        if (i !== last && u > 0.4) { last = i; sfx("click", r.p.x, r.p.z, { y: y, ref: 1.4, volume: 0.12, gap: 0.2, pitch: 1.3 }); Wk().noise(C.x, C.z, 2.5, "metal"); }
        return false;
      },
      onEnd: function (done) { C.hold = false; C.v = 0; if (done) C.felt = null; },
    };
  }

  // flat on his belly, the flap held up and off him with one hand, and through
  /* The way under, for whoever goes under it: where he lies down and how far
     he crawls, his body up over the bottom wire, and the flap bent back ahead
     of him and dropping behind his boots. */
  const OUT = 0.90, RUN = 2.04;
  const PASS = WR.pass = {
    OUT: OUT, RUN: RUN,
    lift: function (adv) { return 0.075 * ease(adv / 0.4) * (1 - ease((adv - 1.55) / 0.4)); },
    bend: function (th0, sg, t, adv) { return th0 + (-sg * 1.95 - th0) * (0.10 * ease(t / 0.4) + 0.90 * ease(adv / 0.78)) * (1 - 0.90 * ease((adv - 1.52) / 0.42)); },
    out: function (C, sg) { C.hold = false; C.side = -sg; C.v = 0; C.felt = null; },
  };
  function underJob(C, sg) {
    const fx = -C.nx * sg, fz = -C.nz * sg, y0 = P().pos.y || 0, shut = C.tie > 0.2, pre = shut ? 0.7 + 1.1 * C.tie : 0;
    const th0 = C.th, right = -fz * C.ux + fx * C.uz;
    let adv = 0, drag = -1, freed = !shut;
    return {
      id: "wire-under", face: faceOf(C, sg), posture: "prone", y: y0, dx: 0, dz: 0, C: C,
      at: { x: C.mx + C.nx * sg * OUT, z: C.mz + C.nz * sg * OUT },
      tick: function (dt, j, H) {
        // the loose edge is on the side away from the hinge
        const hh = right > 0 ? H.l : H.r, ot = right > 0 ? H.r : H.l;
        let t = j.pht;
        C.hold = true;
        if (t < pre) {
          const a = Math.sin(t * 9) * 0.9, i = Math.min(2, Math.floor(t / pre * 3)), y = [0.34, 0.24, 0.14][i];
          hh.on = true; hh.kind = "handle"; hh.stiff = 14; at(C, 0, y, sg * 0.02, hh.p); hh.axis.set(fx, 0, fz); hh.n.set(C.ux * Math.sin(a), Math.cos(a), C.uz * Math.sin(a));
          C.th = th0;
          return false;
        }
        if (!freed) { freed = true; C.tie = 0; sfx("click", C.x, C.z, { y: 0.3, ref: 1.6, volume: 0.16, gap: 0.2, pitch: 1.1 }); }
        t -= pre;
        if (t > 0.35) {
          j.committed = true;
          j.v = 0.56 * (0.55 + 0.9 * Math.abs(Math.sin(t * 2.6)));
          adv = Math.min(RUN, adv + j.v * dt);
        }
        j.dx = fx * adv; j.dz = fz * adv;
        j.y = y0 + PASS.lift(adv);
        C.th = PASS.bend(th0, sg, t, adv);
        // shoved away by its corner, then held off him with the other forearm until his shoulders are past it
        if (adv < 0.26) { hh.on = true; hh.kind = "handle"; hh.stiff = 26; flapAt(C, 0.03, 0.20, hh.p); hh.axis.set(0, 1, 0); hh.n.set(C.nx * sg, 0.2, C.nz * sg).normalize(); }
        else if (adv < 0.95) { ot.on = true; ot.kind = "palm"; ot.stiff = 14; flapAt(C, 0.26, 0.30, ot.p); ot.n.set(-C.ux, 0.15, -C.uz).normalize(); ot.along.set(fx, 0.35, fz).normalize(); }
        if (t < 0.35) { ot.on = true; ot.kind = "palm"; ot.p.set(C.mx + C.nx * sg * 0.42 + C.ux * 0.16, y0 + 0.012, C.mz + C.nz * sg * 0.42 + C.uz * 0.16); ot.n.set(0, 1, 0); ot.along.set(fx, 0, fz); }
        const c = Math.floor(t / 0.72);
        if (c !== drag) { drag = c; sfx("cloth", C.mx, C.mz, { y: 0.2, ref: 2, volume: 0.24, gap: 0.2 }); if (c % 2) sfx("shell", C.mx, C.mz, { y: 0.4, ref: 2, volume: 0.09, gap: 0.2, pitch: 1.5 }); Wk().noise(C.mx, C.mz, 3.6, "scrape"); }
        return adv >= RUN;
      },
      onEnd: function () {
        PASS.out(C, sg);
        // stopped halfway (shot, dragged): he is on one side of it or the other
        const p = P(), off = (p.pos.x - C.x) * C.nx + (p.pos.z - C.z) * C.nz;
        if (Math.abs(off) < 0.5) { const to = (off < 0 ? -1 : 1) * 0.52 - off; p.pos.x += C.nx * to; p.pos.z += C.nz * to; }
        p.pos.y = y0;
      },
    };
  }

  /* ==========================================================
     4. THE PROMPTS, on the fence in front of him
     ========================================================== */
  let armed = null, scanT = 0;
  function cutNear(r, s) { let b = null, bd = 0.85; for (const c of cuts) { const d = Math.abs(c.mid - s); if (c.r === r && d < bd) { bd = d; b = c; } } return b; }
  function scan() {
    armed = null;
    const w = Wk(), p = P();
    if (!w || !w.start || w.busy() || g.role === "cop" || CBZ.crawling || !p || !w.free() || (p.pos.y || 0) > 1.0) return;
    const tool = toolNow();
    if (!tool && !cuts.length) return;
    const r = nearRun(p.pos.x, p.pos.z, 1.4);
    if (!r) return;
    const C = cutNear(r, NR.s), sg = NR.d < 0 ? -1 : 1;
    if (!C && Math.abs(NR.d) > 1.0) return;
    if (C && C.mended) return;
    if (!(C && C.open)) {
      if (!tool) return;
      const ch = CBZ.playerChar;                                          // facing it, not walking along it
      if (ch && !C) { const y = ch.group.rotation.y; if (Math.sin(y) * r.uz * sg - Math.cos(y) * r.ux * sg < 0.55) return; }
      if (!C && !plan(r, NR.s, NR.d)) return;
    }
    armed = { C: C, r: r, s: NR.s, d: NR.d, sg: sg, tool: tool };
  }
  function prompts(dt) {
    if ((scanT -= dt) <= 0) { scanT = 0.12; scan(); }
    const A = armed, p = P();
    if (!A || !CBZ.prisonPrompt || Wk().busy()) return;
    const C = A.C, x = C ? C.mx : A.r.x0 + A.r.ux * A.s, z = C ? C.mz : A.r.z0 + A.r.uz * A.s, d2 = (p.pos.x - x) * (p.pos.x - x) + (p.pos.z - z) * (p.pos.z - z);
    const pt = { x: x, y: 0.95, z: z };
    CBZ.prisonPrompt("wire", "@prisonWireGo", C && C.open ? "Crawl" : "Cut", { at: pt, d2: d2 * 0.95 + 0.05, key: "e", bind: true, group: "wire", row: 0, noReach: true });
    if (C && C.open && C.tie < 1) CBZ.prisonPrompt("wire-tie", "@prisonWireTie", "Pull shut", { at: pt, d2: d2 * 0.95 + 0.06, key: "f", bind: true, group: "wire", row: 1, noReach: true });
  }
  CBZ.prisonWireGo = function () {
    scan();
    const A = armed, w = Wk();
    if (!A || !w) return;
    let C = A.C;
    if (C && C.open) { w.start(underJob(C, A.sg)); return; }
    if (!C) { const pl = plan(A.r, A.s, A.d); C = pl && make(pl); }
    if (C && A.tool) w.start(cutJob(C, A.sg, A.tool));
  };
  CBZ.prisonWireTie = function () { scan(); const A = armed; if (A && A.C && A.C.open && A.C.tie < 1 && Wk()) Wk().start(tieJob(A.C, A.sg)); };
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "wire", act: "@prisonWireGo", was: "(none: a fence was a wall)", now: "Cut / Crawl, on the chain-link" },
    { id: "wire-tie", act: "@prisonWireTie", was: "(none)", now: "Pull shut, on a cut fence" }
  );

  /* ==========================================================
     5. WHO SEES IT
     ========================================================== */
  // how far off a cut shows, by what is hanging open
  function shows(C) { return !C.open ? 0.05 + 0.24 * C.n / N : 0.10 + 0.40 * (1 - C.tie) + 0.55 * Math.min(1, Math.abs(C.th)); }
  let lookT = 0, saidT = 0;
  function look(dt) {
    saidT -= dt;
    if ((lookT -= dt) > 0) return;
    const step = 0.25; lookT = step;
    if (g.role === "cop") return;
    const w = Wk(), job = w && w.job(), at = job === "wire" || job === "wire-under" || job === "wire-tie", p = P();
    const SC = CBZ.prisonSchedule, dark = SC && SC.is && (SC.is("blackout") || SC.is("night"));
    if (!cuts.length && !at) return;
    for (const gd of CBZ.guards || []) {
      if (!fit(gd) || gd.bribed > 0) continue;
      const gp = gd.group.position;
      // a man on his knees at the wire, to somebody a long way off, takes a moment to be a man at the wire
      if (at) {
        const d = Math.hypot(gp.x - p.pos.x, gp.z - p.pos.z), far = gd.post === "tower" || gd.towerPost ? 60 : 30;
        if (d < far && !(gd.hunt > 0) && sees(gd, p.pos.x, 0.6, p.pos.z)) {
          gd._cutSee = (gd._cutSee || 0) + step * (1.35 - d / far);
          if (gd._cutSee > 0.8) { gd._cutSee = -8; caught(gd, job); }
        } else if (gd._cutSee > 0) gd._cutSee = Math.max(0, gd._cutSee - step * 0.4);
      }
      if (gd._cutSee < 0) gd._cutSee = Math.min(0, gd._cutSee + step);
      if ((gp.y || 0) > 1.6 || gd.hunt > 0) continue;
      let see = 0, C = null;
      for (const c of cuts) {
        if (c.found || !(c.n > 0)) continue;
        const k = shows(c), range = 0.9 + 9.5 * k * k + 3 * k, d = Math.hypot(gp.x - c.mx, gp.z - c.mz);
        if (d > range || !sees(gd, c.mx + c.nx * 0.1 * sideOf(c, gp.x, gp.z), 0.45, c.mz + c.nz * 0.1 * sideOf(c, gp.x, gp.z))) continue;
        const q = k * (1.15 - d / range) * (dark && !(gd._duty && gd._duty.torch) ? 0.45 : 1);
        if (q > see) { see = q; C = c; }
      }
      gd._wireLook = Math.max(0, (gd._wireLook || 0) + (see > 0 ? see * step * 1.7 : -0.10 * step));
      if (C && gd._wireLook > 0.42) { gd._wireLook = 0; found(C, gd); }
    }
  }
  function caught(gd, job) {
    say(gd, job === "wire-under" ? "He's going under the fence!" : "Hey! Get away from that fence!", 2.2);
    if (CBZ.reportCrime) { try { CBZ.reportCrime(62, { type: "escape" }); } catch (e) {} }
    if (CBZ.addHeat) CBZ.addHeat(34);
    if (!(gd.towerPost) && !(gd.hunt > 0) && !gd._duty) gd.investigate = { x: P().pos.x, z: P().pos.z, t: 9, scan: 0, type: "fence", npts: 2, player: true };
    for (const c of cuts) if (Math.hypot(c.mx - P().pos.x, c.mz - P().pos.z) < 2.5 && c.n > 0 && !c.found) { c.found = true; c.foundT = 0; c.called = true; }
  }
  function where(C) {
    return C.mz < -95 ? "north" : C.mz > 108 ? "south" : C.mx < -96 ? "west" : C.mx > 96 ? "east" : "";
  }
  /* FOUND. Nobody knows whose it is. The man who found it goes to it, puts a
     hand on it, calls it in, and the prison is counted. Then he mends it. */
  let F = null;
  function found(C, gd) {
    if (C.found) return;
    C.found = true; C.foundT = 0;
    if (F || !gd || gd.hunt > 0) return;
    F = { C: C, gd: gd, st: "go", t: 0, best: 1e9, stall: 0, sg: sideOf(C, gd.group.position.x, gd.group.position.z), lean: 0, tick: -1 };
    if (gd._duty && gd._duty.kind === "wirewalk") gd._duty = null;
    if (!gd._duty) { gd._duty = { kind: "wire", torch: true, step: mendStep }; gd.investigate = null; }
    else F = null;
  }
  function callIn(C, gd) {
    if (C.called) return;
    C.called = true;
    const w = where(C);
    say(gd, C.open ? "Control, there's a hole in the " + (w ? w + " " : "") + "fence. Count them." : "Control, somebody's been at the " + (w ? w + " " : "") + "fence. Count them.", 3);
    if (CBZ.addHeat) CBZ.addHeat(8);
    const SC = CBZ.prisonSchedule;
    if (SC && SC.countNow && !(SC.countLive && SC.countLive()) && !(SC.searching && SC.searching())) { try { SC.countNow(); } catch (e) {} }
  }
  const _a = V3(), _b = V3(), _c = V3();
  function hand(gd, key, arm, kind, pt, n, along) {
    if (CBZ.verbs && CBZ.verbs.touch) { try { CBZ.verbs.touch(gd, { key: key, arm: arm, kind: kind, point: pt, normal: n, along: kind === "handle" ? null : along, axis: kind === "handle" ? along : null, sustain: true, step: false }); } catch (e) {} }
  }
  function offKnee() {
    if (!F || !F.knee) return;
    F.knee = false;
    if (CBZ.moves && CBZ.moves.stand) { try { CBZ.moves.stand(F.gd, fit(F.gd) ? {} : { instant: true }); } catch (e) {} }
  }
  /* The last stretch, up against the mesh. The navigator (core of guardWalkTo)
     keeps a man a body's width off anything solid, so along the fence itself
     he is walked straight, on the same legs. */
  const LEG = { speed: 0, stop: 0.2, leg: false, face: null, strafe: false, accel: 0, turnRate: 0, nbrs: null, nbrN: 0, lod: 1 };
  function legTo(gd, x, z, sp, dt) {
    const M = CBZ.moves, p = gd.group.position;
    if (!M || !M.motor || !M.step) { CBZ.guardWalkTo(gd, x, z, sp, dt, 0.2); return; }
    const m = M.motor(gd); LEG.speed = sp;
    M.step(m, p, gd.group.rotation.y, x, z, LEG, dt);
    gd.group.rotation.y = m.yaw;
    if (gd.group.visible && CBZ.animChar) CBZ.animChar(gd.char, Math.min(m.gs, m.speed + 0.4), dt);
  }
  function endFind(gd, patched) {
    const C = F && F.C;
    offKnee();
    if (C) { C.hold = false; if (patched) mend(C, F.sg); }
    F = null;
    if (gd) { gd._duty = null; gd._returning = true; }
  }
  function mendStep(gd, dt) {
    if (!F || F.gd !== gd || F.C.gone) { gd._duty = null; return false; }
    const C = F.C, sg = F.sg, gp = gd.group.position, sx = C.x + C.ux * 0.22 + C.nx * sg * 0.56, sz = C.z + C.uz * 0.22 + C.nz * sg * 0.56;
    F.t += dt; F.lean = 0;
    if (F.st === "go") {
      const d = Math.hypot(gp.x - sx, gp.z - sz);
      if (d < F.best - 0.05) { F.best = d; F.stall = 0; } else F.stall += dt;
      if (F.stall > 4) { callIn(C, gd); endFind(gd, false); return false; }
      if (d > 1.5) { CBZ.guardWalkTo(gd, sx, sz, (gd.speed || 2.4) * (F.best > 6 ? 1 : 0.75), dt, 0.3); return true; }
      F.st = "look"; F.t = 0;
      if (CBZ.moves && CBZ.moves.kneel) F.knee = !!CBZ.moves.kneel(gd, { at: { x: sx, z: sz }, face: faceOf(C, sg) });      // (entities/guards.js leaves him alone while he goes down)
      return true;
    }
    if (F.knee) { if (CBZ.guardIdle) CBZ.guardIdle(gd, dt); }
    else { if (CBZ.guardStand) CBZ.guardStand(gd, dt); if (CBZ.guardFaceTo) CBZ.guardFaceTo(gd, C.x + C.ux * 0.2, C.z + C.uz * 0.2, 0.02, dt); }
    _b.set(C.nx * sg, 0.1, C.nz * sg).normalize(); _c.set(0, 1, 0);
    if (F.st === "look") {
      // down to it, and he lifts the edge to see how far it goes
      const u = ease(F.t / 0.5), lift = C.open ? Math.sin(clamp((F.t - 0.6) / 1.4, 0, 1) * Math.PI) : 0;
      F.lean = (F.knee ? 0.34 : 0.85) * u;
      if (C.open) { C.hold = true; C.th = C.side * 0.17 * (1 - C.tie) + sg * 0.42 * lift; if (F.t > 0.7) C.tie = 0; }
      if (F.t > 0.35) { if (C.open) flapAt(C, 0.03, 0.62, _a); else at(C, 0.02, 0.62, sg * 0.02, _a); hand(gd, "wire-r", "r", "handle", _a, _b, _c); }
      if (C.open && F.t > 0.7 && F.tick < 0) { F.tick = 0; sfx("shell", C.x, C.z, { y: 0.5, ref: 3, volume: 0.22, gap: 0.2, pitch: 1.3 }); }
      if (F.t > 2.2) { C.hold = false; C.v = 0; F.st = "call"; F.t = 0; F.tick = -1; callIn(C, gd); }
      return true;
    }
    if (F.st === "call") { F.lean = 0.10; if (F.t > 3.4) { F.st = "work"; F.t = 0; } return true; }
    // and with a coil of tie wire off his belt he closes it, up the cut and along it
    const T = C.open ? 13 : 5, u = F.t / T, i = Math.floor(u * 10), a = Math.sin(F.t * 7) * 0.9;
    const al = u < 0.55 ? 0.01 : (u - 0.55) / 0.45 * WIDE * 0.95, y = u < 0.55 ? 0.24 + (C.top - 0.24) * u / 0.55 : C.top;
    F.lean = F.knee ? 0.12 + (0.82 - y) * 0.98 : 0.95 - 0.34 * y;
    if (C.open) { C.hold = true; C.th *= Math.exp(-6 * dt); }
    at(C, al, y, sg * 0.02, _a); _c.set(-C.nx * sg, 0, -C.nz * sg); _b.set(C.ux * Math.sin(a), Math.cos(a), C.uz * Math.sin(a));
    hand(gd, "wire-r", "r", "handle", _a, _b, _c);
    at(C, Math.min(WIDE, al + 0.16), Math.max(0.3, y - 0.06), sg * 0.02, _a); _b.set(C.nx * sg, 0.1, C.nz * sg).normalize(); _c.set(C.ux, 0, C.uz);
    hand(gd, "wire-l", "l", "handle", _a, _b, _c);
    if (i !== F.tick) { F.tick = i; sfx("click", _a.x, _a.z, { y: y, ref: 2, volume: 0.18, gap: 0.2, pitch: 0.95 }); }
    if (F.t < T) return true;
    endFind(gd, true);
    return false;
  }
  // his back goes down to it, after the walk is posed and before the hands go on
  CBZ.onUpdate(91.47, function (dt) {
    if (!live()) return;
    bend(F && F.gd, F ? F.lean : 0, dt);
  });
  let bent = null, bk = 0;
  function bend(gd, want, dt) {
    if (gd && gd !== bent) { bent = gd; bk = 0; }
    if (!bent) return;
    bk += (want - bk) * (1 - Math.exp(-6 * Math.min(0.1, dt || 0)));
    const ch = bent.char;
    if (bk < 0.004 && !(want > 0)) { bent = null; bk = 0; return; }
    if (!ch || !ch.body || !fit(bent) || !bent.group.visible) return;
    ch.body.rotation.x += bk; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    if (ch.neck) ch.neck.rotation.x -= bk * 0.35;
  }
  // a square of new mesh wired over it: brighter than the fence, and nobody is cutting through both
  function mend(C, sg) {
    C.mended = true; C.tie = 1; C.th = C.v = 0;
    if (C.open) drawFlap(C);
    drawEnds();
    if (C.patch || !CBZ.prisonKit) return;
    const G = new THREE.Group(), w = C.open ? WIDE + 0.26 : 0.34, h = C.top + 0.14, geo = new THREE.PlaneGeometry(w, h - 0.06), pos = geo.attributes.position, uv = geo.attributes.uv, nr = geo.attributes.normal;
    const a0 = (C.open ? WIDE / 2 : 0.0);
    for (let i = 0; i < pos.count; i++) {
      const al = a0 + pos.getX(i), y = 0.06 + (h - 0.06) / 2 + pos.getY(i);
      at(C, al, y, sg * 0.016, _a); pos.setXYZ(i, _a.x, _a.y, _a.z); uv.setXY(i, al / 2 + 0.009, y / 2 + 0.006); nr.setXYZ(i, C.nx * sg, 0, C.nz * sg);
    }
    const m = new THREE.Mesh(geo, CBZ.prisonKit.skin("chainlink", 0xe8edf0)); m.castShadow = false; G.add(m);
    const tie = CBZ.boxGeom ? CBZ.boxGeom(0.012, 0.03, 0.03) : new THREE.BoxGeometry(0.012, 0.03, 0.03), mat = CBZ.cmat(0xc9ced2);
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / 3, q = new THREE.Mesh(tie, mat);
      at(C, a0 + s * (w / 2 - 0.03), 0.12 + (h - 0.18) * k, sg * 0.02, q.position); q.rotation.y = Math.atan2(C.nx, C.nz); q.rotation.z = 0.5 * s; q.castShadow = false; G.add(q);
    }
    G.traverse((o) => { o.userData.dynamic = true; });
    (CBZ.prisonRoot || CBZ.scene).add(G); C.patch = G;
  }
  // nobody has got to it: it is done by the next man round, when you are not there to watch him
  function mends(dt) {
    for (const C of cuts) {
      if (!C.found || C.mended || (F && F.C === C)) continue;
      C.foundT += dt;
      const p = P();
      if (C.foundT > 50 && Math.hypot(p.pos.x - C.mx, p.pos.z - C.mz) > 30) { mend(C, 1); if (!C.called) callIn(C, null); }
    }
    if (!F) return;
    if (!fit(F.gd) || !F.gd._duty || F.gd._duty.step !== mendStep) { offKnee(); F.C.hold = false; F = null; }
    else if (F.gd.hunt > 0 && F.st !== "go") { offKnee(); F.C.hold = false; F.st = "go"; F.t = 0; F.best = 1e9; F.stall = 0; }       // called away from it: he comes back
  }

  /* ==========================================================
     6. WALKING THE FENCE. The four men on the perimeter road, each on his
        own time: off his line, up to the mesh, and along it with a hand on it.
     ========================================================== */
  const isWire = (r) => r.solid && ((Math.abs(r.ux) < 0.01 && Math.abs(r.x0) > 117 && r.len > 30) || (Math.abs(r.uz) < 0.01 && (r.z0 < -109 || r.z0 > 121) && r.len > 30));
  let walkT = 5;
  function rounds(dt) {
    if ((walkT -= dt) > 0) return;
    walkT = 1;
    const SC = CBZ.prisonSchedule;
    if (g.role === "cop" || (SC && ((SC.countLive && SC.countLive()) || (SC.searching && SC.searching())))) return;
    for (const gd of CBZ.guards || []) {
      if (gd.post !== "perimeter") continue;
      if (gd._wireT == null) gd._wireT = 70 + 260 * Math.random();
      if ((gd._wireT -= 1) > 0) continue;
      if (!fit(gd) || gd.hunt > 0 || gd._duty || gd._escort || gd._shakedown || gd._returning || (gd.investigate && gd.investigate.t > 0) ) continue;
      const gp = gd.group.position;
      let r = null, bd = 7;
      for (const q of runs()) {
        if (!isWire(q)) continue;
        const dx = gp.x - q.x0, dz = gp.z - q.z0, d = Math.abs(-dx * q.uz + dz * q.ux), s = dx * q.ux + dz * q.uz;
        if (d < bd && s > 3 && s < q.len - 3) { bd = d; r = q; }
      }
      if (!r) { gd._wireT = 20; continue; }
      const dx = gp.x - r.x0, dz = gp.z - r.z0, s = dx * r.ux + dz * r.uz, sg = -dx * r.uz + dz * r.ux < 0 ? -1 : 1, y = gd.group.rotation.y;
      let dir = Math.sin(y) * r.ux + Math.cos(y) * r.uz < 0 ? -1 : 1;
      if (dir > 0 ? r.len - s < 14 : s < 14) dir = -dir;
      const a = clamp(s + dir * 3, 2, r.len - 2), b = clamp(a + dir * (22 + 16 * Math.random()), 2, r.len - 2);
      gd._wireT = 260 + 240 * Math.random();
      gd._duty = { kind: "wirewalk", torch: true, step: walkStep, r: r, sg: sg, dir: dir, a: a, b: b, on: false, best: 1e9, stall: 0, tick: 0, t: 0 };
    }
  }
  function walkStep(gd, dt) {
    const D = gd._duty, r = D.r, gp = gd.group.position, off = 0.66 * D.sg, nx = -r.uz, nz = r.ux;
    const s = (gp.x - r.x0) * r.ux + (gp.z - r.z0) * r.uz, to = D.on ? D.b : D.a;
    const tx = r.x0 + r.ux * to + nx * off, tz = r.z0 + r.uz * to + nz * off, d = Math.hypot(gp.x - tx, gp.z - tz);
    D.t += dt;
    if (d < D.best - 0.05) { D.best = d; D.stall = 0; } else D.stall += dt;
    if (D.stall > 3.5 || D.t > 70 || (D.on && d < 0.5)) { gd._duty = null; gd._returning = true; return false; }
    if (!D.on && d < 1.7) { D.on = true; D.best = 1e9; }
    if (D.on) legTo(gd, tx, tz, 1.15, dt); else CBZ.guardWalkTo(gd, tx, tz, (gd.speed || 2.4) * 0.7, dt, 0.2);
    if (!D.on || (Math.sin(gd.group.rotation.y) * r.ux + Math.cos(gd.group.rotation.y) * r.uz) * D.dir < 0.9 || Math.abs(Math.abs((gp.x - r.x0) * nx + (gp.z - r.z0) * nz) - 0.66) > 0.16) return true;
    // the hand on the fence's side, a little ahead of him, running over the diamonds
    const yaw = gd.group.rotation.y, right = -Math.cos(yaw) * nx * -D.sg + Math.sin(yaw) * nz * -D.sg, h = s + D.dir * 0.24;
    _a.set(r.x0 + r.ux * h + nx * D.sg * 0.02, (gp.y || 0) + 1.08 + 0.02 * Math.sin(D.t * 5), r.z0 + r.uz * h + nz * D.sg * 0.02); _b.set(nx * D.sg, 0, nz * D.sg); _c.set(r.ux * D.dir, 0.55, r.uz * D.dir).normalize();
    hand(gd, "wire-run", right > 0 ? "r" : "l", "palm", _a, _b, _c);
    if (D.t - D.tick > 0.85) { D.tick = D.t; sfx("shell", _a.x, _a.z, { y: 1.1, ref: 3, volume: 0.10, gap: 0.2, pitch: 1.7 }); }
    // what the mesh tells his hand: a hanging corner at once, a slit by how much of it is cut, a good twist hardly
    for (const C of cuts) {
      if (C.r !== r || C.found || !(C.n > 0) || C.felt === D || Math.abs(C.mid - h) > 0.34) continue;
      C.felt = D;
      gd._wireLook = (gd._wireLook || 0) + (C.open ? 0.5 * (1 - C.tie) + 0.10 : 0.45 * C.n / N);
      if (gd._wireLook > 0.42) { gd._wireLook = 0; found(C, gd); return !!gd._duty; }
    }
    return true;
  }

  /* ==========================================================
     7. A NEW RUN, A TORN-DOWN PRISON
     ========================================================== */
  function reset() {
    for (const C of cuts) drop(C);
    offKnee(); cuts.length = 0; armed = null; F = null; bent = null;
    for (const gd of CBZ.guards || []) { gd._wireLook = 0; gd._cutSee = 0; gd._wireT = null; if (gd._duty && (gd._duty.kind === "wire" || gd._duty.kind === "wirewalk")) gd._duty = null; }
    show(null);
  }
  WR.reset = reset;
  WR.flapAt = flapAt;
  WR.audit = function () {
    return { runs: runs().filter((r) => r.solid && r.h >= 3.3).length, job: Wk() && Wk().job(), finder: F ? F.st : null, wire: runs().filter(isWire).length,
      cuts: cuts.map((c) => ({ x: +c.mx.toFixed(1), z: +c.mz.toFixed(1), n: c.n, open: c.open, tie: +c.tie.toFixed(2), th: +c.th.toFixed(2), found: c.found, mended: c.mended })) };
  };
  WR._t = { plan: plan, make: make, near: nearRun, NR: NR, cutJob: cutJob, tieJob: tieJob, underJob: underJob, strand: strand, flapAt: flapAt, letGo: letGo, found: found, rounds: rounds, N: N, U: U };
  let poll = null;
  CBZ.onUpdate(41.62, function (dt) {
    if (!g || g.mode !== "escape") return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    if (g.state !== "playing") return;
    dt = Math.min(0.05, dt || 0);
    if (cuts.length) { springs(dt); mends(dt); }
    look(dt); rounds(dt);
    if (g.role !== "cop") prompts(dt);
  });
  if (CBZ.definePrison) CBZ.definePrison("systems/prisonwire.js", patchMesh);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { for (const C of cuts) drop(C); cuts.length = 0; ends = null; F = null; armed = null; U.cbzCuts.value = 0; });
})();
