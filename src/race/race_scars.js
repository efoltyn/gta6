/* ============================================================
   race/race_scars.js — WHAT THE NIGHT LEAVES ON THE TRACK. The race page
   only; all of it is read from the session's world (race_wear.js) and
   the cars, none of it is decided here.

     the groove   the concrete darkens where they run, crumbs collect
                  above it, oil lies where a motor let go. The track's own
                  two surface materials read the 64 x 19 grid, so there is
                  no second skin over the road
     tire marks   every wheel that slides, not only the driven ones, and
                  the line a flat one draws (race_track.js skid())
     the wall     paint and rubber where a car leaned on it, for the night
     on the road  scraps of tread, and the carcass of a tire that came off
                  its rim. (Bumper covers are the car's own meshes:
                  race_car.js puts them where the world says)

   build(THREE, core, {track, scene, world, cars() , paintOf, quality})
     → { update(dt), dispose() }
============================================================ */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const REP = 16;                                       // race_track.js: metres of road to one repeat of its texture

  function build(T, core, o) {
    const D = core.DIMS, L = D.L, world = o.world, track = o.track, scene = o.scene, hi = o.quality !== "low", R = root.CBZ.race;
    const G = world.groove, bin = [], F = {};

    // ---- the groove, in the road's own material -----------------------------------------
    const px = new Uint8Array(G.NS * G.NU * 4), tex = new T.DataTexture(px, G.NS, G.NU, T.RGBAFormat);
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.ClampToEdgeWrapping; tex.magFilter = tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
    let seq = -1;
    function redraw() {
      if (seq === G.seq) return; seq = G.seq;
      for (let i = 0; i < G.NS; i++) for (let j = 0; j < G.NU; j++) {
        const a = i * G.NU + j, b = (j * G.NS + i) * 4;
        px[b] = G.rub[a] * 127; px[b + 1] = G.mar[a] * 255; px[b + 2] = G.oil[a] * 255; px[b + 3] = 255;
      }
      tex.needsUpdate = true;
    }
    /* CRUMBS: 3.2 m of road, soft bits of rolled rubber two to five centimetres
       long. Red a few, green more, blue most. It has its mipmaps, so they melt
       into a tone with distance instead of sparkling. */
    const crumbs = (function () {
      const N = 256, d = new Uint8Array(N * N * 4); let q = 41; const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647);
      [260, 480, 800].forEach((n, c) => {
        for (let i = 0; i < n; i++) {
          const x = rnd() * N, y = rnd() * N, r = 0.9 + rnd() * rnd() * 1.7, a = 1.1 + rnd() * 0.9, t = rnd() * Math.PI, ct = Math.cos(t), st = Math.sin(t), dark = 150 + rnd() * 105, R0 = Math.ceil(r * a + 1);
          for (let j = -R0; j <= R0; j++) for (let k = -R0; k <= R0; k++) {
            const X = Math.floor(x) + k, Y = Math.floor(y) + j, ex = X + 0.5 - x, ey = Y + 0.5 - y, e = Math.hypot((ex * ct + ey * st) / a, ey * ct - ex * st) / r, v = clamp((1.25 - e) / 0.75, 0, 1); if (v <= 0) continue;
            const o = (((Y + N) % N) * N + (X + N) % N) * 4 + c; d[o] = Math.max(d[o], v * v * (3 - 2 * v) * dark);
          }
        }
      });
      for (let i = 3; i < d.length; i += 4) d[i] = 255;
      const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = hi ? 8 : 2; t.needsUpdate = true;
      return t;
    })();
    const U = { value: tex }, done = new Set();
    function worn(m, black) {
      if (!m || done.has(m)) return; done.add(m);
      const was = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = function (sh, r) {
        was.call(m, sh, r); sh.uniforms.uWorn = U; sh.uniforms.uCrumb = { value: crumbs };
        sh.fragmentShader = "uniform sampler2D uWorn, uCrumb;\nvec4 wornAt;\n" +
          "float wH(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }\n" +
          "float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(wH(i), wH(i + vec2(1.0, 0.0)), f.x), mix(wH(i + vec2(0.0, 1.0)), wH(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
          sh.fragmentShader.replace("#include <map_fragment>", ["#include <map_fragment>",
            "{ vec2 rd = vec2(vMapUv.x * " + REP.toFixed(1) + ", vMapUv.y * 19.0), at = vec2(rd.x / " + L.toFixed(3) + ", vMapUv.y);",                        // metres along, metres up from the bottom line
            "  wornAt = texture2D(uWorn, at) * 0.4 + (texture2D(uWorn, at + vec2(0.0, 0.035)) + texture2D(uWorn, at - vec2(0.0, 0.035))) * 0.3;",      // (the cells are a metre: blurred to one slope)
            // old concrete under a hundred lamps: the paint of it is for daylight and would burn out white. What is dark, and the lines, keep their own
            "  float top = max(diffuseColor.r, diffuseColor.g), pale = smoothstep(0.05, 0.26, top);",
            "  diffuseColor.rgb *= mix(mix(vec3(" + (black ? "3.4" : "1.0") + "), vec3(0.45, 0.44, 0.415), pale), vec3(0.85), smoothstep(0.52, 0.70, top));",      // (and old blacktop is grey: four parts in a hundred come back, not one)
            "  float rub = wornAt.r * 2.0, passes = 0.90 + 0.20 * wN(vec2(rd.x * 0.04, rd.y * 2.6));",
            "  diffuseColor.rgb *= 1.0 - clamp(rub * mix(0.14, 0.36, pale) * passes, 0.0, 0.60);",                       // rubber shows on concrete; blacktop is black already
            // crumbs: three sprinklings in one tile, each let in as they pile up; swept where the cars run, and from far off only a tone
            "  float den = wornAt.g * (1.0 - smoothstep(0.35, 1.0, rub)) * 3.0; vec3 lay = clamp(vec3(den, den - 1.0, den - 2.0), 0.0, 1.0);",
            "  float crumb = dot(texture2D(uCrumb, rd / 3.2).rgb, lay) + 0.8 * dot(texture2D(uCrumb, rd.yx / 2.43 + vec2(0.37, 0.71)).rgb, lay);",
            "  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018), min(crumb, 1.0) * 0.72 * (1.0 - 0.6 * smoothstep(20.0, 90.0, length(vViewPosition))));",
            "  float oil = smoothstep(0.10, 0.55, wornAt.b * (0.55 + 0.9 * wN(rd * vec2(0.35, 1.3))));",
            "  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.010, 0.012), oil * 0.86); wornAt.b = oil; }"].join("\n"))
            // oil shines, and rubber laid thick shines a little: the lamps are all round the bowl, so what it returns is the angle
            .replace("#include <opaque_fragment>", "{ vec3 vv = normalize(vViewPosition); float gl = pow(1.0 - clamp(dot(normalize(vNormal), vv), 0.0, 1.0), 4.0); outgoingLight += vec3(0.62, 0.66, 0.74) * gl * (wornAt.b * 0.55 + clamp(wornAt.r * 2.0 - 1.0, 0.0, 1.0) * 0.07); }\n#include <opaque_fragment>");
      };
      m.customProgramCacheKey = function () { return (black ? "worn-b|" : "worn|") + key.call(m); };
      m.needsUpdate = true;
    }
    track.group.traverse((q) => { if (q.isMesh && /^(concrete|asphalt)(#|$)/.test(q.name)) worn(q.material, /^asphalt/.test(q.name)); });

    // ---- the wall ---------------------------------------------------------------------------
    const NQ = hi ? 420 : 200, wp = new Float32Array(NQ * 12), wn = new Float32Array(NQ * 12), wu = new Float32Array(NQ * 8), wc = new Float32Array(NQ * 16), wi = [];
    for (let q = 0; q < NQ; q++) { const b = q * 4; wi.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const wg = new T.BufferGeometry(), at = (a, n) => { const q = new T.BufferAttribute(a, n); q.setUsage(T.DynamicDrawUsage); return q; };
    const aP = at(wp, 3), aN = at(wn, 3), aU = at(wu, 2), aC = at(wc, 4);
    wg.setAttribute("position", aP); wg.setAttribute("normal", aN); wg.setAttribute("uv", aU); wg.setAttribute("color", aC); wg.setIndex(wi);
    wg.boundingSphere = new T.Sphere(new T.Vector3(), 220);
    const wm = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
    wm.defines = { USE_UV: "" };
    wm.onBeforeCompile = (sh) => {
      sh.fragmentShader = "float wH(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }\n" +
        "float wN(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(wH(i), wH(i + vec2(1.0, 0.0)), f.x), mix(wH(i + vec2(0.0, 1.0)), wH(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
        sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n { float s = 0.6 * wN(vec2(vUv.x * 0.8, vUv.y * 13.0)) + 0.4 * wN(vec2(vUv.x * 5.0, vUv.y * 41.0)); diffuseColor.a *= smoothstep(0.30, 0.62, s) * smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.78, vUv.y); }");
    };
    const wall = new T.Mesh(wg, wm); wall.name = "wallscars"; wall.renderOrder = 1; wall.matrixAutoUpdate = false; wall.visible = false; scene.add(wall);
    let wq = 0, lo = 1e9, up = -1; const _c = new T.Color();
    function band(s0, s1, y0, y1, hex, a) {
      const n = Math.max(1, Math.ceil(Math.abs(core.ds(s0, s1)) / 1.5)), ds = core.ds(s0, s1) / n;
      _c.setHex(hex).convertSRGBToLinear();
      for (let i = 0; i < n; i++) {
        const q = wq; wq = (wq + 1) % NQ; lo = Math.min(lo, q); up = Math.max(up, q); wall.visible = true;
        for (let k = 0; k < 4; k++) {
          const s = s0 + ds * (i + (k === 1 || k === 2 ? 1 : 0)), h = k < 2 ? y0 : y1, v = q * 4 + k;
          core.frame(s, F); const y = core.surfaceY(s, D.WALL_U);
          wp[v * 3] = F.x + F.nx * (D.WALL_U - 0.015); wp[v * 3 + 1] = y + h; wp[v * 3 + 2] = F.z + F.nz * (D.WALL_U - 0.015);
          wn[v * 3] = -F.nx; wn[v * 3 + 1] = 0; wn[v * 3 + 2] = -F.nz;
          wu[v * 2] = core.wrapS(s) + h * 3; wu[v * 2 + 1] = k < 2 ? 0 : 1;
          wc[v * 4] = _c.r; wc[v * 4 + 1] = _c.g; wc[v * 4 + 2] = _c.b; wc[v * 4 + 3] = a;
        }
      }
    }
    function flush() {
      if (up < 0) return;
      for (const [q, n] of [[aP, 12], [aN, 12], [aU, 8], [aC, 16]]) { q.clearUpdateRanges(); q.addUpdateRange(lo * n, (up - lo + 1) * n); q.needsUpdate = true; }
      lo = 1e9; up = -1;
    }

    // ---- per car: what has been written down already ---------------------------------------------
    const mem = [];
    function note(id) { return mem[id] || (mem[id] = { car: null, seq: 0, s: 0, t: -9, x: new Float64Array(4), z: new Float64Array(4), on: [false, false, false, false], lay: [0, 0, 0, 0] }); }
    let now = 0;
    function touched(c, m) {
      if (m.car !== c) { m.car = c; m.seq = 0; m.t = -9; m.on.fill(false); m.lay.fill(0); }
      const H = c.hits; if (!H) return;
      for (let i = Math.max(m.seq, c.hitSeq - H.length); i < c.hitSeq; i++) {
        const h = H[i % H.length]; if (!h.wall || c.u < 0) continue;
        const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), rx = h.lx * cy + h.lz * sy, rz = -h.lx * sy + h.lz * cy;
        core.frame(c.s, F); const s = core.wrapS(c.s + (rx * F.tx + rz * F.tz) / (1 + D.WALL_U * F.k));
        const joined = now - m.t < 0.6 && Math.abs(core.ds(m.s, s)) < 16 && Math.abs(core.ds(m.s, s)) > 0.3, a = joined ? m.s : s - 0.4 - h.depth * 3, b = joined ? s : s + 0.5 + h.depth * 6;
        const k = clamp(0.45 + h.depth * 3, 0, 0.95);
        band(a, b, 0.40, 0.72 + h.depth * 0.4, o.paintOf(c.id), k); band(a, b, 0.08, 0.36, 0x0a0a0a, k * 0.9);
        m.s = s; m.t = now;
      }
      m.seq = c.hitSeq;
    }
    const WX = [0.84, -0.84, 0.84, -0.84], WZ = [1.397, 1.397, -1.397, -1.397];
    function rubber(c, m, dt) {
      const W = c.wheels, v = Math.hypot(c.vel.x, c.vel.z), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
      for (let i = 0; i < 4; i++) {
        // it comes up as the tire lets go and dies away as it bites again: no hard ends, and no dashes out of one that chatters
        const w = W[i], limit = i < 2 ? 0.55 : 0.45, want = v > 3 && !w.onGrass && !w.rim ? Math.max(w.slip > limit ? clamp((w.slip - limit) * 1.7, 0.06, 0.8) : 0, w.flat ? 0.26 : 0) : 0;
        const lay = m.lay[i] += (want - m.lay[i]) * Math.min(1, dt * (want > m.lay[i] ? 9 : 6));
        if (lay < 0.02 || v < 1) { m.on[i] = false; continue; }
        const x = c.pos.x + WX[i] * cy + WZ[i] * sy, z = c.pos.z - WX[i] * sy + WZ[i] * cy;
        const dx = x - m.x[i], dz = z - m.z[i]; if (m.on[i] && dx * dx + dz * dz < 0.5) continue;
        track.skid(x, c.pos.y, z, c.yaw, w.flat ? 0.22 : 0.27, lay, c.id * 4 + i); m.x[i] = x; m.z[i] = z; m.on[i] = true;
      }
    }

    // ---- on the road ---------------------------------------------------------------------------------
    const scrapG = new T.BoxGeometry(1.7, 0.34, 0.9, 4, 1, 1), sp = scrapG.attributes.position;
    for (let k = 0; k < sp.count; k++) { const x = sp.getX(k); sp.setY(k, sp.getY(k) + x * x * 0.55); sp.setZ(k, sp.getZ(k) * (1 - 0.3 * x)); } scrapG.computeVertexNormals();
    const black = new T.MeshStandardMaterial({ color: new T.Color(0x232324).convertSRGBToLinear(), roughness: 0.92, metalness: 0 });
    const scraps = new T.InstancedMesh(scrapG, black, 48); scraps.count = 0; scraps.frustumCulled = false; scene.add(scraps);
    const carG = new T.TorusGeometry(0.285, 0.085, 7, 18); carG.rotateX(Math.PI / 2); carG.scale(1.04, 1.5, 0.94);
    { const p = carG.attributes.position; for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)); if (a > 0.3 && a < 0.8) { p.setY(k, p.getY(k) * 0.35); p.setX(k, p.getX(k) * 1.12); } } carG.computeVertexNormals(); }   // the hole it died of
    const tires = new T.InstancedMesh(carG, black, 6); tires.count = 0; tires.frustumCulled = false; scene.add(tires);
    const M = new T.Matrix4(), P = new T.Vector3(), Q = new T.Quaternion(), E = new T.Euler(), S = new T.Vector3();
    function litter() {
      const C = world.chunk; let n = 0;
      for (let i = 0; i < C.length && n < 48; i++) { const c = C[i], fade = clamp((26 - c.t) / 2, 0.01, 1); P.set(c.x, c.y, c.z); Q.setFromEuler(E.set(c.a, c.a * 0.7, c.a * 0.3)); S.setScalar(c.r * fade); scraps.setMatrixAt(n++, M.compose(P, Q, S)); }
      if (n || scraps.count) scraps.instanceMatrix.needsUpdate = true; scraps.count = n;
      const B = world.debris; n = 0; S.setScalar(1);
      for (let i = 0; i < B.length && n < 6; i++) { if (B[i].kind !== "carcass") continue; R.car.lieOn(T, core, B[i], 0.07, P, Q); tires.setMatrixAt(n++, M.compose(P, Q, S)); }
      if (n || tires.count) tires.instanceMatrix.needsUpdate = true; tires.count = n;
    }

    bin.push(tex, crumbs, wg, wm, scrapG, carG, black);
    return {
      update(dt) {
        now += dt; if (!(dt > 0)) return; redraw();
        const cars = o.cars(); for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (!c) continue; const m = note(c.id); touched(c, m); rubber(c, m, dt); }
        flush(); litter();
      },
      dispose() { for (const q of bin) q.dispose(); for (const q of [wall, scraps, tires]) if (q.parent) q.parent.remove(q); scraps.dispose(); tires.dispose(); },
    };
  }

  const api = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.scars = api; }
})(typeof window !== "undefined" ? window : null);
