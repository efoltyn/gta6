/* ============================================================
   city/wildlife/animal_mesh.js — CBZ.animalMesh: THE SCULPTED ANIMALS.

   The horse and the greyhound are sculpted (tools/sculpt/, baked by
   tools/sculpt/bake.py to assets/animals/): one half of the body, its relief
   and its masks as pictures, ears, eyes, mane and tail. Here the half is
   mirrored, bent into a breed, and given a coat. The bones are the ones every
   land animal has (beast_kit.js), so beast_move.js moves them, they are
   ridden, tamed, wounded and buried like the others.

   A BREED is a bend of space (`BUILD`): a point of the standard animal goes
   somewhere else, and the joints with it.
   A COAT is colours and marks in one shader: points, dapples, roan, patches,
   a blaze, white legs. No picture per horse.

     animalMesh.template(name, spec) -> a beast_kit template (T)
     animalMesh.dress(rig)           -> the second mesh (hair) and this one's colours
     animalMesh.pick(name, rng, want) -> spec { breed, coat, sex, marks }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.beastKit) return;
  const THREE = window.THREE, K = CBZ.beastKit, B = K.BONE, clamp = K.clamp, lerp = K.lerp, ss = K.smooth;
  const DIR = "assets/animals/", V = "?v=horse1227";

  // ================================================================ THE FILES
  const FILES = {};
  function file(name) {
    let F = FILES[name]; if (F) return F;
    F = FILES[name] = { data: null, wait: [] };
    F.ready = fetch(DIR + name + ".bin" + V).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n, D = {};
      const T = { p: [Uint16Array, 3], n: [Int8Array, 3], t: [Uint16Array, 2], b: [Uint8Array, 4], w: [Uint8Array, 4], s: [Uint8Array, 2] };
      for (const q of H.parts) {
        const o = D[q.name] = Object.assign({}, q);
        for (const k in T) if (q.at[k] != null) { const s = T[k][0].BYTES_PER_ELEMENT * T[k][1] * q.n; o[k === "n" ? "nn" : k] = new T[k][0](buf.slice(base + q.at[k], base + q.at[k] + s)); }
        o.i = new Uint16Array(buf.slice(base + q.at.i, base + q.at.i + q.tri * 6));
        const P = new Float32Array(q.n * 3); for (let i = 0; i < P.length; i++) P[i] = q.lo[i % 3] + o.p[i] / 65535 * q.size[i % 3]; o.P = P;
      }
      F.data = D; F.points = H.points; F.wait.splice(0).forEach(function (f) { f(D); });
    }).catch(function (e) { console.error("animal " + name, e); });
    return F;
  }
  const PICS = {};
  function pic(url) {
    let t = PICS[url]; if (t) return t;
    t = PICS[url] = new THREE.TextureLoader().load(DIR + url + V); t.anisotropy = 4; t._shared = true; return t;
  }
  // soft noise that tiles: r large, g patches, b hair
  let noiseT = null;
  function noise() {
    if (noiseT) return noiseT;
    const n = 128, D = new Uint8Array(n * n * 4); let s = 5; const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const lat = function (c) { const L = new Float32Array(c * c); for (let i = 0; i < L.length; i++) L[i] = rnd(); return function (x, y) { x *= c / n; y *= c / n; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = function (a, b) { return L[(b % c) * c + a % c]; }; return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); }; };
    const a = lat(4), b = lat(8), c = lat(16), d = lat(32), pts = []; for (let k = 0; pts.length < 62 && k < 9000; k++) { const p = [rnd() * n, rnd() * n]; if (pts.every(function (q) { let dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]); dx = Math.min(dx, n - dx); dy = Math.min(dy, n - dy); return Math.hypot(dx, dy) > 12.5; })) pts.push(p); }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let d1 = 1e9, d2 = 1e9; for (const p of pts) { let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); if (dx > n / 2) dx = n - dx; if (dy > n / 2) dy = n - dy; const q = Math.hypot(dx, dy); if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q; }
      const o = (y * n + x) * 4; D[o] = 255 * (.5 * a(x, y) + .3 * b(x, y) + .2 * c(x, y)); D[o + 1] = 255 * clamp(1 - d1 / 9.5, 0, 1); D[o + 2] = 255 * rnd(); D[o + 3] = 255 * (.6 * c(x, y) + .4 * d(x, y));
    }
    noiseT = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); noiseT.wrapS = noiseT.wrapT = THREE.RepeatWrapping; noiseT.magFilter = THREE.LinearFilter; noiseT.minFilter = THREE.LinearMipmapLinearFilter; noiseT.generateMipmaps = true; noiseT.needsUpdate = true; noiseT._shared = true; noiseT.name = "coat-noise";
    return noiseT;
  }

  // ================================================================ THE ANIMALS
  /* joints and landmarks where the sculptor put them (tools/sculpt/horse.py), the height at the withers = 1 */
  const HA = 51 * Math.PI / 180;
  const KINDS = {
    horse: {
      W: 1.55, kg: 500, hl: .405, ang: HA, poll: [.668, 1.275], hx: [Math.cos(HA), -Math.sin(HA)], hu: [Math.sin(HA), Math.cos(HA)], jaw: [.24, -.27], mouth: [.95, -.17],
      j: { pelvis: [-.315, .88], loin: [-.115, .86], chest: [.09, .86], n0: [.405, .805], n1: [0.4979, 0.9671], n2: [0.585, 1.073], head: [0.662, 1.165], blade: [.245, .93], S: [.395, .675], E: [.265, .57], C: [.30, .305], F: [.297, .11], hip: [-.335, .80], K: [-.25, .575], A: [-.432, .345], f: [-.42, .112] },
      zf: .088, zh: .094, footF: .350, footH: -.368, saddle: [.10, .952, .168], half: .166, belly: .50, length: .97, eye: [.7779, 1.2254, .0544, .0205], ear: [.672, 1.252, .048],
      tail: [[-.468, .925], [-.518, .79], [-.525, .62], [-.528, .44]],
      move: { gait: "horse", lie: "horse", carry: -.10, grazeHead: 1.36, nod: .05, runNod: .17, tailRun: .5, swish: 3, toe: .078, runNeck: .42, feet: "hoof" },
    },
  };

  const DA = 24 * Math.PI / 180, DOGCOATS = ["brindle", "brindle", "dark_brindle", "black", "black", "blue", "fawn", "red_fawn", "white_fawn", "white_brindle", "white_black"];
  KINDS.greyhound = {
    W: .70, kg: 32, bald: true, hl: .335, ang: DA, poll: [.565, 1.268], hx: [Math.cos(DA), -Math.sin(DA)], hu: [Math.sin(DA), Math.cos(DA)], jaw: [.24, -.27], mouth: [.95, -.18],
    j: { pelvis: [-.300, .870], loin: [-.120, .880], chest: [.080, .840], n0: [.355, .800], n1: [.436, .950], n2: [.500, 1.072], head: [.545, 1.178], blade: [.200, .945], S: [.350, .665], E: [.222, .560], C: [.262, .205], F: [.284, .052], hip: [-.310, .790], K: [-.190, .550], A: [-.428, .245], f: [-.402, .050] },
    zf: .073, zh: .084, footF: .322, footH: -.362, saddle: [.05, .985, .11], half: .113, belly: .56, length: .95, eye: [.6805, 1.1938, .0417, .0152], ear: [.578, 1.232, .050],
    tail: [[-.452, .858], [-.503, .715], [-.522, .565], [-.545, .425]],
    builds: { greyhound: {} }, coats: DOGCOATS,
    move: { gait: "greyhound", lie: "cat", nod: .04, carry: -.12, runNeck: .74, tailRun: .75, tailRunBend: .10, tailWalk: .08, tailUp: .35, swish: 5, swishA: .4, toe: .03, feet: "paw", blade: .75, neckMax: 2.3, earFlat: .25, sway: .5 },
    pick: function (r, want) {
      const u = [r(), r(), r(), r(), r()], M = want.marks || {}, w = function (a) { return a < .55 ? 0 : a < .85 ? .06 : .13; };
      return { breed: "greyhound", coat: want.coat || DOGCOATS[Math.floor(u[0] * DOGCOATS.length)], sex: want.sex || (u[1] < .5 ? "bitch" : "dog"), marks: { face: M.face || (u[2] < .3 ? "blaze" : u[2] < .4 ? "collar" : "none"), legs: M.legs || [w(u[3]), w(u[4]), w(u[1]), w(u[2])], mask: M.mask != null ? M.mask : u[4] < .4 ? 1 : 0 }, seed: want.seed != null ? want.seed : Math.floor(u[0] * 9999) };
    },
  };

  // ================================================================ BREEDS: a point goes somewhere else
  /* k: girth, bone (thick legs), neck (thick), crest, head (long), dish, quarters, leg (long), belly */
  const BUILD = {
    thoroughbred: {},
    quarter: { girth: .10, bone: .10, neck: .12, quarters: .17, chest: .16, leg: -.035, head: -.05, jowl: .10 },
    paint: { girth: .08, bone: .08, neck: .10, quarters: .12, chest: .12, leg: -.03, head: -.04, jowl: .06 },
    mustang: { girth: .07, bone: .10, neck: .06, quarters: .02, chest: .05, leg: -.05, head: .05, belly: .03 },
    arabian: { girth: .02, bone: -.03, neck: -.02, crest: .025, head: -.09, dish: .018, leg: -.01, quarters: .02, tail: .05 },
    draft: { girth: .19, bone: .34, neck: .30, crest: .02, quarters: .20, chest: .22, leg: -.05, head: .03, belly: .03, jowl: .05 },
    pony: { girth: .20, bone: .16, neck: .20, crest: .012, quarters: .13, chest: .14, leg: -.13, head: .08, belly: .06, jowl: .06 },
  };
  const LEGLINE = { f: [[0, .345], [.05, .333], [.11, .297], [.305, .30], [.57, .275]], h: [[0, -.365], [.05, -.385], [.112, -.42], [.345, -.435], [.46, -.38], [.6, -.33]] };
  function along(L, y) { if (y <= L[0][0]) return L[0][1]; for (let i = 0; i < L.length - 1; i++) if (y < L[i + 1][0]) return lerp(L[i][1], L[i + 1][1], (y - L[i][0]) / (L[i + 1][0] - L[i][0])); return L[L.length - 1][1]; }
  function bend(kind, o, p, out) {
    let x = p[0], y = p[1], z = p[2]; const A = Math.abs(z), N = KINDS[kind];
    if (kind === "horse") {
      const tp = ((x - N.poll[0]) * N.hx[0] + (y - N.poll[1]) * N.hx[1]) / N.hl, vp = ((x - N.poll[0]) * N.hu[0] + (y - N.poll[1]) * N.hu[1]) / N.hl, hd = y > .85 && x > .5 ? ss(-.09, .08, tp - 1.9 * Math.max(0, -vp - .3)) : 0, nk = ss(.30, .46, x) * ss(.72, .92, y) * (1 - hd), leg = 1 - ss(.42, .60, y), body = (1 - leg) * (1 - hd) * (1 - nk);
      z *= 1 + body * ((o.girth || 0) * ss(-.42, -.05, x) + (o.chest || 0) * .6 * ss(.10, .36, x) * ss(.9, .7, y) + (o.quarters || 0) * ss(-.08, -.26, x)) + nk * (o.neck || 0);
      if (o.quarters && x < 0) { const q = body * ss(-.1, -.3, x) * o.quarters; x -= q * .14 * ss(-.35, -.5, x); y += q * .05 * ss(.9, 1, y); }
      if (o.belly) y -= o.belly * body * ss(.62, .50, y) * ss(-.35, -.1, x) * ss(.3, .1, x);
      if (o.crest) { const c = nk * o.crest; x -= c * .7 * ss(0, .25, y - x - .45); y += c * ss(0, .25, y - x - .45); }
      if (o.neck) { const c = nk * o.neck, m = .80 * x + .45 - y; x += m * c * .28; y -= m * c * .35; }
      if (o.bone) { const f = x > .05, c = along(f ? LEGLINE.f : LEGLINE.h, y), zc = (f ? .088 : .094) * (z < 0 ? -1 : 1), k = leg * o.bone * ss(0, .035, A); x = c + (x - c) * (1 + k); z = zc + (z - zc) * (1 + k); }
      if (hd > 0) {
        const px = x - N.j.head[0], py = y - N.j.head[1], t = (px * N.hx[0] + py * N.hx[1]) / N.hl, u = (px * N.hu[0] + py * N.hu[1]) / N.hl; let dt = t * (o.head || 0), du = 0;
        if (o.dish) du = -o.dish * 2.2 * Math.exp(-Math.pow((t - .5) / .2, 2)) * ss(-.05, .12, u);
        if (o.jowl) z *= 1 + o.jowl * hd * Math.exp(-Math.pow((t - .1) / .2, 2)) * ss(.05, -.15, u);
        x += (N.hx[0] * dt + N.hu[0] * du) * N.hl * hd; y += (N.hx[1] * dt + N.hu[1] * du) * N.hl * hd;
      }
      if (o.leg) { const l = 1 + o.leg; y = y < .5 ? y * l : y - .5 + .5 * l; }
    } else if (N.bend) return N.bend(o, p, out);
    out[0] = x; out[1] = y; out[2] = z; return out;
  }

  function joints(kind, o) {
    const N = KINDS[kind], J = [], W = N.W, q = [0, 0, 0], set = function (i, p, z) { bend(kind, o, [p[0], p[1], z || 0], q); J[i] = [q[0] * W, q[1] * W, q[2] * W]; }, j = N.j;
    set(B.pelvis, j.pelvis); set(B.loin, j.loin); set(B.chest, j.chest); set(B.n0, j.n0); set(B.n1, j.n1); set(B.n2, j.n2); set(B.head, j.head); set(B.lid, j.head);
    const hp = function (t, u) { return [N.poll[0] + (N.hx[0] * t + N.hu[0] * u) * N.hl, N.poll[1] + (N.hx[1] * t + N.hu[1] * u) * N.hl]; };
    set(B.jaw, hp(N.jaw[0], N.jaw[1])); set(B.earL, N.ear, -N.ear[2]); set(B.earR, N.ear, N.ear[2]);
    for (let i = 0; i < 4; i++) set(B.t0 + i, N.tail[i]);
    for (const s of [-1, 1]) {
      const f = s < 0 ? B.FL : B.FR, h = s < 0 ? B.HL : B.HR;
      set(f[0], j.blade, s * N.zf * .8); set(f[1], j.S, s * N.zf); set(f[2], j.E, s * N.zf); set(f[3], j.C, s * N.zf); set(f[4], j.F, s * N.zf);
      set(h[0], j.hip, s * N.zh); set(h[1], j.K, s * N.zh); set(h[2], j.A, s * N.zh); set(h[3], j.f, s * N.zh);
    }
    const at = function (x, y, z) { bend(kind, o, [x, y, z || 0], q); return [q[0] * W, q[1] * W, q[2] * W]; }, po = at(N.poll[0], N.poll[1]), mo = hp(N.mouth[0], N.mouth[1]), ti = hp(1, -.12), e = N.eye, E = at(e[0], e[1], e[2]);
    const top = at(N.saddle[0], N.saddle[1]), wide = at(N.saddle[0], .75, N.half)[2], ff = at(N.footF, 0, N.zf), fh = at(N.footH, 0, N.zh);
    return Object.assign({
      j: J, W: W, withers: at(.275, 1)[1], length: N.length * W, kg: N.kg, legF: B.FL, legH: B.HL, head: { L: N.hl * W * (1 + (o.head || 0)), poll: [po[0], po[1], 0], tip: at(ti[0], ti[1]), mouth: at(mo[0], mo[1]), ang: N.ang },
      eye: { r: e[3] * W, z: E[2], p: E }, footF: ff, footH: fh, saddle: { x: top[0], y: top[1], width: 2 * wide }, half: wide, belly: at(.05, N.belly)[1], radius: 0,
    }, N.move, { toe: (N.move.toe || .04) * W });
  }

  // ================================================================ THE SHAPES
  const FLIP = new Uint8Array(40); (function () { for (let i = 0; i < 40; i++) FLIP[i] = i; FLIP[B.earR] = B.earL; for (let i = 0; i < 5; i++) FLIP[B.FR[i]] = B.FL[i]; for (let i = 0; i < 4; i++) FLIP[B.HR[i]] = B.HL[i]; })();
  /* parts of the half animal, mirrored, bent, as one geometry.
     mark: x what it is (0 skin, 1 ear, 2 eye, 3 mane, 4 tail), y root to tip, z along the crest */
  function build(geo, kind, o, D, names, every) { const it = buildSteps(geo, kind, o, D, names, every); let r; while (!(r = it.next()).done); return r.value; }
  function* buildSteps(geo, kind, o, D, names, every) {
    const W = KINDS[kind].W; let n = 0, t = 0; const L = [];
    names.forEach(function (nm) { const q = D[nm]; if (!q) return; const both = q.whole ? 1 : 2; let I = q.i; if (every && q.lock) { const a = []; for (let i = 0; i < I.length; i++) if (Math.floor(i / 3 / q.lock) % every === 0) a.push(I[i]); I = a; } L.push([nm, q, both, I]); n += q.n * both; t += I.length * both; });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), M = new Float32Array(n * 3), H = new Float32Array(n * 3), SI = new Uint8Array(n * 4), SW = new Uint8Array(n * 4), IX = n > 65535 ? new Uint32Array(t) : new Uint16Array(t);
    let v = 0, x = 0; const p = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], d = [0, 0, 0], e = 1e-3, K_ = { skin: 0, far: 0, ear: 1, eye: 2, mane: 3, tail: 4 };
    for (const q of L) {
      const nm = q[0], S = q[1], I = q[3], fat = every && S.lock ? 1.5 : 1;
      for (let s = 0; s < q[2]; s++) {
        const m = s ? -1 : 1, v0 = v;
        for (let i = 0; i < S.n; i++, v++) {
          if (i % 500 === 499) yield;
          p[0] = S.P[i * 3]; p[1] = S.P[i * 3 + 1]; p[2] = S.P[i * 3 + 2] * m;
          H[v * 3] = p[0]; H[v * 3 + 1] = p[1]; H[v * 3 + 2] = p[2];
          bend(kind, o, p, a); P[v * 3] = a[0] * W; P[v * 3 + 1] = Math.max(0, a[1]) * W; P[v * 3 + 2] = a[2] * W;
          let nx = S.nn[i * 3], ny = S.nn[i * 3 + 1], nz = S.nn[i * 3 + 2] * m;
          if (o !== BUILD.thoroughbred && nm !== "mane" && nm !== "tail") {      // the normal of the bent skin
            const q0 = p[0], q1 = p[1], q2 = p[2]; p[0] = q0 + e; bend(kind, o, p, b); p[0] = q0; p[1] = q1 + e; bend(kind, o, p, c); p[1] = q1; p[2] = q2 + e; bend(kind, o, p, d); p[2] = q2;
            const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2], cx = d[0] - a[0], cy = d[1] - a[1], cz = d[2] - a[2];
            const X = nx * (by * cz - bz * cy) + ny * (cy * az - cz * ay) + nz * (ay * bz - az * by), Y = nx * (bz * cx - bx * cz) + ny * (cz * ax - cx * az) + nz * (az * bx - ax * bz), Z = nx * (bx * cy - by * cx) + ny * (cx * ay - cy * ax) + nz * (ax * by - ay * bx); nx = X; ny = Y; nz = Z;
          }
          const l = Math.hypot(nx, ny, nz) || 1; N[v * 3] = nx / l; N[v * 3 + 1] = ny / l; N[v * 3 + 2] = nz / l;
          U[v * 2] = S.t[i * 2] / 65535; U[v * 2 + 1] = S.t[i * 2 + 1] / 65535; M[v * 3] = K_[nm] || 0; if (S.s) { M[v * 3 + 1] = S.s[i * 2] / 255; M[v * 3 + 2] = S.s[i * 2 + 1] / 255; }
          for (let k = 0; k < 4; k++) { const bn = S.b[i * 4 + k]; SI[v * 4 + k] = s ? FLIP[bn] : bn; SW[v * 4 + k] = S.w[i * 4 + k]; }
        }
        for (let i = 0; i < I.length; i += 3) { IX[x++] = v0 + I[i]; IX[x++] = v0 + I[i + (s ? 2 : 1)]; IX[x++] = v0 + I[i + (s ? 1 : 2)]; }
        if (fat > 1) for (let i = v0; i < v; i += 3) for (let k = 0; k < 3; k++) { const mid = P[(i + 1) * 3 + k]; P[i * 3 + k] = mid + (P[i * 3 + k] - mid) * fat; P[(i + 2) * 3 + k] = mid + (P[(i + 2) * 3 + k] - mid) * fat; }
      }
    }
    const A = function (nm, arr, s, norm) { geo.setAttribute(nm, new THREE.BufferAttribute(arr, s, norm)); };
    A("position", P, 3); A("normal", N, 3); A("uv", U, 2); A("mark", M, 3); A("home", H, 3); A("skinIndex", SI, 4); A("skinWeight", SW, 4, true); geo.setIndex(new THREE.BufferAttribute(IX, 1));
    return geo;
  }
  function empty() {
    const g = new THREE.BufferGeometry(), A = function (n, T, s, norm) { g.setAttribute(n, new THREE.BufferAttribute(new T(3 * s), s, norm)); };
    A("position", Float32Array, 3); A("normal", Float32Array, 3); A("uv", Float32Array, 2); A("mark", Float32Array, 3); A("home", Float32Array, 3); A("skinIndex", Uint8Array, 4); A("skinWeight", Uint8Array, 4, true); g.setIndex([0, 1, 2]); g._shared = true; g.userData = { _shared: true }; return g;
  }

  const TPL = new Map();
  /* A HORSE OF THIS BREED, BEFORE IT IS THERE: the first of a breed bends every corner of him, a hundred milliseconds in one.
     True: he can be had now. False: he is being made a piece at a time; ask again */
  const SOON = new Map();
  const breedOf = (kind, breed) => (KINDS[kind].builds || BUILD)[breed] ? breed : Object.keys(KINDS[kind].builds || BUILD)[0];
  function ready(kind, breed) {
    const key = kind + "|" + breedOf(kind, breed); if (TPL.has(key) || !CBZ.inPieces || CBZ.cardUp || !file(kind).data) return true;
    let J = SOON.get(key); if (!J) SOON.set(key, J = CBZ.inPieces(templateSteps(kind, { breed: breed }), { name: "a horse", near: true }));
    if (J.done) SOON.delete(key); return J.done;
  }
  function template(kind, spec) { const it = templateSteps(kind, spec); let r; while (!(r = it.next()).done); return r.value; }
  function* templateSteps(kind, spec) {
    const br = breedOf(kind, spec.breed), key = kind + "|" + br; let T = TPL.get(key); if (T) return T;
    const o = (KINDS[kind].builds || BUILD)[br], D = joints(kind, o);
    T = { id: kind, key: key, D: D, geo: [empty(), empty()], hair: [empty(), empty()], mat: null, parts: null, sculpt: kind, spec: { paint: function () { return 0x7a4a2a; } } };
    if (KINDS[kind].bald) T.hair = null;
    T.sphere = new THREE.Sphere(new THREE.Vector3(.1 * D.W, D.withers * .7, 0), D.withers * 1.35);
    for (const g of T.geo.concat(T.hair || [])) g.boundingSphere = T.sphere.clone();
    const fill = function* (d) {
      yield* buildSteps(T.geo[0], kind, o, d, ["skin", "ear", "eye"]); if (T.hair) yield* buildSteps(T.hair[0], kind, o, d, ["mane", "tail"]);
      yield* buildSteps(T.geo[1], kind, o, d, ["far", "ear"]); if (T.hair) yield* buildSteps(T.hair[1], kind, o, d, ["mane", "tail"], 3); T.full = true;
      for (const g of T.geo.concat(T.hair || [])) g.boundingSphere = T.sphere.clone();
    };
    const F = file(kind); if (F.data) yield* fill(F.data); else F.wait.push(function (d) { for (const _ of fill(d)); });
    if (!TPL.has(key)) TPL.set(key, T); return TPL.get(key);          // (whoever could not wait has made him meanwhile)
  }

  // ================================================================ COATS (as the eye sees them)
  const COATS = {
    bay: { body: 0x6d3b20, back: 0x4a2614, belly: 0x875535, point: 0x14100e, pts: 1, mane: 0x15110f, skin: 0x2a2220 },
    dark_bay: { body: 0x3f2518, back: 0x281711, belly: 0x5e3d28, point: 0x100d0c, pts: 1, mane: 0x0f0c0b, skin: 0x241d1b },
    chestnut: { body: 0x7d411f, back: 0x5f2f16, belly: 0x965a32, point: 0x6f3718, pts: .4, mane: 0x7e3f1b, skin: 0x5d4035 },
    sorrel: { body: 0x9a5529, back: 0x7f421e, belly: 0xb47444, point: 0x9a5226, pts: .2, mane: 0xb98350, skin: 0x7a5647 },
    black: { body: 0x352e2b, back: 0x292422, belly: 0x443a35, point: 0x211d1c, pts: 1, mane: 0x110f0e, skin: 0x25211f },
    grey: { body: 0x7b7877, back: 0x64615f, belly: 0x9b9793, point: 0x3d3a39, pts: .85, mane: 0x8f8b86, skin: 0x2c2928, dapple: .8 },
    white: { body: 0xbdb9b1, back: 0xb2aea6, belly: 0xc6c2ba, point: 0x9f9a94, pts: .3, mane: 0xbcb8b0, skin: 0x4a4442, fleck: .5 },
    palomino: { body: 0xc08d42, back: 0xab7833, belly: 0xd9b271, point: 0xb58a4a, pts: .2, mane: 0xeee4cb, skin: 0x5b4a40 },
    buckskin: { body: 0xbb925a, back: 0xa37c47, belly: 0xd0ad78, point: 0x17120f, pts: 1, mane: 0x14100e, skin: 0x2f2723 },
    roan: { body: 0x7a5247, back: 0x6a463c, belly: 0x906d62, point: 0x1d1614, pts: 1, mane: 0x211815, skin: 0x2c2422, roan: .55 },
    pinto: { body: 0x74391b, back: 0x5f2d14, belly: 0x8c4d29, point: 0x3a1f12, pts: .6, mane: 0x3a1f12, skin: 0x4a3830, patch: 1 },
    // the dogs'
    brindle: { body: 0x9a6a3c, back: 0x7d5229, belly: 0xb99064, point: 0x1b1512, pts: .5, skin: 0x1d1a1a, stripe: .9 },
    dark_brindle: { body: 0x5a4030, back: 0x443024, belly: 0x7d6350, point: 0x120f0e, pts: .7, skin: 0x181616, stripe: .95 },
    blue: { body: 0x565b63, back: 0x474b53, belly: 0x6f7379, point: 0x3a3d43, pts: .4, skin: 0x33363c },
    fawn: { body: 0xb98a5c, back: 0xa3743f, belly: 0xd2b28c, point: 0x2a1f19, pts: .5, skin: 0x1f1b1a },
    red_fawn: { body: 0x99582c, back: 0x81461f, belly: 0xb98559, point: 0x2a1a13, pts: .5, skin: 0x1f1b1a },
    white_fawn: { body: 0xad7a48, back: 0x976636, belly: 0xc49b6c, point: 0x4a3424, pts: .2, skin: 0x2b2422, patch: 1 },
    white_brindle: { body: 0x86603c, back: 0x6e4b2b, belly: 0xa37f5a, point: 0x1b1512, pts: .3, skin: 0x231f1e, stripe: .9, patch: 1 },
    white_black: { body: 0x322d2b, back: 0x282423, belly: 0x3e3733, point: 0x121010, pts: .3, skin: 0x1c1918, patch: 1 },
    zebra: { body: 0xe8e4da, back: 0xe8e4da, belly: 0xf0ede6, point: 0x15120f, pts: .0, mane: 0x15120f, skin: 0x1c1816, stripe: 1 },
  };
  const FACES = ["none", "none", "star", "star", "strip", "blaze", "blaze", "snip", "starsnip", "bald"];
  const FACE = { none: [0, 0, 0], star: [1, 0, 0], strip: [.8, .35, 0], blaze: [1, 1, .6], snip: [0, 0, 1], starsnip: [1, 0, 1], bald: [1, 1.9, 1], collar: [0, 0, 0] };
  const col = function (h) { const c = new THREE.Color(); const r = lin(h >> 16 & 255), g = lin(h >> 8 & 255), b = lin(h & 255), y = (.3 * r + .59 * g + .11 * b) * .27; c.setRGB(r * .73 + y, g * .73 + y, b * .73 + y); return c; };      // (the game's own grade puts the colour back)
  function lin(v) { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
  function pickCoat(r, breed) {
    const T = { thoroughbred: "bay bay dark_bay dark_bay chestnut chestnut black grey", quarter: "sorrel sorrel chestnut bay buckskin palomino black roan dark_bay", mustang: "bay sorrel buckskin roan pinto black grey dark_bay chestnut palomino", arabian: "grey white bay chestnut black", paint: "pinto", draft: "bay black roan chestnut", pony: "pinto palomino chestnut bay buckskin black" }[breed] || "bay chestnut sorrel black grey palomino buckskin"; const L = T.split(" "); return L[Math.floor(r() * L.length)];
  }
  /* one horse: what was asked for and the rest drawn */
  function pick(kind, r, want) {
    want = want || {}; if (KINDS[kind].pick) return KINDS[kind].pick(r, want);
    const u = [r(), r(), r(), r(), r(), r(), r(), r()], breed = want.breed || ["mustang", "mustang", "quarter", "mustang"][Math.floor(u[0] * 4)], M = want.marks || {};
    const legs = M.legs || [0, 1, 2, 3].map(function (i) { const q = u[3 + i]; return breed === "draft" ? .30 + .06 * q : q < .52 ? 0 : q < .75 ? .10 : q < .92 ? .17 : .27; });
    return { breed: breed, coat: want.coat || pickCoat(function () { return u[1]; }, breed), sex: want.sex || (u[2] < .5 ? "mare" : "gelding"), marks: { face: M.face || FACES[Math.floor(u[7] * FACES.length)], legs: legs }, seed: want.seed != null ? want.seed : Math.floor(u[0] * 9999), race: !!want.race };
  }

  // ---------------------------------------------------------------- the shader
  const HEAD_V = "#include <common>\nattribute vec3 mark;\nattribute vec3 home;\nvarying vec3 vMark;\nvarying vec3 vHome;\nvarying vec3 vHomeN;\nuniform vec4 uSway;\nuniform float uT;\n";
  const HEAD_F = "#include <common>\nvarying vec3 vMark;\nvarying vec3 vHome;\nvarying vec3 vHomeN;\nuniform sampler2D tMask;\nuniform sampler2D tNoise;\nuniform vec3 cBody, cBack, cBelly, cPoint, cSkin, cMane;\nuniform vec4 uMix;\nuniform vec4 uMix2;\nuniform vec3 uFace;\nuniform vec4 uLegs;\nuniform vec4 uHead;\nuniform float uSeed;\nuniform float uWet;\nfloat cbzGloss, cbzFur;\nvec3 cbzSheen;\n";
  const SKIN = [
    "{ vec3 P = vHome; float az = abs( P.z ); vec3 M = texture2D( tMask, vUv0 ).rgb;",
    "vec2 q = vec2( P.x + P.z * .31, P.y + P.z * .57 ) + uSeed;",
    "vec4 n1 = texture2D( tNoise, q * 1.7 ), n2 = texture2D( tNoise, q * 7.3 );",
    "float hairN = texture2D( tNoise, vec2( P.x * 9. + P.y * 3. + P.z * 5., ( P.y * 34. - P.x * 8. ) ) ).b;",
    "float up = vHomeN.y;",
    "vec3 c = mix( cBody, cBack, smoothstep( .1, .95, up ) * .8 );",
    "c = mix( c, cBelly, smoothstep( .1, -.9, up ) * smoothstep( 1.2, .7, P.y ) * .9 );",
    "c = mix( c, cBelly, smoothstep( .70, .60, P.y ) * smoothstep( -.02, -.3, up ) * .35 );",
    "c *= .90 + .20 * n1.r;",
    "vec2 h = P.xy - uHead.xy; float t = ( h.x * uHead.z - h.y * uHead.w ) / .405, v = ( h.x * uHead.w + h.y * uHead.z ) / .405, a = az / .405; float hd = smoothstep( -.09, .08, t - 1.9 * max( 0., - v - .30 ) ) * step( .85, P.y ) * step( .5, P.x );",
    // black points climb the legs unevenly, the muzzle shades off
    "float pt = clamp( M.g * 1.25 + ( n1.a - .5 ) * .5 * step( .02, M.g ), 0., 1. ) * uMix.x;",
    "c = mix( c, cPoint, pt );",
    // dapples: pale rounds in a darker net, strongest over ribs and quarters
    "float dp = uMix.y * smoothstep( .52, .70, P.y ) * ( 1. - hd ) * ( .55 + .6 * n1.r ) * mix( 1., .45, smoothstep( .34, .50, P.x ) ); float cy = .72 + max( 0., P.x - .30 ) * 1.05; float arc = atan( P.y - cy, az + .03 ) * mix( .23, .30, smoothstep( .3, .5, P.x ) ); vec4 nd = texture2D( tNoise, vec2( P.x + .02 * n2.a, arc + .02 * n2.r ) * 2.5 + uSeed ); c *= 1. - .30 * dp; c = mix( c, c * 1.75 + .02, dp * smoothstep( .18, .55, nd.g + ( n2.a - .5 ) * .12 ) );",
    // roan: white hairs all through but not on head and legs; flecks of an old grey
    "c = mix( c, vec3( .62, .60, .58 ), uMix.z * ( .55 + .75 * ( hairN - .5 ) + .5 * ( n2.a - .5 ) ) * ( 1. - pt ) * ( 1. - .8 * hd ) * smoothstep( .38, .55, P.y ) );",
    "c = mix( c, vec3( .20, .09, .05 ), uMix2.x * smoothstep( .78, .86, n2.a ) * .8 );",
    // white: the face, the legs, patches
    "float e = ( n2.r - .5 ) * .10 + ( hairN - .5 ) * .05, w = 0.;",
    "if ( hd > .5 && v > -.16 ) {",
    "  w = max( w, uFace.x * smoothstep( .075, .055, length( vec2( ( t - .20 ) * .8, a + ( n1.a - .5 ) * .03 ) ) + e * .3 ) );",
    "  float bw = uFace.y * ( .050 + .035 * smoothstep( .55, .95, t ) + .018 * sin( t * 11. + uSeed * 9. ) ); w = max( w, step( .01, uFace.y ) * smoothstep( bw + .010, bw - .004, a + e * .25 ) * smoothstep( .10, .15, t ) );",
    "  w = max( w, uFace.z * smoothstep( .055, .040, length( vec2( ( t - .93 ) * .7, a ) ) + e * .3 ) );",
    "}",
    "float wl = P.x > 0. ? ( P.z < 0. ? uLegs.x : uLegs.y ) : ( P.z < 0. ? uLegs.z : uLegs.w ); w = max( w, step( .02, wl ) * smoothstep( wl + .008, wl - .006, P.y + e * .35 + .02 * sin( P.x * 60. + P.z * 40. ) ) * step( P.y, .5 ) );",
    "if ( uMix.w > 0. ) { vec3 r = vec3( P.x, P.y, P.z * 1.3 ) + uSeed; float m = texture2D( tNoise, r.xy * .55 + r.z * .37 ).r * .6 + texture2D( tNoise, r.zy * .8 + r.x * .5 ).r * .4; w = max( w, uMix.w * smoothstep( .008, -.008, abs( 0. ) + .485 - m + ( n2.r - .5 ) * .03 ) ); }",
    // a zebra: each part has its own run of stripes (upright on the ribs, swept round the quarters, across the neck, ringed on the legs, fine on the face); where two meet the bars fork
    "if ( uMix2.y > 0. ) { float wb = ( n1.r - .5 ) * 2.6 + ( n2.r - .5 ) * .7; vec4 k = vec4( smoothstep( -.17, -.33, P.x ), smoothstep( .30, .43, P.x ), smoothstep( .63, .50, P.y ), hd * smoothstep( -.03, .06, t ) );",
    "  float s = sin( P.x * 58. - ( P.y - .8 ) * 9. * clamp( P.x * 5., -1., 1. ) + wb ); s = mix( s, sin( P.y * 44. + P.x * 25. + wb ), k.x ); s = mix( s, sin( ( P.x * .56 + P.y * .83 ) * 62. + wb ), k.y ); s = mix( s, sin( P.y * 96. + wb * 1.3 ), k.z ); s = mix( s, sin( t * 58. + a * 30. * ( .5 - t ) + wb * .7 ), k.w );",
    "  float bl = smoothstep( -.17, .17, s + .06 - .35 * k.z * smoothstep( .3, .5, P.y ) ) * max( smoothstep( -.92, -.6, up ), step( P.y, .5 ) );",
    "  bl = max( bl, smoothstep( .018, .010, az ) * smoothstep( .5, .8, up ) * ( 1. - hd ) ); bl = max( bl, k.w * smoothstep( .80, .90, t ) ); c = mix( c, cPoint, clamp( bl, 0., 1. ) ); }",
    "c = mix( c, vec3( .54, .52, .48 ) * ( .88 + .18 * n1.r ) * ( .9 + .2 * hairN ), w );",
    // bare skin, pink under white; horn
    "vec3 sk = mix( cSkin * ( .8 + .5 * n2.a ), vec3( .47, .27, .22 ), w * hd ); float bare = M.b * ( vMark.x < .5 ? 1. : 0. );",
    "if ( P.y > .2 ) c = mix( c, sk, bare * .92 ); else { float ring = .5 + .5 * sin( P.y * 520. ); vec3 horn = mix( vec3( .045, .036, .03 ), vec3( .33, .25, .17 ), max( w, step( .02, wl ) * .85 ) ) * ( .75 + .35 * ring * n2.r + .3 * n1.r ); horn *= .8 + .4 * smoothstep( .0, .05, P.y ); c = mix( c, horn, smoothstep( .35, .65, bare ) ); }",
    "c *= ( .93 + .14 * hairN ) * mix( .42, 1.06, M.r );",
    "cbzGloss = ( 1. - .75 * w ) * ( .35 + .65 * n1.r ) * mix( .35, 1., M.r ) * ( .8 + .4 * hairN ); if ( bare > .5 ) cbzGloss = hd > .5 ? .5 : .55;",
    // ears: dark rims, soft pale hair inside
    "if ( vMark.x > .5 && vMark.x < 1.5 ) { float s = vUv0.y < .5 ? vUv0.y * 2. : vUv0.y * 2. - 1.; c = mix( mix( cBody, cBack, .5 ), cPoint, uMix.x * smoothstep( .5, 1., max( s, abs( vUv0.x - .5 ) * 2. * .9 ) ) * .85 ) * ( .85 + .3 * hairN ); if ( vUv0.y > .5 ) { float mid = 1. - abs( vUv0.x - .5 ) * 2.; c = mix( cSkin * .55, cBelly * .75, clamp( .15 + .5 * hairN * ( 1. - mid ) + .55 * s * s, 0., 1. ) ) * mix( 1., .35, mid * ( 1. - s ) ); } cbzGloss = .25; }",
    "if ( vMark.x > 1.5 ) { vec2 r = ( vUv0 - .5 ) * 2.; float d = length( r ), pu = length( r * vec2( .95, 2.1 ) ); c = mix( vec3( .052, .024, .012 ), vec3( .10, .048, .022 ), smoothstep( .35, .62, d ) ); c = mix( vec3( .004, .004, .006 ), c, smoothstep( .40, .50, pu ) ); c = mix( c, vec3( .012 ), smoothstep( .66, .74, d ) ); cbzGloss = 2.4; }",
    "cbzFur = vMark.x < .5 ? 1. - .8 * bare : 1.; cbzSheen = mix( vec3( .55 ), c / max( .02, max( c.r, max( c.g, c.b ) ) ), .55 );",
    "c = mix( c, c * .62, uWet ); cbzGloss += uWet * .5; diffuseColor.rgb = c; }",
  ].join("\n");
  // a short thin coat over a trained dog
  const DOG = [
    "{ vec3 P = vHome; float az = abs( P.z ); vec3 M = texture2D( tMask, vUv0 ).rgb; vec2 q = vec2( P.x + P.z * .41, P.y + P.z * .77 ) * 1.6 + uSeed;",
    "vec4 n1 = texture2D( tNoise, q * 1.3 ), n2 = texture2D( tNoise, q * 6.1 ); float hairN = texture2D( tNoise, vec2( P.x * 14. + P.y * 5. + P.z * 9., P.y * 52. - P.x * 13. ) ).b, up = vHomeN.y;",
    "vec2 h = P.xy - uHead.xy; float t = ( h.x * uHead.z - h.y * uHead.w ) / .335, v = ( h.x * uHead.w + h.y * uHead.z ) / .335, a = az / .335; float hd = smoothstep( -.10, .08, t - 2.2 * max( 0., - v - .36 ) ) * step( .95, P.y ) * step( .45, P.x ), tl = smoothstep( -.455, -.47, P.x );",
    "vec3 c = mix( cBody, cBack, smoothstep( .0, .95, up ) * .8 ); c = mix( c, cBelly, smoothstep( .2, -.8, up ) * smoothstep( 1.1, .6, P.y ) * .85 ); c = mix( c, cBelly, smoothstep( -.24, -.30, P.x ) * smoothstep( .75, .60, P.y ) * smoothstep( .0, -.5, vHomeN.x ) * .4 * ( 1. - tl ) ); c *= .90 + .20 * n1.r;",
    // brindle: thin broken bars that hang from the back, ring the legs and lean with the ribs
    "if ( uMix2.y > 0. ) { float wv = ( n1.r - .5 ) * .10; float bx = texture2D( tNoise, vec2( P.x * 3.7 + P.y * .50 * sign( P.x + .08 ) + wv * 1.6 + uSeed, P.y * .62 + az * 1.1 ) ).a, by = texture2D( tNoise, vec2( P.y * 3.6 + P.x * .5 + wv * 1.5 + uSeed, atan( P.z - ( P.x > 0. ? .073 : .084 ) * sign( P.z ), P.x - ( P.x > 0. ? .26 : -.40 ) ) * .09 ) ).a, bn = texture2D( tNoise, vec2( ( P.x * .67 + P.y * .74 ) * 3.7 + wv * 1.5, ( P.y * .67 - P.x * .74 ) * .6 + az * .8 + uSeed ) ).a; float s = mix( bx, bn, smoothstep( .30, .42, P.x ) * step( .7, P.y ) ); s = mix( s, by, max( smoothstep( .62, .50, P.y ) * ( 1. - tl ), tl * smoothstep( .85, .7, P.y ) ) ); s += ( hairN - .5 ) * .10 + ( n2.r - .5 ) * .05; c = mix( c, cPoint, smoothstep( .44, .60, s ) * uMix2.y * mix( .92, .6, hd ) ); }",
    "c = mix( c, cPoint, M.g * uMix.x );",
    // white: feet, tail tip, chest, a blaze and a collar; or most of the dog
    "float e = ( n2.r - .5 ) * .06 + ( hairN - .5 ) * .03, w = 0.; float wl = P.x > 0. ? ( P.z < 0. ? uLegs.x : uLegs.y ) : ( P.z < 0. ? uLegs.z : uLegs.w ); w = max( w, step( .02, wl ) * smoothstep( wl + .012, wl - .008, P.y + e * .6 + .02 * sin( P.x * 70. + P.z * 50. ) ) * step( P.y, .45 ) * ( 1. - tl ) );",
    "w = max( w, uFace.y * max( smoothstep( .055 + .03 * smoothstep( .5, .9, t ), .035, a + e * .3 ) * smoothstep( .05, .12, t ) * step( -.17, v ), 0. ) );",
    "w = max( w, uFace.x * smoothstep( .012, -.012, abs( ( P.x * .67 + P.y * .74 ) - 1.10 ) - .055 + e ) * ( 1. - hd ) * step( .3, P.x ) );",
    "w = max( w, max( uFace.x, uFace.y ) * smoothstep( .02, -.02, .30 - P.x + ( P.y - .60 ) * .9 + az * 1.2 + e ) * step( P.y, .85 ) * smoothstep( .53, .57, P.y ) );",
    "w = max( w, step( .02, max( max( uLegs.x, uLegs.y ), max( uMix.w, uFace.x ) ) ) * tl * smoothstep( .40, .37, P.y + e ) );",
    "if ( uMix.w > 0. ) { vec3 r = vec3( P.x, P.y, P.z * 1.4 ) * 1.5 + uSeed * 1.37; float m = texture2D( tNoise, r.xy * .5 + r.z * .37 ).r * .6 + texture2D( tNoise, r.zy * .7 + r.x * .45 ).r * .4; m += .12 * hd - .16 * smoothstep( .62, .45, P.y ); w = max( w, uMix.w * smoothstep( .010, -.010, m - .56 + ( n2.r - .5 ) * .03 ) ); }",
    "vec3 wc = vec3( .60, .575, .53 ) * ( .9 + .18 * n1.r ); wc = mix( wc, vec3( .16, .14, .14 ), smoothstep( .80, .90, n2.a ) * .35 * uMix.w ); c = mix( c, wc, w );",
    // thin skin shows on the belly and inside the thighs; black nose, lips, rims; pads and nails
    "float thin = smoothstep( .05, -.75, up ) * smoothstep( .74, .62, P.y ) * smoothstep( .42, .56, P.y ) * ( 1. - tl ); c = mix( c, mix( c, vec3( .42, .25, .20 ), .45 ), thin ); vec3 sk = mix( cSkin * ( .7 + .5 * n2.a ), cSkin, .4 ); float bare = M.b * ( vMark.x < .5 ? 1. : 0. ); c = mix( c, P.y > .2 ? sk * .7 : mix( vec3( .05, .042, .038 ), vec3( .30, .22, .17 ), w * .5 ), bare );",
    "c *= ( .94 + .12 * hairN ) * mix( .40, 1.06, M.r ); cbzGloss = ( 1. - .6 * w ) * ( .45 + .55 * n1.r ) * mix( .35, 1., M.r ) * ( .8 + .4 * hairN ); if ( bare > .5 ) cbzGloss = 1.3;",
    "if ( vMark.x > .5 && vMark.x < 1.5 ) { float s = vUv0.y < .5 ? vUv0.y * 2. : vUv0.y * 2. - 1.; c = mix( mix( cBody, cBack, .6 ), cPoint, .25 + .45 * s * uMix.x + .3 * uMix2.y ) * ( .85 + .3 * hairN ); if ( uMix.w > .5 && n1.r > .55 ) c = mix( c, wc, .8 ); if ( vUv0.y > .5 ) c = mix( vec3( .34, .19, .16 ), c, .35 + .3 * hairN ) * mix( .5, 1., s ); cbzGloss = .3; }",
    "if ( vMark.x > 1.5 ) { vec2 r = ( vUv0 - .5 ) * 2.; float d = length( r ); c = mix( vec3( .060, .026, .011 ), vec3( .022, .010, .006 ), smoothstep( .42, .60, d ) ); c = mix( vec3( .004, .004, .006 ), c, smoothstep( .27, .33, d ) ); c = mix( c, vec3( .30, .27, .25 ), smoothstep( .62, .68, d ) ); cbzGloss = 2.4; }",
    "cbzFur = vMark.x < .5 ? .8 - .7 * bare : .8; cbzSheen = mix( vec3( .55 ), c / max( .02, max( c.r, max( c.g, c.b ) ) ), .5 ); c = mix( c, c * .62, uWet ); cbzGloss += uWet * .5; diffuseColor.rgb = c; }",
  ].join("\n");
  const HAIR = [
    "{ vec4 h = texture2D( map, vUv0 ); float tip = vMark.y, L = h.r; float lod = clamp( length( fwidth( vUv0 * 512. ) ) * .25, 0., 1. );",
    "if ( h.a * ( 1. + lod * .6 ) < .42 ) discard;",
    "float k = texture2D( tNoise, vec2( vMark.z * 3.1 + uSeed, tip * .3 ) ).r;",
    "vec3 c = cMane * ( .50 + .95 * L ) * ( .82 + .4 * k ); c = mix( c, c * 1.25 + .012, tip * .5 ); c = mix( c, cBody * .9, uMix2.z * step( vMark.x, 3.5 ) * ( 1. - tip ) * .6 );",
    "c = mix( c, vec3( .80, .775, .73 ) * ( .6 + .5 * L ), uMix.w * step( .56, texture2D( tNoise, vec2( vMark.z * .9 + uSeed * 1.7, vMark.x ) ).r ) );",
    "c *= mix( .62, 1., smoothstep( 0., .25, tip ) ); cbzGloss = .30 + .7 * L * L; diffuseColor.rgb = c; diffuseColor.a = 1.; }",
  ].join("\n");
  function material(kind, hair, U) {
    const m = new THREE.MeshPhongMaterial({ specular: hair ? 0x24211e : 0x211d19, shininess: hair ? 22 : 11, side: hair ? THREE.DoubleSide : THREE.FrontSide });
    if (hair) m.map = pic("hair.webp"); else { m.normalMap = pic(kind + "_n.webp"); m.normalScale.set(1, 1); }
    m.name = hair ? "sculpt-hair" : "sculpt-coat"; m.defines = hair ? { SCULPT_HAIR: 1 } : { SCULPT_SKIN: 1 };
    m.onBeforeCompile = function (sh) {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", HEAD_V + "varying vec2 vUv0;\n")
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvMark = mark; vHome = home; vHomeN = normal; vUv0 = uv;")
        .replace("#include <skinning_vertex>", "#include <skinning_vertex>\n#ifdef SCULPT_HAIR\n{ float s = mark.y * mark.y; float f = sin( uT * 5.1 + mark.z * 23. + mark.y * 2.6 ) * .5 + sin( uT * 8.3 + mark.z * 51. ) * .5; transformed += uSway.xyz * s + vec3( .0, .25, 1. ) * f * s * uSway.w; }\n#endif");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", HEAD_F + "varying vec2 vUv0;\n")
        .replace("#include <map_fragment>", hair ? HAIR : kind === "greyhound" ? DOG : SKIN)
        .replace("#include <specularmap_fragment>", "float specularStrength = cbzGloss;")
        .replace("#include <normal_fragment_maps>", hair ? "normal = normalize( vNormal + vec3( 0., .25, 0. ) );" : "#include <normal_fragment_maps>\nif ( vMark.x > .5 ) normal = nonPerturbedNormal;\nif ( vMark.x < 1.5 ) { vec2 fq = vec2( vHome.x * 11. + vHome.y * 4. + vHome.z * 6., vHome.y * 47. - vHome.x * 13. + vHome.z * 21. ); float ff = clamp( 1.4 - length( fwidth( fq ) ) * 26., 0., 1. ); vec3 fn = vec3( texture2D( tNoise, fq ).b, texture2D( tNoise, fq * 1.7 + .3 ).b, texture2D( tNoise, fq * 1.3 + .6 ).b ) - .5; normal = normalize( normal + fn * ( .10 + .34 * ff ) * cbzFur ); }")
        .replace("#include <lights_phong_fragment>", "#include <lights_phong_fragment>\n#ifdef SCULPT_SKIN\nmaterial.specularColor *= cbzSheen;\n#endif\nif ( vMark.x > 1.5 && vMark.x < 2.5 ) { material.specularShininess = 160.; material.specularColor = vec3( .9 ); }");
    };
    m.customProgramCacheKey = function () { return "sculpt" + (hair ? "h" : kind === "greyhound" ? "d" : "s"); };
    return m;
  }

  /* its own colours and hair */
  function dress(rig, spec) {
    const c = COATS[spec.coat] || COATS.bay, mk = spec.marks || {}, f = FACE[mk.face || "none"] || FACE.none, l = mk.legs || [0, 0, 0, 0], N = KINDS[rig.T.sculpt], S = { value: 0 };
    const U = rig.coat = {
      tMask: { value: pic(rig.T.sculpt + "_m.webp") }, tNoise: { value: noise() }, cBody: { value: col(c.body) }, cBack: { value: col(c.back) }, cBelly: { value: col(c.belly) }, cPoint: { value: col(c.point) }, cSkin: { value: col(c.skin) }, cMane: { value: col(spec.mane || c.mane || 0) },
      uMix: { value: new THREE.Vector4(c.pts, c.dapple || 0, c.roan || 0, c.patch || 0) }, uMix2: { value: new THREE.Vector4(c.fleck || 0, c.stripe || 0, spec.coat === "buckskin" ? .4 : 0, 0) },
      uFace: { value: new THREE.Vector3(f[0], f[1], f[2]) }, uLegs: { value: new THREE.Vector4(l[0], l[1], l[2], l[3]) }, uHead: { value: new THREE.Vector4(N.poll[0], N.poll[1], N.hx[0], N.hu[0]) },
      uSeed: { value: ((spec.seed || 0) * .61803) % 7 }, uWet: { value: 0 }, uSway: { value: new THREE.Vector4(0, 0, 0, .004) }, uT: S,
    };
    const M = rig.mesh; M.material = material(rig.T.sculpt, false, U); if (spec.race) M.material.shininess = 17;
    if (rig.T.hair) {
      const h = rig.hair = new THREE.SkinnedMesh(rig.T.hair[0], material(rig.T.sculpt, true, U)); h.bindMode = "detached"; h.bind(M.skeleton, new THREE.Matrix4()); h.boundingSphere = rig.T.sphere; h.boundingBox = null; h.name = "hair"; h.scale.copy(M.scale); h.castShadow = true;
      rig.group.add(h); h.onBeforeRender = function () { S.value = performance.now() * .001 % 1000; };
    }
    rig.look = spec; return rig;
  }
  // ================================================================ WHAT A DOG RACES IN
  /* the colours of the eight boxes, and the number big on both sides */
  const BOX = [["#c4161c", "#fff"], ["#1c3f9e", "#fff"], ["#e9e7e0", "#111"], ["#0d7a3e", "#fff"], ["#17171a", "#f2d21b"], ["#f0c417", "#111"], ["#0d7a3e", "#111", "#e9e7e0"], ["#17171a", "#fff", "#f0c417"]], JACKET = {};
  function jacketMat(n) {
    n = clamp(Math.round(n) || 1, 1, 8); if (JACKET[n]) return JACKET[n];
    const c = document.createElement("canvas"), x = c.getContext("2d"), q = BOX[n - 1]; c.width = c.height = 512; x.fillStyle = q[0]; x.fillRect(0, 0, 512, 512);
    if (q[2]) { x.fillStyle = q[2]; if (n === 7) for (let i = 0; i < 9; i++) x.fillRect(i * 64 + 6, 0, 32, 512); else { x.fillRect(96, 0, 34, 512); x.fillRect(382, 0, 34, 512); } }
    if (n === 7) { x.fillStyle = "#e9e7e0"; x.fillRect(166, 76, 180, 232); }
    x.fillStyle = q[1]; x.font = "900 300px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.save(); x.translate(256, 196); x.scale(1, .82); x.fillText(String(n), 0, 0); x.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t._shared = true;
    const m = JACKET[n] = new THREE.MeshPhongMaterial({ map: t, side: THREE.DoubleSide, specular: 0x1c1c1f, shininess: 14 }); m.name = "race-jacket"; m._shared = true;
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 mark;\nvarying float vHem;").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvHem = mark.y;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHem;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( .012 ), smoothstep( .62, .72, vHem ) );");
    };
    m.customProgramCacheKey = function () { return "race-jacket"; };
    return m;
  }
  let wireM = null;
  /* a part of the bake worn by this one animal: skinned on the bones it already has */
  function wear(rig, name, mat, uv) {
    const T = rig.T, G = T.worn || (T.worn = {}); let g = G[name];
    if (!g) {
      g = G[name] = empty(); g.boundingSphere = T.sphere;
      const fill = function (d) { build(g, T.sculpt, (KINDS[T.sculpt].builds || BUILD)[T.key.split("|")[1]], d, [name]); if (uv) uv(g); g.boundingSphere = T.sphere; };
      const F = file(T.sculpt); if (F.data) fill(F.data); else F.wait.push(fill);
    }
    const m = new THREE.SkinnedMesh(g, mat); m.bindMode = "detached"; m.bind(rig.mesh.skeleton, new THREE.Matrix4()); m.boundingSphere = T.sphere; m.scale.copy(rig.mesh.scale); m.castShadow = true; m.name = name; rig.group.add(m); return m;
  }
  /* off for a dog that is not racing (number 0) */
  function silks(rig, number, muzzle) {
    const R = rig.silks || (rig.silks = {});
    if (number) {
      if (!R.jacket) R.jacket = wear(rig, "jacket", jacketMat(number), function (g) { const u = g.attributes.uv, h = g.attributes.home, half = h.count / 2; for (let i = half; i < h.count; i++) u.setX(i, 1 - u.getX(i)); for (let i = 0; i < u.count; i++) u.setY(i, 1 - u.getY(i)); });
      R.jacket.material = jacketMat(number); R.jacket.visible = true;
    } else if (R.jacket) R.jacket.visible = false;
    if (muzzle === false || (!number && muzzle == null)) { if (R.muzzle) R.muzzle.visible = false; }
    else { if (!R.muzzle) R.muzzle = wear(rig, "muzzle", wireM || (wireM = Object.assign(new THREE.MeshPhongMaterial({ color: 0x0b0b0c, specular: 0x666666, shininess: 40, side: THREE.DoubleSide }), { name: "muzzle", _shared: true }))); R.muzzle.visible = true; }
  }
  /* near and far shape */
  function lod(rig, far) { rig.mesh.geometry = rig.T.geo[far ? 1 : 0]; if (rig.hair) rig.hair.geometry = rig.T.hair[far ? 1 : 0]; }

  CBZ.animalMesh = { KINDS: KINDS, BUILD: BUILD, COATS: COATS, FACES: FACES, template: template, ready: ready, dress: dress, pick: pick, lod: lod, file: file, bend: bend, build: build, noise: noise, wear: wear, silks: silks };
})();
