"use strict";
/* src/battle/arenas/woods.js — NPC War: THE WOOD, and the trees of the snow.

   FOREST is a real wood, not trees scattered on grass. It is built in the
   storeys a temperate wood actually has:

     CANOPY     mature broadleaf (the kit's mature-wood bole under a mature
                crown, 16-32 m) with conifer patches (spruce bole and spire),
                on a jittered lattice thinned by stand density, so the trees
                stand in groups with gaps instead of on a grid.
     UNDERSTORY saplings (subcanopy) where light gets in, holly/hazel
                thicket in clumps, bracken (a fern of real fronds) on the
                floor between them.
     DEADFALL   fallen trunks with their bark and their torn-up root plates,
                and mossy boulders: the wood's real low cover.
     FLOOR      leaf litter, moss, twigs and fallen leaves in the ground
                shader, DAPPLED by a canopy map this file paints from the
                crowns it placed (shade under crowns, sun flecks through).

   Every bole is a collider and a cover point set (a man behind a beech is
   behind a beech), every log is cover, and a bole a bomb beats falls: its
   crown and trunk instances are put away and a log lies where it was,
   pointing away from the blast. Glades and the two start clearings are
   kept open, and a forestry ride (a straight 6 m track) crosses the wood so
   a vehicle has a way through.

   Everything is instanced and chunked: 4 x 4 chunks over the stand, each its
   own InstancedMesh per part with a bounding sphere of its own, so the
   camera culls the wood by the chunk. The outer belt (beyond the fighting
   ground, to the skin's edge) is the same trees, thinner, without colliders
   and without shadows: the horizon is a wood, not a cut-out.

   SNOW wears spruce groves on the flanks and in no-man's land (frosted
   spires), granite with drifts in the lee of it.

   PUBLIC  CBZ.battleWoods = { forest(ctx), snow(ctx), stats() } */

CBZ.battleWoods = (function () {
  const W = { trees: 0, under: 0, ferns: 0, logs: 0, belt: 0, felled: 0, chunks: 0 };
  function h01(a, b, s) {
    let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(s | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  const KIT = function () { return CBZ.vegetationKit || null; };

  /* PAINTED FOLIAGE. A frond and a spruce bough are painted once on a canvas (a stem,
     its side shoots, every leaflet and needle a stroke) and worn, alpha tested, by a few
     bent strips. (The fern was a comb of bare green triangles, and from a man's height it
     read as folded paper.) */
  function canvas(w, h) { if (typeof document === "undefined") return null; const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function texOf(c) { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
  let rs = 1; const rn = function () { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  function css(r, g, b) { return "rgb(" + (r | 0) + "," + (g | 0) + "," + (b | 0) + ")"; }
  // under the cutoff, so far mips keep their body and their colour, not black fringes
  function bleed(x, w, h, col) { x.globalCompositeOperation = "destination-over"; x.fillStyle = col; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "source-over"; }
  function fernTex() {
    const W0 = 256, H0 = 512, c = canvas(W0, H0); if (!c) return null; const x = c.getContext("2d"); rs = 77; x.lineCap = "round";
    // stem at the top of the picture (v = 1 is the root)
    const N = 25;
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1), y = 18 + u * (H0 - 40), L = W0 * 0.47 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.82)), 0.8) * (0.92 + rn() * 0.12);
      for (const sg of [-1, 1]) {
        const an = 0.28 + 0.35 * u, ex = W0 / 2 + sg * L * Math.cos(an), ey = y + L * Math.sin(an), n = Math.max(4, Math.round(L / 7));
        x.strokeStyle = css(74, 88, 40); x.lineWidth = 1.6; x.beginPath(); x.moveTo(W0 / 2, y); x.lineTo(ex, ey); x.stroke();
        for (let q = 0; q <= n; q++) {
          const v = q / n, px = W0 / 2 + (ex - W0 / 2) * v, py = y + (ey - y) * v, ll = (1 - v * 0.75) * 9 + 2, t = 0.8 + rn() * 0.35 + v * 0.12;
          for (const s2 of [-1, 1]) {
            const a = Math.atan2(ey - y, ex - W0 / 2) + s2 * 1.05;
            x.fillStyle = css(72 * t, 98 * t, 38 * t); x.beginPath(); x.ellipse(px + Math.cos(a) * ll * 0.5, py + Math.sin(a) * ll * 0.5, ll * 0.62, 2.7, a, 0, 6.3); x.fill();
          }
        }
      }
    }
    x.strokeStyle = css(96, 92, 48); x.lineWidth = 4; x.beginPath(); x.moveTo(W0 / 2, 0); x.lineTo(W0 / 2, H0 - 14); x.stroke();
    const d = x.getImageData(0, 0, W0, H0), a = d.data; for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 8) { a[i] = 64; a[i + 1] = 84; a[i + 2] = 36; a[i + 3] = 1; } x.putImageData(d, 0, 0);
    return texOf(c);
  }
  /* two boughs side by side: bare, and under snow. Root at the top, tip at the bottom;
     a strip of solid dark needle colour down the left edge for the heart of the tree */
  function boughTex() {
    const W0 = 512, H0 = 512, c = canvas(W0, H0); if (!c) return null; const x = c.getContext("2d"); x.lineCap = "round";
    for (let half = 0; half < 2; half++) {
      rs = 991; const ox = half * 256 + 136, shoots = [];
      x.save(); x.beginPath(); x.rect(half * 256 + 16, 0, 238, H0); x.clip();
      for (let k = 0; k < 17; k++) { const u = k / 16; for (const sg of [-1, 1]) { const L = 116 * (0.42 + 0.58 * Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.9))) * (0.8 + rn() * 0.3), an = 0.75 + 0.2 * u + (rn() - 0.5) * 0.2, y = 8 + u * (H0 - 66); shoots.push([ox, y, ox + sg * L * Math.cos(an), Math.min(H0 - 6, y + L * Math.sin(an))]); } }
      shoots.push([ox, 0, ox, H0 - 10]);
      for (const S of shoots) {
        const dx = S[2] - S[0], dy = S[3] - S[1], len = Math.hypot(dx, dy), a0 = Math.atan2(dy, dx), n = Math.round(len / 1.7);
        x.strokeStyle = css(58, 44, 30); x.lineWidth = 2.6; x.beginPath(); x.moveTo(S[0], S[1]); x.lineTo(S[2], S[3]); x.stroke();
        for (let q = 0; q < n; q++) {
          const v = q / n, px = S[0] + dx * v, py = S[1] + dy * v, sd = q & 1 ? 1 : -1, a = a0 + sd * (0.55 + rn() * 0.5), l = (13 + rn() * 7) * (1 - v * 0.35), t = 0.62 + rn() * 0.5 + v * 0.35;
          x.strokeStyle = css(40 * t, 62 * t, 36 * t); x.lineWidth = 1.7; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
        }
      }
      if (half) for (const S of shoots) {                 // the snow lies along the shoots in lumps, and slides off their tips
        const dx = S[2] - S[0], dy = S[3] - S[1], n = 11;
        for (let q = 0; q < n; q++) { const v = 0.05 + q / n * 0.83; if (rn() < 0.16) continue; const r = (5.5 + rn() * 6.5) * (1 - v * 0.35), t = 0.9 + rn() * 0.1;
          x.fillStyle = css(206 * t, 217 * t, 230 * t); x.beginPath(); x.ellipse(S[0] + dx * v + (rn() - 0.5) * 5, S[1] + dy * v + (rn() - 0.5) * 5, r * 1.25, r * 0.8, Math.atan2(dy, dx), 0, 6.3); x.fill(); }
      }
      x.restore();
    }
    const d = x.getImageData(0, 0, W0, H0), a = d.data; for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 8) { const sn = (i / 4 % W0) >= 256; a[i] = sn ? 92 : 34; a[i + 1] = sn ? 106 : 50; a[i + 2] = sn ? 104 : 30; a[i + 3] = 1; } x.putImageData(d, 0, 0);
    x.fillStyle = css(22, 32, 20); x.fillRect(0, 0, 12, H0); x.fillRect(256, 0, 12, H0);
    return texOf(c);
  }
  // a bent strip, seen from both sides, lit by the normals it is given
  function Strips() { this.p = []; this.n = []; this.u = []; this.c = []; }
  Strips.prototype.quad = function (a, b, c, d, ua, ub, uc, ud, na, nb, sh) {      // a b (near edge) d c (far edge)
    const tri = [[a, ua, na], [b, ub, na], [c, uc, nb], [a, ua, na], [c, uc, nb], [d, ud, nb]];
    for (const o of [[0, 1, 2, 3, 4, 5], [2, 1, 0, 5, 4, 3]]) for (const i of o) { const t = tri[i]; this.p.push(t[0][0], t[0][1], t[0][2]); this.u.push(t[1][0], t[1][1]); this.n.push(t[2][0], t[2][1], t[2][2]); this.c.push(sh, sh, sh); }
  };
  Strips.prototype.geo = function () {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g;
  };
  let fernG = null;
  function fernGeo() {
    if (fernG) return fernG;
    const S = new Strips(), N = 9, SEG = 3;
    for (let f = 0; f < N; f++) {
      const yaw = f / N * 6.283 + h01(f, 1, 5) * 0.5, len = 0.85 + h01(f, 2, 5) * 0.5, lift = 0.75 + h01(f, 3, 5) * 0.6, w = 0.2 + 0.07 * h01(f, 4, 5), dx = Math.cos(yaw), dz = Math.sin(yaw);
      let r = 0, y = 0;
      for (let q = 0; q < SEG; q++) {
        const u = (q + 0.5) / SEG, an = lift - 1.75 * u * u, r1 = r + Math.cos(an) * len / SEG, y1 = y + Math.sin(an) * len / SEG, V = function (R, Y, sg) { return [dx * R - dz * sg * w, Y - w * 0.22, dz * R + dx * sg * w]; };
        const n0 = [dx * 0.25, 0.95, dz * 0.25], v0 = 1 - q / SEG, v1 = 1 - (q + 1) / SEG, sh = 0.62 + 0.38 * u;
        const m0 = [dx * r, y, dz * r], m1 = [dx * r1, y1, dz * r1];
        S.quad(V(r, y, -1), m0, m1, V(r1, y1, -1), [0, v0], [0.5, v0], [0.5, v1], [0, v1], n0, n0, sh);      // folded a little along its stem
        S.quad(m0, V(r, y, 1), V(r1, y1, 1), m1, [0.5, v0], [1, v0], [1, v1], [0.5, v1], n0, n0, sh * 0.93);
        r = r1; y = y1;
      }
    }
    return (fernG = S.geo());
  }
  /* THE SPRUCE, 24 m at scale 1: whorls of boughs that leave the stem level, sag under
     their own weight (and their snow) and turn up at the tip, long at the skirt and short
     at the leader, each whorl turned from the last, no two boughs the same length. */
  const spruceG = {};
  function spruceGeo(v, snow, mid) {
    const key = v + (snow ? "s" : "g") + (mid ? "m" : ""); if (spruceG[key]) return spruceG[key];
    const S = new Strips(), H = 24, L = mid ? 15 : 26, U0 = snow ? 0.5 : 0, uv = function (a, b) { return [U0 + 0.035 + a * 0.46, 1 - b]; }, R0 = 3.5 + v * 0.35;
    let az = v * 1.7;
    for (let l = 0; l < L; l++) {
      const t = l / (L - 1), y = 1.1 + (H - 1.9) * Math.pow(t, 0.92), R = (R0 * Math.pow(1 - t, 0.82) + 0.28) * (0.9 + 0.2 * h01(l, v, 21)), n = mid ? (t < 0.7 ? 6 : 4) : t < 0.35 ? 8 : t < 0.75 ? 7 : 5;
      az += 0.9;
      for (let k = 0; k < n; k++) {
        const a = az + k / n * 6.283 + (h01(l, k, 23 + v) - 0.5) * 0.45, rr = R * (0.72 + 0.42 * h01(k, l, 25 + v)), w = Math.max(0.24, rr * (mid ? 0.66 : 0.5)), dx = Math.cos(a), dz = Math.sin(a);
        const sag = (0.3 + 0.3 * (1 - t)) * (snow ? 1.2 : 1) * (0.8 + 0.4 * h01(k, l, 27)), yk = y + (h01(l, k, 29) - 0.5) * 0.5, seg = mid ? 1 : 2, up = 0.4 + 0.25 * t;
        const P = function (q, sg) { const yy = yk - rr * sag * (q < 1 ? q * 1.25 : 1); return [dx * rr * q - dz * sg * w * (0.55 + 0.45 * q), yy - w * 0.62 * Math.abs(sg), dz * rr * q + dx * sg * w * (0.55 + 0.45 * q)]; };
        const nr = function (q) { const c = 0.5 + 0.25 * q, m = Math.hypot(c, up + 0.35); return [dx * c / m, (up + 0.35) / m, dz * c / m]; };
        for (let q = 0; q < seg; q++) {
          const q0 = q / seg, q1 = (q + 1) / seg, sh = (0.5 + 0.5 * (q0 + q1) / 2) * (0.78 + 0.22 * t);
          S.quad(P(q0, -1), P(q0, 0), P(q1, 0), P(q1, -1), uv(0, q0), uv(0.5, q0), uv(0.5, q1), uv(0, q1), nr(q0), nr(q1), sh);
          S.quad(P(q0, 0), P(q0, 1), P(q1, 1), P(q1, 0), uv(0.5, q0), uv(1, q0), uv(1, q1), uv(0.5, q1), nr(q0), nr(q1), sh * 0.92);
        }
      }
    }
    // the dark heart, so the sky does not show through the middle of it
    const C = mid ? 4 : 6; for (let k = 0; k < C; k++) { const a = k / C * 6.283, b = (k + 1) / C * 6.283, r = R0 * 0.17, u = [U0 + 0.01, 0.5], A = [Math.cos(a) * r, 1.6, Math.sin(a) * r], B = [Math.cos(b) * r, 1.6, Math.sin(b) * r], T = [0, H - 1.2, 0], nn = [Math.cos((a + b) / 2), 0.2, Math.sin((a + b) / 2)]; S.quad(A, B, T, T, u, u, u, u, nn, nn, 0.8); }
    return (spruceG[key] = S.geo());
  }

  /* ---- chunked instance pools ---------------------------------------- */
  function Chunks(cx, cz, half, n) {
    this.cx = cx; this.cz = cz; this.half = half; this.n = n; this.size = half * 2 / n;
    this.parts = {};
  }
  Chunks.prototype.key = function (x, z) {
    const i = Math.max(0, Math.min(this.n - 1, Math.floor((x - this.cx + this.half) / this.size)));
    const j = Math.max(0, Math.min(this.n - 1, Math.floor((z - this.cz + this.half) / this.size)));
    return j * this.n + i;
  };
  Chunks.prototype.add = function (part, geoKey, x, z, m4, color) {
    const k = part + "|" + geoKey + "|" + this.key(x, z);
    let P = this.parts[k];
    if (!P) P = this.parts[k] = { part: part, geoKey: geoKey, ck: this.key(x, z), mats: [], cols: [], mesh: null };
    P.mats.push(m4.clone());
    P.cols.push(color ? color : null);
    return { P: P, i: P.mats.length - 1 };
  };
  Chunks.prototype.build = function (geoOf, matOf, opts) {
    opts = opts || {};
    const self = this;
    Object.keys(this.parts).forEach(function (k) {
      const P = self.parts[k];
      const base = geoOf(P.part, P.geoKey);
      if (!base) return;
      const far = geoOf(P.part, P.geoKey, true);
      // a view of the shared geometry with this chunk's own bounds, so the
      // frustum culls the chunk (the GPU buffers are the same objects)
      const view = function (b) { const g = new THREE.BufferGeometry(); for (const a in b.attributes) g.setAttribute(a, b.attributes[a]); if (b.index) g.setIndex(b.index); return g; };
      const g = view(base), gf = far && far !== base ? view(far) : g;
      const ci = P.ck % self.n, cj = (P.ck / self.n) | 0;
      const ccx = self.cx - self.half + (ci + 0.5) * self.size, ccz = self.cz - self.half + (cj + 0.5) * self.size;
      let ymin = Infinity, ymax = -Infinity;
      const e = P.mats[0].elements;
      for (let i = 0; i < P.mats.length; i++) { const y = P.mats[i].elements[13]; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
      void e;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(ccx, (ymin + ymax) / 2 + 10, ccz), self.size * 0.75 + 30 + (ymax - ymin) / 2);
      gf.boundingSphere = g.boundingSphere;
      const mesh = new THREE.InstancedMesh(g, matOf(P.part, P.geoKey), P.mats.length);
      const hasCol = P.cols[0] != null;
      const cols = hasCol ? new Float32Array(P.mats.length * 3) : null;
      for (let i = 0; i < P.mats.length; i++) {
        mesh.setMatrixAt(i, P.mats[i]);
        if (hasCol) { const c = P.cols[i]; cols[i * 3] = c[0]; cols[i * 3 + 1] = c[1]; cols[i * 3 + 2] = c[2]; }
      }
      if (hasCol) mesh.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = true;
      mesh.castShadow = opts.shadows !== false && P.part !== "fern";
      if (mesh.castShadow && /crown|under|thicket/.test(P.part)) {
        const dm = KIT() && KIT().depthMaterial ? KIT().depthMaterial("mature-crown") : null;
        if (dm) mesh.customDepthMaterial = dm;
      }
      mesh.receiveShadow = true;
      mesh.userData.dynamic = true;
      mesh.name = (opts.name || "woods") + "-" + P.part;
      CBZ.scene.add(mesh);
      P.mesh = mesh;
      LOD.push({ mesh: mesh, near: g, far: gf, part: P.part, x: ccx, z: ccz, h: self.size / 2, sh: mesh.castShadow });
      W.chunks++;
    });
    lod(0);
  };
  /* WHAT IS FAR IS SIMPLER, AND WHAT CANNOT BE SEEN IS NOT DRAWN: by the chunk's nearest
     edge to the lens. The wood was 12.9 million triangles a frame, every fern of it. */
  const LOD = []; let lodT = 0, lodX = 1e9, lodZ = 0;
  function lod(dt) {
    if (!LOD.length || !CBZ.camera) return;
    const c = CBZ.camera.position; lodT -= dt;
    if (lodT > 0 && Math.abs(c.x - lodX) + Math.abs(c.z - lodZ) < 6) return;       // (a cut is answered on the frame it happens)
    lodT = 0.4; lodX = c.x; lodZ = c.z;
    for (let i = 0; i < LOD.length; i++) {
      const L = LOD[i], d = Math.hypot(Math.max(0, Math.abs(c.x - L.x) - L.h), Math.max(0, Math.abs(c.z - L.z) - L.h), c.y > 60 ? c.y * 0.5 : 0);
      L.mesh.visible = L.part === "fern" ? d < 48 : L.part === "under" || L.part === "thicket" ? d < 230 : true;
      const g = d < (L.part === "spire" ? 45 : 22) ? L.near : L.far; if (L.mesh.geometry !== g) L.mesh.geometry = g;
      if (L.sh) L.mesh.castShadow = d < 95;
    }
  }
  const ZERO = function () { return new THREE.Matrix4().makeScale(0, 0, 0); };
  function hide(h) {
    if (!h || !h.P.mesh) return;
    h.P.mesh.setMatrixAt(h.i, ZERO());
    h.P.mesh.instanceMatrix.needsUpdate = true;
  }

  function geoOf(part, key, mid) {
    const K = KIT();
    if (part === "fern") return fernGeo();
    if (part === "spire" || part === "snowspire") return spruceGeo(key | 0, part === "snowspire", mid);
    if (!K) return null;
    const kind = part === "trunk" ? "mature-wood" : part === "ctrunk" ? "conifer-wood" : part === "crown" ? "mature-crown" : part === "under" ? "subcanopy" : "thicket";
    return mid && K.midGeometry ? K.midGeometry(kind, key | 0) : K.geometry(kind, key | 0);
  }
  let fernMat = null, boughMat = null;
  function matOf(part) {
    const K = KIT();
    if (part === "fern") return fernMat || (fernMat = new THREE.MeshLambertMaterial({ map: fernTex(), alphaTest: 0.4, vertexColors: true }));
    if (part === "spire" || part === "snowspire") return boughMat || (boughMat = new THREE.MeshLambertMaterial({ map: boughTex(), alphaTest: 0.4, vertexColors: true }));
    if (part === "trunk" || part === "ctrunk") return K.material("mature-wood");
    return K.material("mature-crown");
  }

  /* ---- ONE TREE ---------------------------------------------------------- */
  const _m = { m: null, p: null, q: null, s: null, e: null };
  function M4(x, y, z, yaw, sx, sy, sz, lean) {
    if (!_m.m) { _m.m = new THREE.Matrix4(); _m.p = new THREE.Vector3(); _m.q = new THREE.Quaternion(); _m.s = new THREE.Vector3(); _m.e = new THREE.Euler(); }
    _m.e.set(lean || 0, yaw, (lean || 0) * 0.5);
    _m.q.setFromEuler(_m.e);
    return _m.m.compose(_m.p.set(x, y, z), _m.q, _m.s.set(sx, sy, sz));
  }
  function foliage(x, z, conifer, j) {
    // one ramp of greens, varied by stand and by tree
    const s = vn2(x * 0.01, z * 0.01, 301);
    // (olive, not emerald: a beech leaf is as much red as green, and the sun does the rest)
    if (conifer) return [0.8 + j * 0.3, 0.84 + s * 0.14 + j * 0.2, 0.78 + j * 0.2];
    return [0.285 + s * 0.1 + j * 0.1, 0.262 + s * 0.05 + j * 0.05, 0.17 + j * 0.05];
  }
  function tree(CH, g, x, z, sc, conifer, ctx, o) {
    const K = KIT();
    const y = g(x, z);
    const yaw = h01(x * 7, z * 7, 401) * 6.28, lean = (h01(x * 3, z * 3, 403) - 0.5) * 0.06;
    const v = K.variantAt ? K.variantAt(x, z, conifer ? "conifer-spire" : "mature-crown") : 0;
    const j = h01(x * 5, z * 5, 405);
    const trunk = CH.add(conifer ? "ctrunk" : "trunk", 0, x, z, M4(x, y - 0.3 * sc, z, yaw, sc * (conifer ? 0.62 : 1), sc * (conifer ? 0.82 : 1), sc * (conifer ? 0.62 : 1), lean), conifer ? [0.42, 0.34, 0.27] : [0.5 + j * 0.14, 0.47 + j * 0.12, 0.41 + j * 0.1]);
    let crown;
    if (conifer) {
      crown = CH.add(o && o.frost ? "snowspire" : "spire", v, x, z, M4(x, y - 0.3 * sc, z, yaw, sc * (0.88 + 0.3 * h01(x, z, 413)), sc, sc * (0.88 + 0.3 * h01(z, x, 413)), lean), (o && o.frost) ? [0.95, 0.97, 1] : foliage(x, z, true, j));
    } else {
      const folR = sc * (0.96 + h01(x, z, 407) * 0.22), folH = sc * (1.12 + h01(x, z, 409) * 0.2);       // (down over its own limbs: it stood on top of them, and every limb was a bare bone)
      crown = CH.add("crown", v, x, z, M4(x, y + 9.4 * sc, z, yaw, folR, folH, folR, lean), foliage(x, z, false, j));
    }
    W.trees++;
    return { x: x, z: z, y: y, sc: sc, trunk: trunk, crown: crown, conifer: conifer };
  }
  // the stump end shatters to splinters and the crown sheds a shower of
  // leaves in its own green (CBZ.debris: instanced, irregular, settling)
  function splinter(t) {
    const Db = CBZ.debris, cam = CBZ.camera && CBZ.camera.position;
    if (!Db || !Db.chips || !cam || (cam.x - t.x) * (cam.x - t.x) + (cam.z - t.z) * (cam.z - t.z) > 220 * 220) return;
    const f = foliage(t.x, t.z, t.conifer, h01(t.x * 5, t.z * 5, 405));
    const leaf = (Math.round(f[0] * 255) << 16) | (Math.round(f[1] * 255) << 8) | Math.round(f[2] * 255);
    try {
      Db.chips(t.x, t.y + 1.2 * t.sc, t.z, { kind: "wood", color: 0xb08a58, count: 10, size: 0.16 * t.sc, power: 1.4, spread: 0.8, dust: false });
      Db.chips(t.x, t.y + 9 * t.sc, t.z, { kind: "foliage", color: leaf, count: 20, size: 0.14, power: 0.9, spread: 4 * t.sc, dust: true, radius: 2.5 * t.sc });
    } catch (e) {}
  }
  /* A BOLE IS COVER, and a bole a bomb beats comes down: the crown and trunk
     are put away and a log lies where it stood, felled away from the blast. */
  function bole(t, ctx, collide) {
    if (!collide || !CBZ.battleCover) return;
    const r = 0.36 * t.sc;
    CBZ.battleCover.add({
      kind: "tree", x: t.x, z: t.z, yaw: 0, hw: r, hd: r, h: 9 * t.sc, hp: 330 * t.sc, rubbleH: 0, gy: t.y,
      onDestroy: function (rec) {
        hide(t.trunk); hide(t.crown);
        W.felled++;
        splinter(t);
        const a = h01(t.x * 11, t.z * 11, 411) * 6.28;
        const L = 13 * t.sc, cx = t.x + Math.cos(a) * L * 0.5, cz = t.z - Math.sin(a) * L * 0.5;
        if (CBZ.battleDress) {
          CBZ.battleDress.place("log", cx, cz, a, { len: L, r: 0.42 * t.sc, root: true });
          CBZ.battleDress.flush();
        }
        void rec;
      },
    });
  }

  /* ============================================================ FOREST */
  function forest(ctx) {
    const K = KIT();
    if (!K) return null;
    const g = ctx.groundAt, cx = ctx.cx, cz = ctx.cz;
    const MAIN = 330, BELT = 540;
    const CH = new Chunks(cx, cz, BELT, 9);
    const half = ctx.gap / 2;
    // what stays open: the two start clearings, glades, and the ride
    const glades = [];
    for (let k = 0; k < 4; k++) {
      glades.push({ x: cx + (h01(k, 1, 421) - 0.5) * ctx.gap * 0.9, z: cz + (h01(k, 2, 421) - 0.5) * 360, r: 16 + h01(k, 3, 421) * 16 });
    }
    const rideZ = cz + (h01(9, 9, 423) - 0.5) * 120;
    const open = function (x, z, pad) {
      pad = pad || 0;
      for (let i = 0; i < ctx.keepOut.length; i++) {
        const k = ctx.keepOut[i];
        if (Math.abs(x - k.x) < k.hx + pad && Math.abs(z - k.z) < k.hz + pad) return true;
      }
      for (let i = 0; i < glades.length; i++) { const q = glades[i]; if (Math.hypot(x - q.x, z - q.z) < q.r + pad) return true; }
      const rz = rideZ + Math.sin((x - cx) * 0.006) * 30;
      if (Math.abs(z - rz) < 3.5 + pad && Math.abs(x - cx) < MAIN + 40) return true;
      return false;
    };
    const stands = [];
    // canopy cover, painted as the crowns are placed (forest floor dapple)
    const CN = 256, cov = new Float32Array(CN * CN), CR = BELT + 40;
    const paint = function (x, z, r) {
      const fx = (x - cx + CR) / (CR * 2) * CN, fz = (z - cz + CR) / (CR * 2) * CN, fr = r / (CR * 2) * CN;
      for (let j = Math.max(0, Math.floor(fz - fr)); j <= Math.min(CN - 1, Math.ceil(fz + fr)); j++)
        for (let i = Math.max(0, Math.floor(fx - fr)); i <= Math.min(CN - 1, Math.ceil(fx + fr)); i++) {
          const d = Math.hypot(i - fx, j - fz) / fr;
          if (d < 1) cov[j * CN + i] += (1 - d * d) * 0.75;
        }
    };
    const feet = CBZ.treeFoot ? [] : null;
    // the lattice: 9.5 m in the fighting ground, 15 m in the belt
    for (const ring of [0, 1]) {
      const cell = ring ? 15 : 9.5;
      const R = ring ? BELT : MAIN;
      for (let gx = -R; gx < R; gx += cell) for (let gz = -R; gz < R; gz += cell) {
        if (ring && Math.abs(gx) < MAIN && Math.abs(gz) < MAIN) continue;
        const ix = Math.round(gx / cell), iz = Math.round(gz / cell);
        const x = cx + gx + h01(ix, iz, 431 + ring) * cell * 0.9, z = cz + gz + h01(ix, iz, 433 + ring) * cell * 0.9;
        // stand density: a low-frequency field, so trees group
        const dens = vn2(x * 0.012, z * 0.012, 437) * 0.7 + vn2(x * 0.05, z * 0.05, 439) * 0.3;
        if (h01(ix, iz, 441 + ring) > 0.25 + dens * 0.75) continue;
        if (open(x, z, 2)) continue;
        const conifer = vn2(x * 0.007 + 5, z * 0.007, 443) > 0.62;
        const giant = h01(ix, iz, 445) < 0.07;
        const sc = giant ? 1.3 + h01(ix, iz, 447) * 0.28 : 0.8 + h01(ix, iz, 449) * 0.42;
        // a turned erg (erg.js FOLD): the kept half's tree, and its twin
        foldEmit(x, z, 0, function (tx, tz) {
          const t = tree(CH, g, tx, tz, sc, conifer, ctx);
          if (!ring) { bole(t, ctx, true); stands.push(t); }
          else W.belt++;
          paint(tx, tz, (conifer ? 3.6 : 8.4) * sc);
          if (feet && !ring) feet.push(tx, t.y, tz, (conifer ? 3 : 6) * sc, 0);
        });
      }
    }
    // the understory: saplings where the canopy is open, thicket in clumps,
    // bracken on the floor
    for (let gx = -MAIN; gx < MAIN; gx += 6) for (let gz = -MAIN; gz < MAIN; gz += 6) {
      const ix = Math.round(gx / 6), iz = Math.round(gz / 6);
      const x = cx + gx + h01(ix, iz, 451) * 5.5, z = cz + gz + h01(ix, iz, 453) * 5.5;
      if (open(x, z, 0.5)) continue;
      const r = h01(ix, iz, 455);
      const yaw = h01(ix, iz, 457) * 6.28;
      const v = K.variantAt ? K.variantAt(x, z, "thicket") : 0;
      if (r < 0.07) {
        const s = 0.55 + h01(ix, iz, 459) * 0.5;
        foldEmit(x, z, 0, function (ux, uz, sg) { CH.add("under", v, ux, uz, M4(ux, g(ux, uz) - 0.1, uz, foldYaw(yaw, sg), s, s, s), [0.3, 0.28, 0.17]); W.under++; });
      } else if (r < 0.16 && vn2(x * 0.04, z * 0.04, 461) > 0.45) {
        const s = 0.45 + h01(ix, iz, 463) * 0.35;
        foldEmit(x, z, 0, function (ux, uz, sg) { CH.add("thicket", v, ux, uz, M4(ux, g(ux, uz) - 0.15, uz, foldYaw(yaw, sg), s, s * 0.8, s), [0.24, 0.235, 0.15]); W.under++; });
      }
      // bracken in drifts
      const fb = vn2(x * 0.03, z * 0.03, 465);
      if (fb > 0.5) {
        const nF = fb > 0.7 ? 3 : 1;
        for (let f = 0; f < nF; f++) {
          const fx = x + (h01(ix, iz, 467 + f) - 0.5) * 4, fz = z + (h01(ix, iz, 469 + f) - 0.5) * 4;
          if (open(fx, fz, 0)) continue;
          const s = 0.7 + h01(ix + f, iz, 471) * 0.6;
          const j = h01(ix, iz + f, 473);
          foldEmit(fx, fz, 0, function (ux, uz) {
            CH.add("fern", 0, ux, uz, M4(ux, g(ux, uz) - 0.05, uz, h01(ix, f, 475) * 6.28, s, s * (0.8 + j * 0.4), s),
              [1.12 + j * 0.3, 0.98 + j * 0.2, 0.72]);
            W.ferns++;
          });
        }
      }
    }
    CH.build(geoOf, matOf, { name: "forest" });
    // the floor in shade where the crowns are: blur the cover a little and
    // hand it to the skin (ERG_CANOPY, read by the forest floor shader)
    const out = new Uint8Array(CN * CN * 4);
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= CN || b >= CN) continue;
        s += cov[b * CN + a]; n++;
      }
      const k = (j * CN + i) * 4;
      out[k] = Math.min(255, Math.round(Math.min(1, s / n) * 255)); out[k + 3] = 255;
    }
    const tex = new THREE.DataTexture(out, CN, CN, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    if (typeof ERG_CANOPY !== "undefined") {
      if (!ERG_CANOPY) ERG_CANOPY = { tex: tex, rect: new THREE.Vector4() };
      ERG_CANOPY.tex = tex;
      ERG_CANOPY.rect.set(cx - CR - DUNE.cx, cz - CR - DUNE.cz, CR * 2, CR * 2);
    }
    if (feet && feet.length && CBZ.treeFoot) {
      try { CBZ.treeFoot.add(CBZ.scene, feet, { name: "npcwar-forest", heightAt: g }); } catch (e) { console.warn("[woods] treeFoot", e); }
    }
    // the deadfall: fallen trunks lie across the wood, more where it is old
    const D = CBZ.battleDress;
    let logs = 0;
    for (let k = 0; k < 520 && logs < 150; k++) {
      const x = cx + (h01(k, 1, 481) - 0.5) * MAIN * 2, z = cz + (h01(k, 2, 481) - 0.5) * MAIN * 2;
      if (open(x, z, 7)) continue;
      const L = 6 + h01(k, 3, 481) * 9, yaw = h01(k, 4, 481) * 6.28;
      // a log must not lie through a standing bole
      let clear = true;
      for (let i = 0; i < stands.length && clear; i++) {
        const t = stands[i];
        if (Math.abs(t.x - x) > L || Math.abs(t.z - z) > L) continue;
        const ax = Math.cos(yaw), az = -Math.sin(yaw);
        const rx = t.x - x, rz = t.z - z, along = rx * ax + rz * az, off = Math.abs(-rx * az + rz * ax);
        if (Math.abs(along) < L / 2 + 0.6 && off < 1.4) clear = false;
      }
      if (!clear) continue;
      D.place("log", x, z, yaw, { len: L, r: 0.24 + h01(k, 5, 481) * 0.22, root: h01(k, 6, 481) < 0.3 });
      logs++;
    }
    W.logs += logs;
    // mossy granite where the wood is on a rise
    for (let k = 0; k < 160; k++) {
      const x = cx + (h01(k, 7, 485) - 0.5) * MAIN * 2, z = cz + (h01(k, 8, 485) - 0.5) * MAIN * 2;
      if (open(x, z, 4) || vn2(x * 0.02, z * 0.02, 487) < 0.6) continue;
      D.place("boulder", x, z, h01(k, 9, 485) * 6.28, { size: 0.9 + h01(k, 10, 485) * 1.4 });
    }
    return { trees: W.trees, ride: rideZ };
  }

  /* ============================================================ SNOW */
  function snow(ctx) {
    const K = KIT();
    const g = ctx.groundAt, cx = ctx.cx, cz = ctx.cz;
    const D = CBZ.battleDress;
    const CH = K ? new Chunks(cx, cz, 520, 4) : null;
    const wx = DUNE.wx, wz = DUNE.wz;
    const blocked = function (x, z, pad) {
      for (let i = 0; i < ctx.keepOut.length; i++) {
        const k = ctx.keepOut[i];
        if (Math.abs(x - k.x) < k.hx + pad && Math.abs(z - k.z) < k.hz + pad) return true;
      }
      return false;
    };
    // spruce groves: on the flanks, behind each line, and two in the middle
    const groves = [];
    for (let k = 0; k < 14; k++) {
      const side = k < 4 ? -1 : k < 8 ? 1 : 0;
      const x = cx + (side ? side * (ctx.gap / 2 + 40 + h01(k, 1, 491) * 180) : (h01(k, 1, 491) - 0.5) * ctx.gap * 0.7);
      const z = cz + (h01(k, 2, 491) - 0.5) * (side ? 520 : 420);
      groves.push({ x: x, z: z, r: 14 + h01(k, 3, 491) * 22 });
    }
    if (CH) {
      groves.forEach(function (G, gi) {
        const n = Math.round(G.r * G.r * 0.035);
        for (let i = 0; i < n; i++) {
          const a = h01(gi, i, 493) * 6.28, d = Math.sqrt(h01(gi, i, 495)) * G.r;
          const x = G.x + Math.cos(a) * d, z = G.z + Math.sin(a) * d;
          if (blocked(x, z, 3)) continue;
          const sc = 0.5 + h01(gi, i, 497) * 0.6 * (1 - d / G.r * 0.4);
          foldEmit(x, z, 0, function (tx, tz) { bole(tree(CH, g, tx, tz, sc, true, ctx, { frost: true }), ctx, true); });
        }
      });
      CH.build(geoOf, matOf, { name: "snow-spruce" });
    }
    // granite outcrops with drifts tailing downwind of every stone
    for (let k = 0; k < 90; k++) {
      const x = cx + (h01(k, 4, 499) - 0.5) * 700, z = cz + (h01(k, 5, 499) - 0.5) * 500;
      if (blocked(x, z, 4)) continue;
      const s = 0.9 + h01(k, 6, 499) * 1.8;
      // the stone is seated first, then the drift builds against its lee
      // the stone and its drift are one thing on a turned erg: turned together
      // (the far half's wind is the kept half's, reversed)
      foldEmit(x, z, s, function (bx, bz, sg) {
        D.place("boulder", bx, bz, foldYaw(h01(k, 7, 499) * 6.28, sg), { size: s });
        if (CBZ.battleGround) CBZ.battleGround.drift(bx + wx * sg * s * 0.5, bz + wz * sg * s * 0.5, wx * sg, wz * sg, s * 5, s * 1.1, s * 0.5);
      });
    }
    return { groves: groves.length };
  }

  return {
    forest: forest, snow: snow, lod: lod,        // lod(dt): once a frame, after the lens has moved
    stats: function () { return Object.assign({}, W); },
  };
})();
