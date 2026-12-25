"use strict";
/* src/battle/arenas/fields.js — NPC War: OPEN FIELDS are farmland.

   "Rolling grass" was a green sheet. Farm country is PARCELS — the same
   turned grid the ground shader colours (erg.js PARCEL / CROP, read from one
   type table so the crop you see standing is the crop the ground shows
   between its rows) — and what divides them is what an army fights from:

     HEDGEROWS  on an earth BANK (a ground.js berm, 0.9 m, so terrain sight
                and the men's feet both know it) with holly/hawthorn thicket
                along the top and the odd hedgerow oak. Bocage: a bank and a
                hedge stop a rifle round, so each run is a collider and a
                line of cover points. Gateways are left open.
     DRY WALLS  dry-stone field walls with coping (dress.js), 1.1 m.
     CROPS      standing wheat (0.8 m) and maize (2.3 m), real rows of
                alpha-cut stalk cards, instanced: concealment, not cover.
                What walks, drives or falls in them lays them flat (press).
                Round bales on the stubble, which ARE cover.
     PASTURE    the turf shader (groundTurf) and the painted sward (grassGrain).

   PUBLIC  CBZ.battleFields = { build(ctx), stats() } */

CBZ.battleFields = (function () {
  const F = { hedges: 0, walls: 0, wheat: 0, maize: 0, bales: 0 };
  function h01(a, b, s) {
    let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /* ---- THE CROPS. Rows of alpha cards in 56 m tiles: near the lens a tile
     wears the fine strip (three cards, bent every metre, so it can be walked
     down), far off the plain one. Colours are painted as the eye sees them and
     decoded in the shader; a stalk is dark at the foot and lit at the ear, which
     is what makes a field look deep instead of cut out of card. */
  const T = {}, TILES = [], CELL = 56;
  function cropTex(kind) {
    if (T[kind]) return T[kind];
    const W = 512, H = kind === "maize" ? 512 : 256;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    let s = kind === "maize" ? 77 : 33;
    const r = function () { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    const rgb = function (R, G, B, t) { return "rgb(" + Math.round(R * t) + "," + Math.round(G * t) + "," + Math.round(B * t) + ")"; };
    const wrap = function (x, w, fn) { for (const o of [0, -W, W]) if (x + o > -w && x + o < W + w) { g.save(); g.translate(x + o, 0); fn(); g.restore(); } };
    if (kind === "wheat") {
      for (let i = 0; i < 330; i++) {
        const back = i < 190, x = r() * W, top = H * (back ? 0.16 + r() * 0.2 : 0.07 + r() * 0.2), lean = (r() - 0.5) * 26, t = (back ? 0.62 : 0.86) + r() * 0.26, green = r() < 0.12;
        const flag = r(), fy = H * (0.45 + r() * 0.3), fs = r() < 0.5 ? -1 : 1, nod = (lean > 0 ? 1 : -1) * (3 + r() * 7), a = r();
        wrap(x, 40, function () {
          g.strokeStyle = green ? rgb(158, 152, 84, t) : rgb(202, 166, 98, t); g.lineWidth = back ? 1.3 : 1.7;
          g.beginPath(); g.moveTo(0, H); g.quadraticCurveTo(lean * 0.2, H * 0.5, lean, top + 20); g.stroke();
          if (flag < 0.4) {                                                       // a dry leaf hanging off the stem
            g.lineWidth = 2.2; g.strokeStyle = rgb(190, 160, 102, t * 0.92);
            g.beginPath(); g.moveTo(lean * 0.35, fy); g.quadraticCurveTo(fs * 10, fy - 12, fs * (14 + a * 8), fy + 12); g.stroke();
          }
          for (let k = 0; k < 7; k++) {                                           // the ear: grains in two files, nodding
            const q = k / 6, ex = lean + nod * q * q, ey = top + 20 - q * 19;
            g.fillStyle = rgb(214 - k * 2, 174, 98, t * (k % 2 ? 1 : 0.86));
            g.beginPath(); g.ellipse(ex + (k % 2 ? 1.5 : -1.5), ey, 1.9, 3.3, (k % 2 ? 0.45 : -0.45), 0, 6.2832); g.fill();
          }
          g.strokeStyle = rgb(226, 194, 126, t); g.lineWidth = 0.7;                // awns
          for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(lean + nod * 0.6, top + 8); g.lineTo(lean + nod * 1.6 + (k - 2) * 3.2, top - 12 - (k % 2) * 4); g.stroke(); }
        });
      }
    } else {
      for (let i = 0; i < 16; i++) {
        const x = (i + 0.5) * W / 16 + (r() - 0.5) * 12, back = i % 2 === 0, t = (back ? 0.66 : 0.9) + r() * 0.2, lean = (r() - 0.5) * 12, sd = s; s = (s + 991) & 0x7fffffff;
        wrap(x, 90, function () {
          s = sd;
          g.strokeStyle = rgb(118, 140, 66, t); g.lineWidth = 4.6;
          g.beginPath(); g.moveTo(0, H); g.quadraticCurveTo(0, H * 0.5, lean, H * 0.09); g.stroke();
          for (let k = 0; k < 11; k++) {                                          // strap leaves, alternate sides: up, over, and a drooping tip
            const y = H * (0.93 - k * 0.076), side = k % 2 ? 1 : -1, len = 44 + r() * 40, up = 20 + r() * 26, dry = k < 3 ? 1 : 0, w = 6 + r() * 3, l = t * (0.8 + r() * 0.35);
            g.fillStyle = dry ? rgb(150, 132, 74, l) : rgb(82, 118, 44, l);
            g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(side * len * 0.5, y - up - w, side * len, y + 8 + r() * 26); g.quadraticCurveTo(side * len * 0.5, y - up + w, 0, y + w * 0.8); g.fill();
            g.strokeStyle = rgb(136, 160, 84, l); g.lineWidth = 1; g.beginPath(); g.moveTo(0, y + 2); g.quadraticCurveTo(side * len * 0.5, y - up, side * len * 0.9, y + 6); g.stroke();
          }
          g.strokeStyle = rgb(196, 164, 98, t); g.lineWidth = 1.3;                 // the tassel
          for (let k = 0; k < 7; k++) { const sd = k - 3; g.beginPath(); g.moveTo(lean, H * (0.105 - Math.abs(sd) * 0.006)); g.quadraticCurveTo(lean + sd * 2.6, H * 0.06, lean + sd * 4.6, H * (0.022 + Math.abs(sd) * 0.014)); g.stroke(); }
          g.fillStyle = rgb(150, 158, 84, t); g.beginPath(); g.ellipse(8, H * 0.5, 7, 25, 0.25, 0, 6.2832); g.fill();      // the cob, silk at its tip
          g.fillStyle = rgb(130, 82, 48, t); g.beginPath(); g.ellipse(14, H * 0.445, 3, 7, 0.4, 0, 6.2832); g.fill();
        });
      }
    }
    // the see-through texels carry the crop's own colour, or every stalk is outlined in black as it mips away
    const px = g.getImageData(0, 0, W, H).data, back = kind === "maize" ? [84, 112, 48] : [186, 150, 90], D = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4, a = px[i + 3] / 255; for (let k = 0; k < 3; k++) D[o + k] = a < 0.1 ? back[k] : px[i + k]; D[o + 3] = px[i + 3]; }
    const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
    return (T[kind] = t);
  }
  const GEO = {};
  function stripGeo(len, hgt, near) {
    const key = len + "|" + hgt + "|" + near; if (GEO[key]) return GEO[key];
    const pos = [], uv = [], nrm = [], idx = [], cards = [-0.25, 0, 0.25], N = near ? 4 : 1, M = near ? 2 : 1;
    cards.forEach(function (off, ci) {
      const a = (ci % 2 ? 1 : -1) * 0.07, ca = Math.cos(a), sa = Math.sin(a), b = pos.length / 3;
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
        const u = i / N - 0.5, x = u * len;
        pos.push(x * ca - off * sa, hgt * j / M, x * sa + off * ca); uv.push(u * len / 2.4 + ci * 0.37, j / M); nrm.push(0, 1, 0);
        if (i < N && j < M) { const q = b + j * (N + 1) + i; idx.push(q, q + 1, q + N + 2, q, q + N + 2, q + N + 1); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(idx); g.computeBoundingSphere();
    return (GEO[key] = g);
  }
  const MATS = {};
  function cropMat(kind) {
    if (MATS[kind]) return MATS[kind];
    const m = new THREE.MeshLambertMaterial({ map: cropTex(kind), alphaTest: 0.4, side: THREE.DoubleSide });
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uT = CROP_T; sh.uniforms.uTr = TR.u; sh.uniforms.uTrR = TR.r;
      sh.vertexShader = "uniform float uT; uniform sampler2D uTr; uniform vec4 uTrR; varying vec3 vCr; varying vec2 vCw;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n{ vec4 w = instanceMatrix * vec4(transformed, 1.0);\n" +
        // a breeze: the tops lean together in waves, and the wave shows as a sheen running over the field
        "  float gust = sin(uT * 1.3 + w.x * 0.11 + w.z * 0.07) * 0.5 + sin(uT * 2.1 + w.x * 0.31 - w.z * 0.13) * 0.25;\n" +
        "  float down = texture2D(uTr, (w.xz - uTrR.xy) * uTrR.z + 0.5).r, h = uv.y; vCw = w.xz; down = smoothstep(0.72, 0.95, down);\n" +
        // walked down: the stalk lies over, away from the row, and stays there
        "  float a = fract(sin(dot(floor(w.xz * 0.7), vec2(12.9898, 78.233))) * 43758.5453) * 6.2832, L = transformed.y;\n" +
        "  transformed.y = L * (1.0 - 0.9 * down) + 0.02 * down;\n" +
        "  transformed.xz += vec2(cos(a), sin(a)) * L * 0.62 * down;\n" +
        "  transformed.x += gust * 0.1 * L * h * (1.0 - down);\n" +
        "  vCr = vec3(h, down, gust * h); }");
      // a card has two backs and no front: both sides are lit as the crop's top is
      sh.fragmentShader = "varying vec3 vCr; varying vec2 vCw; uniform sampler2D uTr; uniform vec4 uTrR;\n" + sh.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);").replace("#include <map_fragment>",
        "#include <map_fragment>\n" +
        // at the edge of a trail each stalk stands or is broken, one by one, at its own height
        "{ float dn = texture2D(uTr, (vCw - uTrR.xy) * uTrR.z + 0.5).r; float st = fract(sin(floor(vMapUv.x * 46.0) * 91.7) * 4375.85);\n" +
        "  if (vCr.y < 0.97 && vCr.x > 1.08 - 0.95 * smoothstep(0.1 + 0.2 * st, 0.32 + 0.3 * st, dn)) discard; }\n" +
        // a card a pixel wide per stalk vanishes in the distance unless its cover is kept as it shrinks
        "{ vec2 tx = vMapUv * vec2(512.0, " + (kind === "maize" ? "512.0" : "256.0") + "); float lod = max(0.0, 0.5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))));\n" +
        "  diffuseColor.a *= 1.0 + lod * " + (kind === "maize" ? "0.28" : "0.42") + ";\n" +
        "  float k = mix(0.34 + 0.76 * smoothstep(0.0, " + (kind === "maize" ? "0.6" : "0.8") + ", vCr.x), 0.82, vCr.y);\n" +
        "  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(" + (kind === "maize" ? "1.55" : "1.7") + ")) * k * (1.0 + 0.16 * vCr.z); }");
    };
    m.customProgramCacheKey = function () { return "npcwar-crop2" + kind; };
    return (MATS[kind] = m);
  }
  const CROP_T = { value: 0 };

  /* ---- WALKED DOWN. One byte per 0.7 m of field: what a boot, a paw, a track
     or a body has laid flat. It is only ever added to. */
  const TR = { N: 0, W: 700, a: null, tex: null, u: { value: null }, r: { value: null }, t: 0, at: 0, dirty: false };
  function trampleInit(cx, cz) {
    const N = TR.N = CBZ.deviceClass === "phone" ? 512 : 1024;
    TR.a = new Uint8Array(N * N); TR.tex = new THREE.DataTexture(TR.a, N, N, THREE.RedFormat); TR.tex.unpackAlignment = 1;
    TR.tex.minFilter = TR.tex.magFilter = THREE.LinearFilter; TR.tex.needsUpdate = true;
    TR.u.value = TR.tex; TR.r.value = new THREE.Vector4(cx, cz, 1 / TR.W, 0);
  }
  function press(x, z, rad, k) {
    if (!TR.a) return;
    const N = TR.N, s = N / TR.W, u = (x - TR.r.value.x) * s + N / 2, v = (z - TR.r.value.y) * s + N / 2, R = Math.max(0.75, rad * s);
    if (u < R || v < R || u > N - R - 1 || v > N - R - 1) return;
    for (let j = Math.ceil(v - R - 0.5); j <= v + R - 0.5; j++) for (let i = Math.ceil(u - R - 0.5); i <= u + R - 0.5; i++) {
      const d = Math.hypot(i + 0.5 - u, j + 0.5 - v) / R; if (d >= 1) continue;
      const q = Math.round(255 * k * Math.min(1, 1.6 * (1 - d))), o = j * N + i; if (q > TR.a[o] + 6) { TR.a[o] = q; TR.dirty = true; }
    }
  }
  function frame(dt) {
    CROP_T.value += dt || 0;
    if (!TILES.length) return;
    const cam = CBZ.camera.position;
    for (const t of TILES) { const n = Math.hypot(cam.x - t.x, cam.z - t.z) < CELL * 0.71 + 45; if (n !== t.near) { t.near = n; t.mesh.geometry = n ? t.gN : t.gF; } }
    TR.t += dt || 0; if (TR.t < 0.2 || typeof men === "undefined") return; TR.t = 0;
    for (let i = 0; i < men.length; i++) {
      const m = men[i]; if (!m || !m.pos || m.air) continue;
      if (m._trX !== undefined && Math.abs(m.pos.x - m._trX) + Math.abs(m.pos.z - m._trZ) < 0.3) continue;
      m._trX = m.pos.x; m._trZ = m.pos.z;
      press(m.pos.x, m.pos.z, m.vehicle ? 2.2 : m.beast ? Math.max(0.8, (m.rad || 0.6) * 1.5) : 0.6, m.vehicle || m.beast ? 1 : 0.8);
    }
    for (let i = 0; i < corpses.length; i++) { const c = corpses[i], p = c && c.group && c.group.position; if (!p || c._trD) continue; if ((c._trN = (c._trN || 0) + 1) > 12) c._trD = true; press(p.x, p.z, c.beast ? Math.max(1.1, (c.rad || 0.6) * 1.9) : 1.2, 1); }
    // the men the crowd draws, a slice of the ledger at a time
    if (typeof STORE !== "undefined" && STORE && STORE.rows) { const C = STORE.cols, n = STORE.rows, m = Math.min(n, 3000); for (let k = 0; k < m; k++) { const i = TR.at = (TR.at + 1) % n; if (C.life[i] && C.life[i] !== 3 && C.tier[i]) press(C.x[i], C.z[i], 0.6, 0.8); } }
    if (TR.dirty) { TR.dirty = false; TR.tex.needsUpdate = true; }
  }

  /* ---- the parcels in the fighting window ---- */
  function build(ctx) {
    const g = ctx.groundAt, cx = ctx.cx, cz = ctx.cz;
    const D = CBZ.battleDress, GR = CBZ.battleGround, K = CBZ.vegetationKit;
    const c = Math.cos(PARCEL.ang), s = Math.sin(PARCEL.ang);
    // parcel-local (a, b) -> world
    const W = function (a, b) { return [cx + a * c - b * s, cz + a * s + b * c]; };
    const keep = function (x, z, pad) {
      for (let i = 0; i < ctx.keepOut.length; i++) {
        const k = ctx.keepOut[i];
        if (Math.abs(x - k.x) < k.hx + pad && Math.abs(z - k.z) < k.hz + pad) return true;
      }
      return false;
    };
    const REACH = 420, CROPS = 340;
    const iMin = Math.floor(-REACH / PARCEL.w), iMax = Math.ceil(REACH / PARCEL.w);
    const jMin = Math.floor(-REACH / PARCEL.d), jMax = Math.ceil(REACH / PARCEL.d);
    // the grid lines are PUSHED (erg.js parcelEdge): parcel (i, j) runs from
    // EA(i) to EA(i + 1) along a and EB(j) to EB(j + 1) along b
    const EA = function (i) { return parcelEdge(i, 0); }, EB = function (j) { return parcelEdge(j, 1); };
    /* 1. THE BOUNDARIES FIRST: banks are part of the ground, so they go in
       before anything is seated on it. Each parcel owns its west and south
       edge; the kind of edge is the hash of the edge. */
    const hedgeRuns = [];
    for (let i = iMin; i <= iMax; i++) for (let j = jMin; j <= jMax; j++) {
      for (const side of [0, 1]) {
        // side 0: the edge at a = EA(i) running along b; side 1: b = EB(j) running along a
        const a0 = EA(i), b0 = EB(j);
        const L = side ? EA(i + 1) - EA(i) : EB(j + 1) - EB(j);
        const kindR = h01(i * 2 + side, j, 601);
        if (kindR > 0.72) continue;                              // an open edge: just the turn of the plough
        const hedge = kindR < 0.47;
        // a gateway somewhere along it
        const gate = 8 + h01(i, j * 2 + side, 603) * (L - 16);
        const segs = [[0, gate - 2.6], [gate + 2.6, L]];
        segs.forEach(function (sg) {
          if (sg[1] - sg[0] < 3) return;
          const A = side ? W(a0 + sg[0], b0) : W(a0, b0 + sg[0]);
          const B = side ? W(a0 + sg[1], b0) : W(a0, b0 + sg[1]);
          const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
          if (Math.abs(mx - cx) > REACH || Math.abs(mz - cz) > REACH) return;
          if (hedge) {
            GR.berm(A[0], A[1], B[0], B[1], 0.85, 1.7);
            hedgeRuns.push({ A: A, B: B });
          } else hedgeRuns.push({ A: A, B: B, wall: true });
        });
      }
    }
    /* 2. the hedges on their banks, the walls, as cover */
    const thick = [], oaks = [];
    hedgeRuns.forEach(function (r, ri) {
      const dx = r.B[0] - r.A[0], dz = r.B[1] - r.A[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
      const yaw = Math.atan2(-uz, ux);                         // local +x along the run
      const midClear = !keep((r.A[0] + r.B[0]) / 2, (r.A[1] + r.B[1]) / 2, 2);
      if (r.wall) {
        const n = Math.floor(L / 3);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) * 3;
          const x = r.A[0] + ux * t, z = r.A[1] + uz * t;
          if (keep(x, z, 1)) continue;
          D.place("drywall", x, z, yaw + (h01(ri, k, 605) - 0.5) * 0.02);
          F.walls++;
        }
        return;
      }
      if (!midClear && L < 20) return;
      // the bank + hedge as cover: one collider per ~6 m, 2 m high (bank and growth)
      for (let t = 0; t < L - 1; t += 6) {
        const tl = Math.min(6, L - t), x = r.A[0] + ux * (t + tl / 2), z = r.A[1] + uz * (t + tl / 2);
        if (keep(x, z, 1)) continue;
        // a turned erg (erg.js FOLD): the bank was turned, so is its cover
        foldEmit(x, z, tl / 2, function (hx, hz, sg) {
          CBZ.battleCover.add({ kind: "hedge", x: hx, z: hz, yaw: foldYaw(yaw, sg), hw: tl / 2, hd: 0.9, h: 2.0, hp: 600, rubbleH: 0.9 });
          F.hedges++;
        });
      }
      for (let t = 1.2; t < L - 1; t += 2.6) {
        const x = r.A[0] + ux * t + (h01(ri, t * 10, 607) - 0.5) * 0.6, z = r.A[1] + uz * t + (h01(ri, t * 10, 609) - 0.5) * 0.6;
        if (keep(x, z, 0)) continue;
        foldEmit(x, z, 0, function (hx, hz, sg) {
          thick.push({ x: hx, z: hz, y: g(hx, hz), s: 0.5 + h01(ri, t * 10, 611) * 0.3, yaw: foldYaw(h01(ri, t * 7, 613) * 6.28, sg) });
          if (h01(ri, t * 3, 615) < 0.035) oaks.push({ x: hx, z: hz, y: g(hx, hz), s: 0.75 + h01(ri, t, 617) * 0.35 });
        });
      }
    });
    const GL = !!(CBZ.renderer || (CBZ.micro && CBZ.micro.renderer)) && typeof document !== "undefined";
    if (K && GL) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), e = new THREE.Euler();
      const pool = function (kind, items, mat, place, name, colour) {
        const v = K.variantCount ? K.variantCount(kind) : 1;
        for (let vi = 0; vi < v; vi++) {
          const its = items.filter(function (it) { return (K.variantAt ? K.variantAt(it.x, it.z, kind) : 0) === vi; });
          if (!its.length) continue;
          const mesh = new THREE.InstancedMesh(K.geometry(kind, vi), mat, its.length);
          const col = new Float32Array(its.length * 3);
          its.forEach(function (it, i) {
            place(it, m4); mesh.setMatrixAt(i, m4);
            const cc = colour(it); col[i * 3] = cc[0]; col[i * 3 + 1] = cc[1]; col[i * 3 + 2] = cc[2];
          });
          mesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
          mesh.instanceMatrix.needsUpdate = true;
          mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
          const dm = K.depthMaterial ? K.depthMaterial(kind) : null; if (dm) mesh.customDepthMaterial = dm;
          mesh.userData.dynamic = true; mesh.name = name + vi;
          CBZ.scene.add(mesh);
        }
      };
      pool("thicket", thick, K.material("thicket"), function (it, M) {
        e.set(0, it.yaw, 0); q.setFromEuler(e);
        return M.compose(p.set(it.x, it.y - 0.15, it.z), q, sc.set(it.s, it.s * 0.75, it.s));
      }, "hedge-", function (it) { const j = h01(it.x * 3, it.z * 3, 619); return [0.26 + j * 0.1, 0.27 + j * 0.07, 0.14]; });
      if (oaks.length) {
        const trunks = new THREE.InstancedMesh(K.geometry("mature-wood"), K.material("mature-wood"), oaks.length);
        oaks.forEach(function (o, i) {
          e.set(0, h01(o.x, o.z, 621) * 6.28, 0); q.setFromEuler(e);
          trunks.setMatrixAt(i, m4.compose(p.set(o.x, o.y - 0.3 * o.s, o.z), q, sc.set(o.s, o.s * 0.74, o.s)));
          CBZ.battleCover.add({ kind: "tree", x: o.x, z: o.z, hw: 0.36 * o.s, hd: 0.36 * o.s, h: 9, hp: 400, gy: o.y });
        });
        trunks.instanceMatrix.needsUpdate = true; trunks.castShadow = true; trunks.receiveShadow = true; trunks.frustumCulled = false;
        trunks.userData.dynamic = true; trunks.name = "hedge-oaks";
        CBZ.scene.add(trunks);
        // a hedgerow oak has had the light to itself: a short bole and a crown nearly down to the hedge
        pool("mature-crown", oaks, K.material("mature-crown"), function (o, M) {
          e.set(0, h01(o.x, o.z, 623) * 6.28, 0); q.setFromEuler(e);
          return M.compose(p.set(o.x, o.y + 5.2 * o.s, o.z), q, sc.set(o.s * 1.2, o.s * 0.98, o.s * 1.2));
        }, "hedge-oak-crown-", function (o) { const j = h01(o.x * 3, o.z * 3, 621); return [0.3 + j * 0.12, 0.285 + j * 0.07, 0.17]; });
      }
    }
    /* 3. the crops and the bales, parcel by parcel */
    const wheat = [], maize = [];
    for (let i = iMin; i <= iMax; i++) for (let j = jMin; j <= jMax; j++) {
      const PA0 = EA(i), PA1 = EA(i + 1), PB0 = EB(j), PB1 = EB(j + 1), PW = PA1 - PA0, PD = PB1 - PB0;
      const P = parcelAt.apply(null, W((PA0 + PA1) / 2, (PB0 + PB1) / 2));
      const ctr = W((PA0 + PA1) / 2, (PB0 + PB1) / 2);
      if (Math.abs(ctr[0] - cx) > CROPS + 60 || Math.abs(ctr[1] - cz) > CROPS + 60) continue;
      // rows === 0: the rows are lines of constant a (they run along b), as
      // the shader draws them (rc = loc.x); rows === 1: they run along a
      const rows0 = P.rows === 0;
      const dir = rows0 ? [-s, c] : [c, s];
      const yaw = Math.atan2(-dir[1], dir[0]);
      if (P.type === CROP.wheat || P.type === CROP.maize) {
        const sp = 0.76, strip = P.type === CROP.wheat ? 4 : 3;
        const LA = rows0 ? PW : PD, LB = rows0 ? PD : PW;
        for (let r = sp * 4; r < LA - 3; r += sp) for (let t = 1.6 + strip / 2 + h01(Math.round(r * 9), i * 31 + j, 653) * strip * 0.8; t < LB - 3.2; t += strip) {
          const a = PA0 + (rows0 ? r : t), b = PB0 + (rows0 ? t : r);
          const w = W(a, b);
          if (Math.abs(w[0] - cx) > CROPS || Math.abs(w[1] - cz) > CROPS) continue;
          const into = P.type === CROP.wheat ? wheat : maize;
          foldEmit(w[0], w[1], 0, function (wx, wz, sg) { into.push({ x: wx, z: wz, yaw: foldYaw(yaw, sg) }); });
        }
      } else if (P.type === CROP.stubble) {
        /* THE BALES LIE WHERE THE BALER DROPPED THEM: in rows along the
           direction it worked the field (the parcel's own row axis), a
           bale every 14-24 m along each pass, the passes 18-26 m apart, and
           every bale lying with its axis ACROSS the row the way it comes
           out of the chamber. They used to be scattered at random over the
           stubble, which no field has ever looked like. */
        const LA = rows0 ? PW : PD, LB = rows0 ? PD : PW;
        const passGap = 18 + h01(i, j, 631) * 8;
        for (let pass = passGap * 0.6; pass < LB - 6; pass += passGap) {
          const step = 14 + h01(i, j * 7 + Math.round(pass), 633) * 10;
          for (let r = 8 + h01(i * 3 + Math.round(pass), j, 635) * step; r < LA - 8; r += step) {
            const a = PA0 + (rows0 ? r : pass), b = PB0 + (rows0 ? pass : r);
            const w = W(a, b);
            if (keep(w[0], w[1], 2) || !D.free(w[0], w[1], 1.2)) continue;
            D.claim(w[0], w[1], 1.1);
            D.place("bale", w[0], w[1], yaw + Math.PI / 2 + (h01(i, Math.round(r), 637) - 0.5) * 0.3);
            F.bales++;
          }
        }
      }
    }
    const stripPool = function (items, kind, len, hgt) {
      if (!items.length || !GL) return;
      const cells = new Map();
      items.forEach(function (it) { const k = Math.floor(it.x / CELL) + "," + Math.floor(it.z / CELL); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(it); });
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
      cells.forEach(function (list) {
        const gN = stripGeo(len, hgt, true), gF = stripGeo(len, hgt, false), mesh = new THREE.InstancedMesh(gF, cropMat(kind), list.length);
        list.forEach(function (it, i) {
          q.setFromAxisAngle(up, it.yaw + (h01(it.x * 7, it.z * 7, 649) < 0.5 ? Math.PI : 0));
          const k = 0.86 + h01(it.x * 9, it.z * 9, 643) * 0.24;
          mesh.setMatrixAt(i, m4.compose(p.set(it.x, g(it.x, it.z) - 0.04, it.z), q, sc.set(1.06, k, 1)));
          // ripe in one corner, green in another: tone runs over the field in drifts
          const d = Math.sin(it.x * 0.043 + 1.7) * Math.sin(it.z * 0.051) * 0.09, t = 0.96 + h01(it.x * 5, it.z * 5, 651) * 0.08; mesh.setColorAt(i, col.setRGB(t + d, t + d * 0.7, t + d * 0.2));
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = kind === "maize"; mesh.receiveShadow = true; mesh.userData.dynamic = true; mesh.name = "crop-" + kind;
        const c = mesh.boundingSphere.center; TILES.push({ mesh: mesh, x: c.x, z: c.z, gN: gN, gF: gF, near: false });
        CBZ.scene.add(mesh);
      });
    };
    if (GL) trampleInit(cx, cz);
    stripPool(wheat, "wheat", 4, 0.8); F.wheat = wheat.length;
    stripPool(maize, "maize", 3, 2.3); F.maize = maize.length;
    return F;
  }
  CBZ.npcwar.onBoot(function () {
    if (CBZ.micro && CBZ.micro.onFrame) CBZ.micro.onFrame(frame);
  });
  return { build: build, press: press, stats: function () { return Object.assign({}, F); } };
})();
