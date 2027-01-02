/* ============================================================
   city/outfitter.js: CBZ.outfitter, THE WESTERN STORE AND ITS PENS.

   A plank front higher than the house behind it, a boardwalk, a boot on a
   pole you see from the road. Inside: boots by the wall, hats on their pegs,
   snap shirts and jackets hanging, jeans folded, saddles on racks, bridles,
   blankets, a counter with somebody behind it. Beside it an alley between
   pens with horses for sale in them (city/horsetrade.js).
   The county's adoption yard is the plain end of the same thing: steel
   panels, a shed, a table and a ranger.

     CBZ.outfitter.store({ id, name, sub, root, x, z, q, deals, markup, tone })
     CBZ.outfitter.yard({ id, name, root, x, z, q, deals })
     CBZ.outfitter.SIZE    what each needs, metres either way from its middle
   Local frame (city/outskirts_kit.js): -z is the road side, q quarter turns.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game, PI = Math.PI, HAND = !!CBZ.isMobileDevice, PHONE = CBZ.deviceClass === "phone";
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + (b || 0) * 311.7) * 43758.5453; return v - Math.floor(v); };
  const usd = (n) => "$" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const kit = () => (CBZ.outskirts && CBZ.outskirts.Frame && CBZ.airfieldParts ? CBZ.outskirts : null);
  const ALL = [], SIZE = { store: { x: 23.5, z0: -31, z1: 25 }, yard: { x: 16, z0: -15, z1: 15 } };

  /* ---- PAINTED BOARDS: one canvas a place, a rectangle for each ------------- */
  function Boards(w, h) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const x = cv.getContext("2d"), P = [], N = [], U = [], I = [];
    return {
      cv, x,
      quad(cx, cy, cz, bw, bh, yaw, r) {
        const c = Math.cos(yaw), s = Math.sin(yaw), o = P.length / 3;
        for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(cx + c * a * bw / 2, cy + b * bh / 2, cz - s * a * bw / 2); N.push(s, 0, c); U.push((r[0] + (a + 1) / 2 * r[2]) / w, 1 - (r[1] + (1 - b) / 2 * r[3]) / h); }
        I.push(o, o + 1, o + 2, o, o + 2, o + 3);
      },
      mesh(night) {
        const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); G.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I);
        const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; const m = new THREE.MeshLambertMaterial(Object.assign({ map: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }, night ? { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 } : {}));
        if (night && CBZ.airfieldParts.glow) CBZ.airfieldParts.glow(m, 0, night); return new THREE.Mesh(G, m);
      },
    };
  }
  // letters as a sign painter lays them: a face, a shade under it, spaced out to the width
  function letter(x, s, cx, cy, w, px, face, shade, font) {
    x.textAlign = "center"; x.textBaseline = "middle"; const f = (p) => (font || "bold ") + p + "px " + (font ? "" : "") + "Rockwell, 'Roboto Slab', 'Bookman Old Style', Georgia, serif"; x.font = f(px); while (px > 10 && x.measureText(s).width > w) x.font = f(--px);
    if (shade) { x.fillStyle = shade; for (let i = Math.max(2, Math.round(px / 16)); i > 0; i--) x.fillText(s, cx + i, cy + i); } x.fillStyle = face; x.fillText(s, cx, cy); return px;
  }
  const planks = (x, X, Y, W, H, hex, n) => { x.fillStyle = hex; x.fillRect(X, Y, W, H); for (let i = 0; i < n; i++) { x.fillStyle = "rgba(0,0,0," + (.03 + .1 * hash(i, X)) + ")"; x.fillRect(X, Y + H * i / n, W, H / n - 1); x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(X, Y + H * (i + 1) / n - 2, W, 2); } for (let i = 0; i < W * H / 900; i++) { x.fillStyle = hash(i, 5) > .5 ? "rgba(255,240,210,.07)" : "rgba(0,0,0,.09)"; x.fillRect(X + hash(i, 1) * W, Y + hash(i, 2) * H, 14 + 60 * hash(i, 3), 1); } };
  const star = (x, cx, cy, r, f) => { x.fillStyle = f; x.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, q = i % 2 ? r * .42 : r; x[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); x.fill(); };

  /* ---- THE GROUND: gravel in front, trodden dirt in the pens, ragged at the edge ---- */
  let grit = null;
  function gritMap() {                                   // small stones and hoof-turned earth, three metres to a sheet
    if (grit) return grit; const n = 256, cv = document.createElement("canvas"); cv.width = cv.height = n; const x = cv.getContext("2d"); x.fillStyle = "#c9c9c9"; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 70; i++) { const X = hash(i, 21) * n, Y = hash(i, 22) * n, R = 12 + 34 * hash(i, 23), k = hash(i, 24) > .5 ? "255,255,255" : "0,0,0"; for (const ox of [0, -n, n]) for (const oy of [0, -n, n]) { if (X + ox < -R || X + ox > n + R || Y + oy < -R || Y + oy > n + R) continue; const q = x.createRadialGradient(X + ox, Y + oy, 0, X + ox, Y + oy, R); q.addColorStop(0, "rgba(" + k + ",.13)"); q.addColorStop(1, "rgba(" + k + ",0)"); x.fillStyle = q; x.fillRect(X + ox - R, Y + oy - R, R * 2, R * 2); } }
    for (let i = 0; i < 2600; i++) { const X = hash(i, 25) * n, Y = hash(i, 26) * n, R = .5 + 1.5 * Math.pow(hash(i, 27), 3); x.fillStyle = "rgba(0,0,0,.28)"; x.fillRect(X, Y + R * .6, R * 2, R); x.fillStyle = hash(i, 28) > .45 ? "rgba(255,255,255,.5)" : "rgba(60,50,40,.4)"; x.fillRect(X, Y, R * 2, R * 1.2); }
    grit = new THREE.CanvasTexture(cv); grit.wrapS = grit.wrapT = THREE.RepeatWrapping; grit.anisotropy = 8; return grit;
  }
  function ground(root, F, parts) {
    const P = [], C = [], N = [], I = [], U = [];
    for (const q of parts) {
      const nx = Math.max(2, Math.round((q.x1 - q.x0) / 1.25)), nz = Math.max(2, Math.round((q.z1 - q.z0) / 1.25)), o = P.length / 3, rgb = [q.hex >> 16 & 255, q.hex >> 8 & 255, q.hex & 255];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const e = q.hard ? 0 : 1, rag = (k) => (hash(k, 71 + q.x0) - .5) * 1.1 * e, x = q.x0 + (q.x1 - q.x0) * i / nx + (i === 0 || i === nx ? rag(j) : 0), z = q.z0 + (q.z1 - q.z0) * j / nz + (j === 0 || j === nz ? rag(i + 40) : 0), k = 1 + (hash(i * 1.7, j * 2.3) - .5) * .2 + (hash(Math.floor(i / 3), Math.floor(j / 3)) - .5) * .14;
        P.push(x, q.y || .012, z); U.push(x / 3, z / 3); N.push(0, 1, 0); C.push(...rgb.map((v) => Math.min(1, v / 255 * k)));
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = o + j * (nx + 1) + i; I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    }
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); G.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I);
    const m = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ vertexColors: true, map: gritMap(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); m.receiveShadow = true; m.userData.terrain = true; m.name = "outfitter ground"; F.under = m; return m;
  }

  /* ---- FENCES AND SHEDS (the pens here, and a home's paddock: city/homestable.js) ---- */
  // boards on posts from a to b: rails 5 x 15 cm, a post every two and a half metres
  function rails(F, ax, az, bx, bz, o) {
    o = o || {}; const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.5)), al = Math.abs(bx - ax) > Math.abs(bz - az), hs = o.hs || [.38, .78, 1.16, 1.5], w = o.key || "fence", pk = o.post || w;
    for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (o.pipe) F.cyl(pk, x, .86, z, .045, .045, 1.72, 8); else { const r = .085 + .012 * hash(x, z); F.cyl(pk, x, .84, z, r, r + .012, 1.68, 9); } }
    for (const h of hs) if (o.pipe) F.rod(w, ax, h, az, bx, h, bz, .026, 6); else for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1, s = o.side || 1, d = .1 * s; F.box(w, (x0 + x1) / 2 + (al ? 0 : d), h + (hash(x0 + h, z0) - .5) * .02, (z0 + z1) / 2 + (al ? d : 0), al ? L / n - .015 : .045, .15, al ? .045 : L / n - .015, 0, al ? 0 : (hash(z0, h) - .5) * .012, al ? (hash(x0, h) - .5) * .012 : 0); }
    if (!o.open) F.window(Math.min(ax, bx) - .1, Math.max(ax, bx) + .1, Math.min(az, bz) - .1, Math.max(az, bz) + .1, 0, 1.62, .1, 1.55);
  }
  // a steel tube gate, shut (or swung away: a radians)
  function gate(F, ax, az, bx, bz, a) {
    const L = Math.hypot(bx - ax, bz - az), h0 = Math.atan2(bz - az, bx - ax) + (a || 0), ux = Math.cos(h0), uz = Math.sin(h0), at = (d) => [ax + ux * d, az + uz * d], [ex, ez] = at(L - .12), [sx, sz] = at(.1);
    for (const y of [.32, .56, .82, 1.1, 1.4]) F.rod("steel", sx, y, sz, ex, y, ez, .02, 6); for (const d of [.1, L / 2, L - .12]) { const [x, z] = at(d); F.rod("steel", x, .3, z, x, 1.42, z, .023, 6); }
    if (!a) F.window(Math.min(ax, bx) - .06, Math.max(ax, bx) + .06, Math.min(az, bz) - .06, Math.max(az, bz) + .06, 0, 1.5, .1, 1.45);
  }
  /* A PEN'S GATE THAT OPENS: into the pen, flat along the rails beside it. All of a yard's are one shape drawn as often as there
     are gates. ix, iz: which way is in. out: the way from the gate to the road (city/horsetrade.js leads them along it). */
  const LEAF = 2.9;
  function penGate(F, ax, az, bx, bz, ix, iz, out) {
    const L = Math.hypot(bx - ax, bz - az), h0 = Math.atan2(bz - az, bx - ax), h1 = Math.atan2(iz, ix), P = (x, z) => { const w = F.w(x, z); return { x: w[0], z: w[1] }; }, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const col = F.window(Math.min(ax, bx) - .06, Math.max(ax, bx) + .06, Math.min(az, bz) - .06, Math.max(az, bz) + .06, 0, 1.5, .1, 1.45), y0 = col.y0, y1 = col.y1;
    const G = { k: 0, hinge: P(ax, az), mid: P(mx, mz), in: P(mx + ix * 4.1 + (bx - ax) / L * .35, mz + iz * 4.1 + (bz - az) / L * .35), out: out.map((q) => P(q[0], q[1])), n: (F.leaves || (F.leaves = [])).length };
    G.set = (k) => {
      G.k = k; const shut = k < .05; col.y0 = shut ? y0 : 1e9; col.y1 = shut ? y1 : 1e9 + 1; if (!F.leafMesh) return;
      const e = k * k * (3 - 2 * k), m = new THREE.Matrix4().makeRotationY(-(h0 + Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0)) * e)); m.scale(new THREE.Vector3(L / LEAF, 1, 1)).setPosition(ax, 0, az); F.leafMesh.setMatrixAt(G.n, m); F.leafMesh.instanceMatrix.needsUpdate = true;
    };
    F.leaves.push(G); return G;
  }
  function hangGates(F, M) {
    const K = CBZ.airfieldParts, Q = F.leaves, parts = []; for (const y of [.32, .56, .82, 1.1, 1.4]) parts.push(K.tube(.1, y, 0, LEAF - .12, y, 0, .02, 6)); for (const d of [.1, LEAF / 2, LEAF - .12]) parts.push(K.tube(d, .3, 0, d, 1.42, 0, .023, 6));
    const one = K.addMerged(new THREE.Group(), parts, M.steel, {}), I = F.leafMesh = new THREE.InstancedMesh(one.geometry, one.material, Q.length); one.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 34); I.castShadow = true; I.name = "pen gates"; for (const G of Q) G.set(0); return I;
  }
  // a tin roof on posts, low at the back
  function shed(F, x0, x1, z0, z1, hf, hb, side) {
    const nz = Math.max(1, Math.round((z1 - z0) / 3.6)), lo = side > 0 ? x1 : x0, hi = side > 0 ? x0 : x1;
    for (let i = 0; i <= nz; i++) { const z = z0 + (z1 - z0) * i / nz; F.box("timber", hi, hf / 2, z, .16, hf, .16); F.box("timber", lo, hb / 2, z, .16, hb, .16); F.solid(hi - .1, hi + .1, z - .1, z + .1, 0, hf); F.bar("timber", hi, hf + .08, z, lo, hb + .08, z, .07, .15); }
    F.box("timber", hi, hf + .02, (z0 + z1) / 2, .1, .2, z1 - z0 + .3); F.box("timber", lo, hb + .02, (z0 + z1) / 2, .1, .2, z1 - z0 + .3);
    for (let i = 1; i < 4; i++) { const t = i / 4; F.box("timber", hi + (lo - hi) * t, hf + (hb - hf) * t + .19, (z0 + z1) / 2, .09, .06, z1 - z0 + .3); }
    const w = Math.abs(x1 - x0) + .9, a = Math.atan2(hb - hf, lo - hi); F.box("tin", (x0 + x1) / 2, (hf + hb) / 2 + .26, (z0 + z1) / 2, w, .035, z1 - z0 + .9, 0, 0, side > 0 ? a : a - PI);
    // (the boards at the back of it)
    for (let y = .25; y < hb - .1; y += .3) F.box("boards", lo + (side > 0 ? .1 : -.1), y, (z0 + z1) / 2, .03, .27, z1 - z0); F.solid(lo - .15, lo + .15, z0, z1, 0, hb);
  }
  // a rack with hay in it, against whatever is at its back
  function hayrack(F, x, z, along, wall) {
    const X = along ? 1 : 0, L = 1.7; for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const d = -L / 2 + L * i / 10; F.rod("timber", x + (X ? d : s * .06), .62, z + (X ? s * .06 : d), x + (X ? d : s * .34), 1.32, z + (X ? s * .34 : d), .013, 5); }
    for (const s of [-1, 1]) { F.box("timber", x + (X ? 0 : s * .34), 1.34, z + (X ? s * .34 : 0), X ? L + .1 : .05, .07, X ? .05 : L + .1); F.box("timber", x + (X ? s * (L / 2) : 0), .66, z + (X ? 0 : s * (L / 2)), X ? .07 : .3, 1.32, X ? .3 : .07); }
    for (let i = 0; i < 22; i++) { const d = (hash(i, x) - .5) * (L - .2), y = .85 + .55 * hash(i, z + 2), o = (hash(i, 9) - .5) * .5 * (y - .5); F.box(i % 3 ? "hay" : "hayDk", x + (X ? d : o), y, z + (X ? o : d), .34, .16, .3, hash(i, 4) * 3, hash(i, 5) - .5, hash(i, 6) - .5); }
    for (let i = 0; i < 12; i++) F.box("hay", x + (hash(i, 31) - .5) * 2.2, .055, z + (wall ? .2 - hash(i, 32) * 1.3 : (hash(i, 32) - .5) * 2), .4, .02, .24, hash(i, 33) * 3);
    F.solid(x - (X ? L / 2 : .3), x + (X ? L / 2 : .3), z - (X ? .3 : L / 2), z + (X ? .3 : L / 2), 0, 1.4);
  }
  // a round stock tank, full
  function tank(F, x, z, r) { r = r || .75; F.cyl("galv", x, .31, z, r, r, .62, 22, 0, 0, true); F.cyl("galv", x, .06, z, r - .01, r - .01, .04, 22); for (const y of [.2, .42, .61]) F.put("galv", new THREE.TorusGeometry(r, .016, 5, 24).rotateX(PI / 2).translate(x, y, z)); F.cyl("water", x, .53, z, r - .02, r - .02, .01, 22); F.solid(x - r * .8, x + r * .8, z - r * .8, z + r * .8, 0, .62); }
  function bales(F, x, z, nx, ny, nz, along) { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) { if (j === ny - 1 && hash(i + x, k + z) < .3) continue; const w = along ? .5 : 1, d = along ? 1 : .5, X = x + (i - (nx - 1) / 2) * w + (hash(i, j + k) - .5) * .04, Z = z + (k - (nz - 1) / 2) * d, Y = .19 + j * .37; F.box((i + j + k) % 3 ? "hay" : "hayDk", X, Y, Z, w - .03, .355, d - .03, (hash(i + k, j) - .5) * .05); for (const s of [-.22, .22]) F.box("twine", X + (along ? 0 : s), Y, Z + (along ? s : 0), along ? w - .02 : .012, .362, along ? .012 : d - .02); } const W = nx * (along ? .5 : 1) / 2, D = nz * (along ? 1 : .5) / 2; F.solid(x - W, x + W, z - D, z + D, 0, ny * .37); }

  // a boot as tall as a man is wide, toe to +x, its sole at y 0 (metres over 1.9 high)
  const BOOT = [[-.42, .30], [-.40, 0], [-.13, 0], [-.10, .17], [.10, .10], [.40, .03], [.80, .02], [1.02, .05], [1.08, .12], [.98, .24], [.72, .33], [.46, .46], [.30, .66], [.24, .9], [.28, 1.3], [.36, 1.74], [.10, 1.60], [-.06, 1.58], [-.22, 1.62], [-.52, 1.80], [-.46, 1.3], [-.40, .84], [-.45, .56]];
  function bootSign(F, x, y, z, s, T) {
    const pts = BOOT.map(([a, b]) => new THREE.Vector2(a * s, b * s)), curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), true, "catmullrom", .32), out = curve.getPoints(90);
    const sh = new THREE.Shape(out.map((p) => new THREE.Vector2(p.x, p.y))), D = .22, G = new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 2, curveSegments: 4 }); G.translate(x, y, z - D / 2); F.put("bootHide", G);
    const tube = (P, key, r, zz, closed) => { const c = new THREE.CatmullRomCurve3(P.map(([a, b]) => new THREE.Vector3(x + a * s, y + b * s, zz)), !!closed, "catmullrom", .4); F.put(key, new THREE.TubeGeometry(c, P.length * 7, r, 6, !!closed)); };
    for (const k of [-1, 1]) {
      const zz = z + k * (D / 2 + .05); tube(BOOT, "neonA", .028, zz, true); tube([[-.43, .36], [-.1, .24], [.12, .17], [.5, .12], [1.04, .15]], "neonB", .018, zz);      // the welt
      for (const q of [0, .07]) tube([[-.36 + q, 1.46 - q], [-.33 + q, .95], [-.1, .8 + q], [.12 - q, .98], [.2 - q, 1.44 - q], [-.06, 1.3 - q * 2]], "neonB", .016, zz, true); tube([[.36, .5], [.52, .4], [.7, .3], [.66, .24], [.5, .28], [.38, .36]], "neonB", .014, zz);
      const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, r = (i % 2 ? .055 : .13) * s; st[i ? "lineTo" : "moveTo"](-Math.cos(a) * r, -Math.sin(a) * r); } const sg = new THREE.ExtrudeGeometry(st, { depth: .03, bevelEnabled: false }); sg.translate(x - .07 * s, y + 1.12 * s, zz - .015); F.put("neonA", sg);
    }
  }
  // the pole it stands on, and the board under it
  function polesign(F, B, x, z, r) {
    for (const s of [-.85, .85]) { F.cyl("iron", x, 3.1, z + s * 0, .001, .001, .01, 4); F.box("iron", x + s, 2.9, z, .16, 5.8, .16); F.solid(x + s - .1, x + s + .1, z - .1, z + .1, 0, 5.8); }
    F.box("iron", x, 5.75, z, 2.1, .12, .2); F.box("iron", x, 3.7, z, 2.1, .1, .2); F.box("signDk", x, 4.35, z, 2.9, 1.1, .2); for (const s of [-1, 1]) B.quad(x, 4.35, z + s * .108, 2.78, .98, s > 0 ? 0 : PI, r); bootSign(F, x - .35, 5.86, z, 1.55);
  }
  function trailer(F, x, z, hex) {                       // a stock trailer, its tongue toward -z
    const W = 1.95, L = 4.4, H = 1.95, y0 = .62; F.box("trailer", x, y0 - .06, z, W, .12, L); F.box("trailer", x, y0 + .45, z - L / 2, W, .95, .05); for (const s of [-1, 1]) { F.box("trailer", x + s * W / 2, y0 + .42, z, .05, .86, L); for (const h of [1.05, 1.35, 1.65, 1.93]) F.box("trailer", x + s * W / 2, y0 + h - .05, z, .05, .13, L); for (let i = 0; i <= 5; i++) F.box("trailerDk", x + s * (W / 2 + .03), y0 + H / 2, z - L / 2 + L * i / 5, .05, H, .06); F.box("trailerDk", x + s * (W / 2 + .13), .82, z + .35, .26, .06, 1.7); for (const q of [-.42, .42]) { F.cyl("tyre", x + s * (W / 2 + .14), .36, z + .35 + q, .36, .36, .22, 18, 0, PI / 2); F.cyl("galv", x + s * (W / 2 + .255), .36, z + .35 + q, .17, .17, .02, 12, 0, PI / 2); } }
    F.box("trailer", x, y0 + H, z, W + .1, .05, L + .1); for (const h of [1.2, 1.55, 1.9]) F.box("trailer", x, y0 + h - .05, z - L / 2, W, .13, .05); for (const h of [.1, .5, .9, 1.3, 1.85]) F.box("trailerDk", x, y0 + h, z + L / 2, W, .07, .05); for (const s of [-.9, 0, .9]) F.box("trailerDk", x + s, y0 + H / 2, z + L / 2, .06, H, .05);
    F.bar("trailerDk", x - .75, .5, z - L / 2, x, .5, z - L / 2 - 1.35, .09); F.bar("trailerDk", x + .75, .5, z - L / 2, x, .5, z - L / 2 - 1.35, .09); F.cyl("iron", x + .16, .36, z - L / 2 - .95, .03, .03, .72, 8); F.solid(x - 1.1, x + 1.1, z - L / 2 - .3, z + L / 2, 0, 2.6);
  }

  /* WOOD: grain drawn once, two metres to a sheet, laid the long way of every board and starting somewhere
     else on each (frame()). A board is one colour with its lines in it; the next one is a little other. */
  let grain = null; const WOODS = {};
  function grainMap() {
    if (grain) return grain; const n = 256, cv = document.createElement("canvas"); cv.width = cv.height = n; const x = cv.getContext("2d"); x.fillStyle = "#f2f2f2"; x.fillRect(0, 0, n, n);
    for (let i = 0; i < 16; i++) { x.fillStyle = "rgba(0,0,0," + (.02 + .1 * hash(i, 2)) + ")"; x.fillRect(0, i * 16, n, 16); }
    for (let i = 0; i < 420; i++) { const y = hash(i, 4) * n, w = 30 + 190 * hash(i, 5), X = hash(i, 6) * n; x.fillStyle = hash(i, 7) > .35 ? "rgba(30,15,0," + (.05 + .13 * hash(i, 8)) + ")" : "rgba(255,255,255,.12)"; for (const o of [0, -n]) x.fillRect(X + o, y, w, .6 + .9 * hash(i, 9)); }
    for (let i = 0; i < 2; i++) { const X = 40 + hash(i, 11) * 176, y = 40 + i * 118 + hash(i, 12) * 30; x.strokeStyle = "rgba(40,20,5,.2)"; for (let k = 0; k < 3; k++) { x.beginPath(); x.ellipse(X, y, 3 + k * 3, 1.4 + k * 1.3, 0, 0, 7); x.stroke(); } x.fillStyle = "rgba(40,20,5,.34)"; x.beginPath(); x.ellipse(X, y, 2.6, 1.5, 0, 0, 7); x.fill(); }
    grain = new THREE.CanvasTexture(cv); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.repeat.set(.5, .5); grain.anisotropy = 4; return grain;
  }
  const wood = (hex) => WOODS[hex] || (WOODS[hex] = new THREE.MeshLambertMaterial({ color: hex, map: grainMap() }));
  function frame(o) {
    const F = new CBZ.outskirts.Frame(o.root, o.x, o.y || 0, o.z, o.ry != null ? o.ry : (o.q || 0) * PI / 2), box = F.box; let n = 0;
    F.box = function (key, x, y, z, w, h, d, ry, rx, rz) {
      const G = box.call(F, key, x, y, z, w, h, d, ry, rx, rz), U = G.attributes.uv.array, a = hash(++n, 1) * 2, b = Math.floor(hash(n, 2) * 16) / 8; for (let f = 0; f < 6; f++) { const e = f < 2 ? [d, h] : f < 4 ? [w, d] : [w, h], turn = e[1] > e[0]; for (let i = f * 8; i < f * 8 + 8; i += 2) { const u = U[i], v = U[i + 1]; U[i] = (turn ? v : u) + a; U[i + 1] = (turn ? u : v) + b; } } return G;
    }; return F;
  }
  const dim = (hex, k) => { const f = (v) => Math.min(255, Math.round((v & 255) * k)); return f(hex >> 16) << 16 | f(hex >> 8) << 8 | f(hex); };
  // (out of doors the sun is strong: what stands in it is painted darker than what stands in the room)
  function mats(o) {
    const K = CBZ.airfieldParts, T = o.tone || {}, L0 = CBZ.outskirts.mats(), L = Object.assign({}, L0, { wood }), S = (h) => L0.paint(dim(h, .72)), D = (h) => wood(dim(h, .74));
    return Object.assign({ wall: D(T.wall || 0x8f4a30), batten: D(T.batten || 0x74391f), front: D(T.front || 0x9b7447), trim: S(T.trim || 0xeae2cd), roof: L.corr(0x6d5c50), tin: L.corr(0x97948c), timber: D(0x86694a), boards: D(0x8a6e4e), fence: D(T.fence || 0x9a8468), deck: D(0x9b7f5c), floor: L.wood(0x5e3d24), panel: L.wood(0x9a6c3c), shelf: L.wood(0x67401f), ceil: L.wood(0xa89a80), beam: L.wood(0x452d1b), inner: L.wood(0x7b3a28), dark: L.paint(0x2a1d14), floorLine: L.paint(0x4d3620), glass: L.glass(), iron: L.paint(0x26272a), steel: S(T.gate || 0x3d5f4a), galv: L.steel(0x9ba3a6), water: L.paint(0x3f5a5c),
      hay: S(0xa98a3c), hayDk: S(0x8f722c), twine: L.paint(0xd06a2c), signDk: L.paint(0x2c1a12), bootHide: S(0x7a3f1e), neonA: L.glow(0xffd08a, 1.1), neonB: L.glow(0xff6a4a, 1), bulb: L.glow(0xffe2ae, 1.3), tyre: L.paint(0x17171a), trailer: S(T.trailer || 0xb8bfc2), trailerDk: S(0x7f878c), brass: L.paint(0xb08d46), rug: L.paint(0x7a2a22), rugB: L.paint(0x2b4a5a), rugC: L.paint(0xd9c49a), curtain: L.paint(0x6b2320), conc: L.conc(0x9a948a), rope: L.paint(0xc9b182), leather: L.paint(0x5a3820), slat: S(0x6b767d), mirror: K.once ? K.once("outf|mirror", () => new THREE.MeshStandardMaterial({ color: 0xc8d2d8, metalness: .9, roughness: .12 })) : L.paint(0xaab4ba), white: L.paint(0xf0ece2), straw: L.paint(0xcdb26a) }, o.mats || {});
  }

  /* ---- THE STORE ----------------------------------------------------------- */
  const X0 = -20, X1 = 0, Z0 = -14, Z1 = 2, FY = .16, CEIL = 3.7, DX = -10, MID = -10;      // the room, its floor, the middle of its door
  function house(F, B, o, R) {
    const { wallX, wallZ } = CBZ.outskirts._parts, T = .18;
    F.box("conc", MID, FY / 2 - .01, (Z0 + Z1) / 2, X1 - X0 + .2, FY - .02, Z1 - Z0 + .2); F.box("floor", MID, FY - .01, (Z0 + Z1) / 2, X1 - X0, .02, Z1 - Z0); F.plat(X0 - .1, X1 + .1, Z0 - .1, Z1 + .1, FY);
    // ---- walls, battens over the joints, a window in each side
    const win = [{ x0: -18.2, x1: -12.9, y0: .55, y1: 2.75 }, { x0: DX - 1, x1: DX + 1, y0: 0, y1: 2.5 }, { x0: -7.1, x1: -1.8, y0: .55, y1: 2.75 }];
    wallX(F, "front", X0, X1, Z0, T, CEIL + .1, win, FY); wallX(F, "wall", X0, X1, Z1, T, CEIL + .1, [], FY); wallZ(F, "wall", Z0, Z1, X0, T, CEIL + .1, [], FY); wallZ(F, "wall", Z0, Z1, X1, T, CEIL + .1, [], FY);
    for (let z = Z0 + .3; z < Z1; z += .5) for (const x of [X0 - .11, X1 + .11]) F.box("batten", x, CEIL / 2 + .1, z, .04, CEIL, .07); for (let x = X0 + .3; x < X1; x += .5) F.box("batten", x, CEIL / 2 + .1, Z1 + .11, .07, CEIL, .04);
    // ---- the ridge runs back from the street, under the high front
    const RY = CEIL + 2.5, w = (X1 - X0) / 2 + .5, a = Math.atan2(RY - CEIL, w), Lr = Math.hypot(w, RY - CEIL) + .1;
    for (const s of [-1, 1]) F.box("roof", MID + s * w / 2, (RY + CEIL) / 2 + .16, (Z0 + Z1) / 2 + .35, Lr, .05, Z1 - Z0 + .9, 0, 0, -s * a); F.box("iron", MID, RY + .2, (Z0 + Z1) / 2 + .35, .4, .05, Z1 - Z0 + .9);
    F.put("wall", CBZ.airfieldParts.prism([[X0, CEIL], [X1, CEIL], [MID, RY + .05]], .12).translate(0, 0, Z1 - .06)); F.solid(X0 - .4, X1 + .4, Z0, Z1 + .4, CEIL, RY); F.box("ceil", MID, CEIL + .02, (Z0 + Z1) / 2, X1 - X0, .05, Z1 - Z0);
    // ---- the high front: planks laid flat, a stepped top, a cornice
    const zf = Z0 - .1, H = 7.1; for (let y = CEIL - .1, i = 0; y < H - .02; y += .28, i++) { const out = y > 6.2 ? 3.4 : 0; F.box(i % 3 ? "front" : "deck", MID, y + .14, zf, X1 - X0 + .5 - out * 2, .272, .1 + .012 * hash(i, 3)); }
    F.box("trim", MID, H + .08, zf - .06, X1 - X0 + .9 - 6.8, .2, .34); F.box("trim", MID, H - .1, zf - .05, X1 - X0 + .6 - 6.8, .12, .22); for (const s of [-1, 1]) { const c = MID + s * ((X1 - X0) / 2 + .25 - 1.7); F.box("trim", c, 6.36, zf - .05, 3.7, .18, .3); F.box("trim", MID + s * ((X1 - X0) / 2 + .25 - 3.4), 6.75, zf - .03, .16, .7, .18); F.box("trim", MID + s * ((X1 - X0) / 2 + .16), 3.2, zf - .02, .2, 6.2, .2); }
    for (let i = 0; i < 12; i++) F.box("trim", MID + (i - 5.5) * 1.1, H - .22, zf - .1, .14, .2, .16); for (const x of [-18, -14, -6, -2]) F.bar("timber", x, 6, Z0 + .1, x, CEIL + .3, Z0 + 2.2, .1); F.solid(X0 - .3, X1 + .3, zf - .1, zf + .1, CEIL, H);
    B.quad(MID, 5.32, zf - .075, 15.6, 1.75, PI, R.name); B.quad(MID, 4.16, zf - .075, 12.6, .5, PI, R.sub);
    // ---- the boardwalk under its own roof, posts and braces, lamps on goosenecks over the name
    const ZP = Z0 - 3; F.box("dark", MID, .05, (Z0 + ZP) / 2, X1 - X0 + .6, .08, 3); for (let x = X0 - .2; x < X1 + .3; x += .16) F.box("deck", x, FY - .02, (Z0 + ZP) / 2 - .02, .148, .04, 3.06); F.plat(X0 - .3, X1 + .3, ZP, Z0, FY);
    for (const x of [-19.9, -16, -12.1, -7.9, -4, -.1]) { F.box("timber", x, 1.6, ZP + .18, .17, 2.9, .17); F.solid(x - .1, x + .1, ZP + .08, ZP + .28, 0, 3); for (const s of [-1, 1]) if (x + s * .7 > X0 - .2 && x + s * .7 < X1 + .2) F.bar("timber", x, 2.35, ZP + .18, x + s * .62, 2.94, ZP + .18, .08); }
    F.box("timber", MID, 3.05, ZP + .18, X1 - X0 + .5, .2, .14); { const da = Math.atan2(.55, 3.3); F.box("tin", MID, 3.42, (Z0 + ZP) / 2 - .08, X1 - X0 + .9, .04, 3.4, 0, -da); for (let x = X0; x <= X1; x += 1.25) F.box("timber", x, 3.31, (Z0 + ZP) / 2 - .02, .07, .13, 3.2, 0, -da); }
    for (const x of [-16, -12, -8, -4]) { F.rod("iron", x, 6.5, zf - .1, x, 6.75, zf - .6, .018, 6); F.rod("iron", x, 6.75, zf - .6, x, 6.55, zf - .85, .018, 6); F.cyl("iron", x, 6.45, zf - .88, .07, .19, .18, 14, 0, 0, true); F.cyl("bulb", x, 6.4, zf - .88, .05, .05, .06, 10); }
    for (const x of [-15.5, -10, -4.5]) { F.cyl("iron", x, 3.02, Z0 - 1.4, .015, .015, .3, 6); F.cyl("iron", x, 2.84, Z0 - 1.4, .05, .2, .16, 14, 0, 0, true); F.cyl("bulb", x, 2.79, Z0 - 1.4, .06, .06, .06, 10); }
    // ---- windows with small panes, the doors folded back
    for (const q of [win[0], win[2]]) { const c = (q.x0 + q.x1) / 2, W = q.x1 - q.x0, y0 = q.y0 + FY, y1 = q.y1 + FY; F.glaze("glass", c, (y0 + y1) / 2, Z0, W, y1 - y0, .02); for (let i = 0; i <= 4; i++) F.box("trim", q.x0 + W * i / 4, (y0 + y1) / 2, Z0 - .03, i % 4 ? .045 : .12, y1 - y0 + .1, .12); for (const y of [y0 - .02, y0 + .72, y0 + 1.46, y1 + .02]) F.box("trim", c, y, Z0 - .03, W + .16, y < y0 || y > y1 ? .12 : .04, .12); F.box("trim", c, y0 - .1, Z0 - .12, W + .3, .06, .26); }
    F.box("trim", DX, 2.5 + FY + .08, Z0 - .04, 2.4, .18, .26); for (const s of [-1, 1]) { F.box("trim", DX + s * 1.08, 1.35, Z0 - .04, .16, 2.6, .26); const lx = DX + s * .97, z = Z0 + .55; F.box("panel", lx, FY + 1.22, z, .05, 2.44, .96); F.box("glass", lx, FY + 1.6, z, .06, 1.1, .6); for (const y of [.5]) F.box("shelf", lx, FY + y, z, .07, .7, .66); F.rod("brass", lx - s * .07, FY + .95, z + .33, lx - s * .07, FY + 1.35, z + .33, .014, 6); F.solid(lx - .04, lx + .04, z - .48, z + .48, 0, 2.5); }
    B.quad(DX, 2.98 + .16, Z0 - .2, 1.7, .3, PI, R.open);
    // ---- along the walk: a bench, barrels, a hitching rail with a trough
    F.box("deck", -14.4, .62, Z0 - .62, 2, .05, .42); F.box("deck", -14.4, 1.02, Z0 - .38, 2, .3, .04); for (const s of [-.85, .85]) { F.box("timber", -14.4 + s, .4, Z0 - .62, .07, .46, .4); F.box("timber", -14.4 + s, .85, Z0 - .39, .06, .7, .06); } F.solid(-15.4, -13.4, Z0 - .84, Z0 - .34, 0, .66);
    for (const [x, z] of [[-1.1, Z0 - .5], [-1.85, Z0 - .55]]) { F.cyl("shelf", x, .58, z, .25, .25, .84, 14); F.cyl("shelf", x, .58, z, .29, .29, .3, 14); for (const y of [.3, .86]) F.cyl("iron", x, y, z, .275, .275, .04, 14); F.solid(x - .27, x + .27, z - .27, z + .27, 0, 1); } B.quad(-1.1, 1.3, Z0 - .2, .5, .36, PI, R.feed);
    for (const x of [-18.6, -16.2]) { F.cyl("timber", x, .55, -18.6, .075, .085, 1.1, 9); F.solid(x - .08, x + .08, -18.7, -18.5, 0, 1.1); } F.rod("timber", -18.9, 1, -18.6, -15.9, 1, -18.6, .055, 8); F.solid(-18.8, -16, -18.66, -18.54, .8, 1.1); tank(F, -19.4, -19.6, .6);
  }
  // shelves, racks, tables, the counter: what the goods stand on
  function fittings(F, B, R) {
    const y0 = FY; const box = (k, x, y, z, w, h, d, a) => F.box(k, x, y0 + y, z, w, h, d, a || 0);
    // the boot wall: five shelves along the back
    for (let i = 0; i <= 8; i++) box("shelf", -17.6 + i * 1.5, 1.35, 1.6, .05, 2.7, .52); for (const y of [.12, .62, 1.12, 1.62, 2.12, 2.66]) box("shelf", -11.6, y, 1.6, 12.05, .04, .54); box("panel", -11.6, 1.4, 1.86, 12, 2.7, .02); box("dark", -11.6, .05, 1.62, 12, .1, .48); F.solid(-17.65, -5.55, 1.3, 1.9, 0, 2.8); B.quad(-11.6, y0 + 3.05, 1.87, 4.6, .56, PI, R.boots);
    { const x = -12.6; for (const s of [-.21, .21]) F.bar("timber", x + s, y0, .62, x + s, y0 + 2.75, 1.28, .05); for (let i = 1; i < 8; i++) F.rod("timber", x - .21, y0 + i * .34, .62 + i * .082, x + .21, y0 + i * .34, .62 + i * .082, .016, 6); }      // the ladder
    // the hat wall on the left, pegs; the mirror and the curtained booth behind it
    box("panel", -19.88, 1.7, -8.4, .03, 2.9, 7.4); for (const y of [.95, 1.62, 2.3]) box("shelf", -19.68, y - .12, -8.4, .36, .035, 7.3); box("shelf", -19.6, .4, -8.4, .5, .8, 7.3); F.solid(-19.95, -19.3, -12.1, -4.7, 0, 1); B.quad(-19.86, y0 + 3.2, -8.4, 3.4, .5, PI / 2, R.hats);
    box("trim", -19.86, 1.25, -3.2, .05, 2.2, 1.14); box("mirror", -19.82, 1.25, -3.2, .02, 2.04, .98); for (const s of [0, 1]) F.rod("iron", -19.9, y0 + 2.35, -2.2 + s * 1.9, -18.2, y0 + 2.35, -2.2 + s * 1.9, .016, 6); F.rod("iron", -18.2, y0 + 2.35, -2.2, -18.2, y0 + 2.35, -.3, .016, 6); for (let i = 0; i < 9; i++) F.cyl("curtain", -18.2 + .04 * Math.sin(i * 2.4), y0 + 1.28, -2.1 + i * .13, .075, .085, 2.05, 7);
    // the long rail down the middle: shirts on this side, jackets on that
    for (const x of [-15.4, -10, -4.6]) { box("timber", x, 1.05, -6.4, .1, 2.1, .1); box("timber", x, .04, -6.4, .12, .08, 1.1); F.solid(x - .07, x + .07, -6.95, -5.85, 0, .2); } box("timber", -10, 2.12, -6.4, 11.2, .1, .14); box("panel", -10, 1.2, -6.4, 10.8, 1.5, .04); for (const s of [-1, 1]) F.rod("iron", -15.4, y0 + 1.86, -6.4 + s * .3, -4.6, y0 + 1.86, -6.4 + s * .3, .015, 6); for (const x of [-15.4, -10, -4.6]) F.rod("iron", x, y0 + 1.86, -6.7, x, y0 + 1.86, -6.1, .015, 6); F.window(-15.5, -4.5, -6.75, -6.05, 0, 2.1, .1, .45); B.quad(-10, y0 + 2.42, -6.48, 3, .44, PI, R.shirts); box("shelf", -10, 2.42, -6.4, 3.1, .5, .08);
    // two tables of folded things
    for (const x of [-14.2, -6.6]) { box("panel", x, .82, -10.2, 2.7, .06, 1.15); box("shelf", x, .4, -10.2, 2.4, .04, .9); for (const s of [-1, 1]) for (const t of [-1, 1]) box("timber", x + s * 1.2, .4, -10.2 + t * .44, .1, .8, .1); F.solid(x - 1.35, x + 1.35, -10.8, -9.6, 0, .85); }
    // saddle racks down the right: two high, a peg board of bridles over them
    box("panel", -.12, 1.85, -7.9, .03, 2.9, 9.6); for (let i = 0; i < 4; i++) for (const y of [.62, 1.62]) { const z = -11.9 + i * 1.36; F.cyl("panel", -.72, y0 + y, z, .17, .17, .95, 12, 0, PI / 2); box("timber", -.42, y - .14, z, .6, .08, .1); F.bar("timber", -.2, y0 + y - .5, z, -.95, y0 + y - .16, z, .07); } box("shelf", -.4, .1, -9, .66, .2, 8); F.solid(-1.25, -.1, -12.6, -5.4, 0, 2); B.quad(-.14, y0 + 3.36, -9.8, 3, .45, -PI / 2, R.saddles);
    for (const y of [.5, .95, 1.4]) box("shelf", -.44, y, -4.4, .6, .04, 1.5); for (const s of [-.75, .75]) box("shelf", -.44, .75, -4.4 + s, .6, 1.5, .05); F.solid(-.76, -.1, -5.2, -3.6, 0, 1.5);
    // the counter in the back corner, its glass front with the buckles in it
    box("shelf", -3.4, .5, -1.7, 3.6, 1, .66); box("dark", -3.4, .06, -1.7, 3.64, .12, .7); box("panel", -3.4, 1.03, -1.7, 3.8, .06, .82); box("glass", -4.2, .72, -2.05, 1.9, .5, .02); box("white", -4.2, .5, -2, 1.86, .02, .1); F.solid(-5.3, -1.5, -2.1, -1.3, 0, 1.06); box("iron", -2.2, 1.18, -1.66, .42, .22, .36); box("iron", -2.2, 1.34, -1.56, .4, .16, .12); box("brass", -2.2, 1.12, -1.86, .3, .08, .02); box("rug", -4.4, 1.07, -1.7, .5, .02, .4);
    for (const y of [2.2]) { box("timber", -2.9, y, 1.84, 4.6, .1, .05); for (let i = 0; i < 5; i++) F.rod("iron", -4.8 + i * .95, y0 + y, 1.82, -4.8 + i * .95, y0 + y + .06, 1.66, .014, 6); } B.quad(-2.9, y0 + 2.85, 1.89, 3.6, .5, PI, R.chaps);
    // the plaster horse's step, a long bench to pull boots on, a jack beside it
    box("shelf", -11, .1, -2.9, 3.3, .2, 1.1); box("rug", -11, .21, -2.9, 3.36, .03, 1.16); F.solid(-12.6, -9.4, -3.4, -2.4, 0, 2.2);
    box("leather", -11.2, .46, -.55, 5.2, .1, .5); for (let i = 0; i < 9; i++) F.cyl("brass", -13.6 + i * .6, y0 + .46, -.81, .014, .014, .012, 8, PI / 2); for (const x of [-13.5, -11.2, -8.9]) box("timber", x, .2, -.55, .1, .42, .42); F.solid(-13.8, -8.6, -.8, -.3, 0, .52); box("timber", -7.9, .06, -.5, .34, .03, .12, .4); box("timber", -7.98, .03, -.47, .06, .06, .16, .4);
    // plank floor, beams, boards behind the rail
    for (let z = Z0 + .4; z < Z1; z += .4) F.box("floorLine", MID, FY + .002, z, X1 - X0 - .1, .003, .012); for (let i = 0; i < 40; i++) F.box("floorLine", X0 + .4 + hash(i, 3) * 19, FY + .002, Z0 + .6 + Math.floor(hash(i, 5) * 38) * .4, .01, .003, .4);
    for (const z of [-11.4, -8.2, -5, -1.8]) box("beam", MID, CEIL - .3, z, X1 - X0 - .1, .22, .16); for (const s of [-1, 1]) for (const y of [.62, .86, 1.1, 1.34, 1.58]) box("shelf", -10, y, -6.4 + s * .021, 10.7, .018, .006);
    // wagon wheel, horns, two lariats, rodeo bills
    { const z = -1.1, x = -19.8, Y = y0 + 3.05; F.put("timber", new THREE.TorusGeometry(.48, .04, 7, 28).rotateY(PI / 2).translate(x, Y, z)); F.cyl("timber", x, Y, z, .09, .09, .12, 10, 0, PI / 2); for (let i = 0; i < 12; i++) { const a = i * PI / 6; F.rod("timber", x, Y, z, x, Y + Math.sin(a) * .47, z + Math.cos(a) * .47, .016, 5); } }
    R.bills.forEach((r, i) => { const z = -12.9 + (i % 2) * 1.02, X = i < 2 ? -19.86 : -.14; B.quad(X, y0 + 2.05, i < 2 ? z : -1.9 + i * .85 - 1.6, .72, 1.04, i < 2 ? PI / 2 : -PI / 2, r); });
    // skirting
    box("shelf", X0 + .11, .08, -6, .04, .16, 16); box("shelf", X1 - .11, .08, -6, .04, .16, 16); box("shelf", MID, .08, Z1 - .11, 20, .16, .04); for (const x of [-15.5, -4.5]) box("shelf", x, .08, Z0 + .11, 9, .16, .04);
    // window floors for the dressed forms, a rug, lamps from the ceiling, horns over the door
    for (const c of [-15.55, -4.45]) { box("panel", c, .2, -13.2, 5.4, .4, 1.3); F.plat(c - 2.7, c + 2.7, -13.85, -12.55, FY + .4); }
    box("rug", -10, .012, -10.4, 2.2, .012, 4.4); box("rugC", -10, .016, -10.4, 1.7, .012, 3.8); box("rugB", -10, .02, -10.4, 1.3, .012, 3.4); for (let i = 0; i < 4; i++) { box("rug", -10, .025, -11.6 + i * .8, .5, .012, .5, PI / 4); box("rugC", -10, .029, -11.6 + i * .8, .24, .012, .24, PI / 4); }
    for (const [x, z] of [[-15, -9.5], [-10, -9.5], [-5, -9.5], [-15, -2.8], [-10, -2.8], [-4, -3]]) { F.rod("iron", x, y0 + CEIL - .2, z, x, y0 + 2.95, z, .01, 5); F.put("iron", new THREE.TorusGeometry(.42, .035, 6, 26).rotateX(PI / 2).translate(x, y0 + 2.9, z)); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + .4; F.rod("iron", x, y0 + 3.1, z, x + Math.cos(a) * .42, y0 + 2.9, z + Math.sin(a) * .42, .008, 4); F.cyl("bulb", x + Math.cos(a) * .42, y0 + 2.99, z + Math.sin(a) * .42, .035, .045, .12, 8); } }
    for (const s of [-1, 1]) { const c = new THREE.CatmullRomCurve3([[.05, 3.1], [.35, 3.14], [.7, 3.05], [.95, 3.2], [1.12, 3.5]].map(([a, b]) => new THREE.Vector3(DX + s * a, y0 + b, Z0 + .22))); F.put("white", new THREE.TubeGeometry(c, 20, .042, 7)); } F.cyl("leather", DX, y0 + 3.1, Z0 + .22, .075, .075, .22, 10, 0, PI / 2);
  }

  /* THE DARK IN THE CORNERS: where wall meets floor and ceiling, and under what stands on the floor. One mesh
     of black that thins to nothing. */
  function dusk(F) {
    const P = [], C = [], I = [], pt = (p, a) => { const w = F.w(p[0], p[2]); P.push(w[0], F.oy + p[1], w[1]); C.push(1, 1, 1, a); return P.length / 3 - 1; };
    const quad = (a, b, c, d, ka, kb, kc, kd) => { const i = [pt(a, ka), pt(b, kb), pt(c, kc), pt(d, kd)]; I.push(i[0], i[1], i[2], i[0], i[2], i[3]); };
    const fade = (a, b, v, k) => { const m = [v[0] * .35, v[1] * .35, v[2] * .35], at = (p, q) => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]; quad(a, b, at(b, m), at(a, m), k, k, k * .42, k * .42); quad(at(a, m), at(b, m), at(b, v), at(a, v), k * .42, k * .42, 0, 0); };
    const g = .05, lo = FY + .034, hi = CEIL - .012, x0 = X0 + .1, x1 = X1 - .1, z0 = Z0 + .1, z1 = Z1 - .1, W = [[[x0, z0], [x1, z0], [0, 1]], [[x1, z1], [x0, z1], [0, -1]], [[x0, z1], [x0, z0], [1, 0]], [[x1, z0], [x1, z1], [-1, 0]]];
    for (const [a, b, n] of W) {
      const q = (y, k) => [[a[0] + n[0] * k, y, a[1] + n[1] * k], [b[0] + n[0] * k, y, b[1] + n[1] * k]]; let [s, t] = q(lo, 0); fade(s, t, [n[0] * 1.5, 0, n[1] * 1.5], .55); [s, t] = q(hi, 0); fade(s, t, [n[0] * 2, 0, n[1] * 2], .5);
      if (n[1] === 1) continue;                         // (the street side is all windows)
      [s, t] = q(CEIL, g); fade(s, t, [0, -1.1, 0], .42); [s, t] = q(FY, g); fade(s, t, [0, .5, 0], .3); const u = [(b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]), (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1])]; for (const [e, d] of [[a, 1], [b, -1]]) fade([e[0] + n[0] * g, FY, e[1] + n[1] * g], [e[0] + n[0] * g, CEIL, e[1] + n[1] * g], [u[0] * d, 0, u[1] * d], .32);
    }
    for (const [x, z, w, d, k] of [[-14.2, -10.2, 2.4, .9, .5], [-6.6, -10.2, 2.4, .9, .5], [-10, -6.4, 11, .8, .5], [-11, -2.9, 3.4, 1.2, .5], [-11.2, -.55, 5.2, .5, .45], [-3.4, -1.7, 3.6, .7, .55], [-11.6, 1.6, 12, .6, .5], [-.5, -9, .8, 8, .5], [-19.6, -8.4, .6, 7.3, .5]]) {
      const e = .55, X = [x - w / 2 - e, x - w / 2 + .1, x + w / 2 - .1, x + w / 2 + e], Z = [z - d / 2 - e, z - d / 2 + .1, z + d / 2 - .1, z + d / 2 + e], y = FY + .036, A = [0, k, k, 0]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) quad([X[i], y, Z[j]], [X[i + 1], y, Z[j]], [X[i + 1], y, Z[j + 1]], [X[i], y, Z[j + 1]], Math.min(A[i], A[j]), Math.min(A[i + 1], A[j]), Math.min(A[i + 1], A[j + 1]), Math.min(A[i], A[j + 1]));
    }
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(C, 4)); G.setIndex(I); G.computeVertexNormals();
    const m = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ color: 0x140a04, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 1; m.name = "dusk"; return m;
  }

  /* THE PENS: an alley from the street, pens off both sides of it, a card on the rail before every horse */
  const AX0 = 3.2, AX1 = 7.4, PX1 = 21.8, PENS = [[-14, -5.4], [-5.4, 3.2], [3.2, 11.8], [11.8, 20.4]], BACK = [[4.4, 12.4], [12.4, 20.4]];
  function pens(F, o) {
    const cells = [], cell = (x0, x1, z0, z1, hx, hz, cx, cz, yaw, gate, by) => { const a = F.w(x0, z0), b = F.w(x1, z1), h = F.w(hx, hz), c = F.w(cx, cz); cells.push({ minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), hay: { x: h[0], z: h[1] }, card: { x: c[0], z: c[1], yaw: yaw + F.ry }, gate, by: by ? by.map((q) => { const w = F.w(q[0], q[1]); return { x: w[0], z: w[1] }; }) : [] }); };
    // from a gate at z: round into the alley, down the side of it where nobody stands, out under the sign
    const away = (x, z) => [[x, z - 1], ...(z > -8 ? [[6.5, z - 2.6], [6.5, -12.4]] : []), [5.3, -15.2], [5.3, -18.2]];
    // right of the alley: one pen, one horse, a roof over the far end
    rails(F, PX1, -14, AX1, -14); rails(F, AX1, 20.4, PX1, 20.4); shed(F, 17.4, PX1, -13.6, 20, 2.9, 2.25, 1);
    PENS.forEach(([a, b], i) => { if (i) rails(F, AX1, a, PX1 - .1, a); const G = penGate(F, AX1, a + .1, AX1, a + 3, 1, 0, away(5.6, a + 1.55)); rails(F, AX1, a + 3, AX1, b, { side: -1 }); hayrack(F, 20.2, (a + b) / 2 + 1, false); tank(F, 16.6, b - 1, .62); cell(AX1 + .4, 19.4, a + .3, b - .4, 19.2, (a + b) / 2 + 1, AX1 - .16, (a + 3 + b) / 2, -PI / 2, G); });
    // left of it, behind the store: two long pens, two horses in each
    rails(F, AX0, 4.4, X0, 4.4, { side: -1 }); rails(F, X0, 20.4, AX0, 20.4); shed(F, X0, -15.8, 4.7, 20.1, 2.9, 2.25, -1);
    BACK.forEach(([a, b], i) => { if (i) rails(F, X0 + .1, a, AX0, a); const G = penGate(F, AX0, b - .1, AX0, b - 2.9, -1, 0, away(5.4, b - 1.5)); rails(F, AX0, a, AX0, b - 2.9, { side: 1 }); hayrack(F, -18.4, (a + b) / 2, false); hayrack(F, -3.2, a + .75, true); tank(F, -8.4, b - .95, .7); cell(-7.4, AX0 - .4, a + 1.2, b - .4, -3.2, a + 1.9, AX0 + .16, a + 1.2, PI / 2, G); cell(-17.6, -9.2, a + .3, b - .4, -17.4, (a + b) / 2, AX0 + .16, a + 3.4, PI / 2, G, [[-8.4, b - 3.4]]); });
    // over the mouth of the alley: two poles, a beam, the name of the yard
    for (const x of [AX0 - .1, AX1 + .1]) { F.cyl("timber", x, 2.3, -15.2, .14, .16, 4.6, 10); F.solid(x - .16, x + .16, -15.36, -15.04, 0, 4.6); } F.rod("timber", AX0 - .9, 4.45, -15.2, AX1 + .9, 4.45, -15.2, .13, 10); for (const x of [4.3, 6.3]) F.rod("iron", x, 4.4, -15.2, x, 4, -15.2, .012, 5);
    bales(F, 12.4, -16.2, 3, 3, 2, false); return cells;
  }

  // (in pieces: a store was 90 ms in the step the haze gave it up)
  const store = CBZ.steps(function* (o) {
    const O = kit(); if (!O || !CBZ.horseTrade) return null; const F = frame(o), M = mats(o), B = Boards(HAND ? 1024 : 2048, HAND ? 1024 : 2048), k = B.cv.width / 2048, x = B.x; x.scale(k, k);
    const S = { id: o.id, name: o.name, o, F, root: o.root, kind: "outfitter", lot: null, cols: [], group: null, slots: [], held: null }, r = (a, b, c, d) => [a * k, b * k, c * k, d * k], R = {};
    // ---- the boards
    const bg = o.sign || "#6e2219", cream = "#f3e6c4", gold = "#e2b04a"; planks(x, 0, 0, 2048, 232, bg, 6); x.strokeStyle = gold; x.lineWidth = 7; x.strokeRect(16, 14, 2016, 204); star(x, 92, 116, 50, gold); star(x, 1956, 116, 50, gold); letter(x, o.name.toUpperCase(), 1024, 122, 1680, 168, cream, "#2a0f0a"); R.name = r(0, 0, 2048, 232);
    planks(x, 0, 240, 2048, 84, "#d8c49a", 2); letter(x, o.sub || "BOOTS   HATS   SADDLES   HORSES", 1024, 284, 1980, 62, "#3b1d12"); R.sub = r(0, 240, 2048, 84);
    planks(x, 0, 332, 1024, 360, "#2c1a12", 7); letter(x, "WESTERN WEAR", 512, 410, 960, 104, cream); letter(x, "SADDLES & TACK", 512, 520, 960, 92, gold); letter(x, "HORSES BOUGHT AND SOLD", 512, 622, 960, 66, cream); R.pole = r(0, 332, 1024, 360);
    const small = (n, X, Y, W, H, s, a, b) => { planks(x, X, Y, W, H, a, 2); letter(x, s, X + W / 2, Y + H / 2 + 2, W - 40, H * .66, b); R[n] = r(X, Y, W, H); };
    yield;
    small("boots", 1040, 332, 1000, 120, "BOOTS", "#3b2416", cream); small("hats", 1040, 460, 1000, 140, "HATS", "#3b2416", cream); small("shirts", 1040, 608, 1000, 140, "SHIRTS AND JACKETS", "#3b2416", cream); small("saddles", 0, 700, 1000, 140, "SADDLES AND TACK", "#3b2416", cream); small("chaps", 1040, 756, 1000, 140, "CHAPS", "#3b2416", cream); small("open", 0, 848, 700, 120, "COME IN", "#24452f", cream); small("feed", 720, 848, 300, 210, "FEED", "#d8c49a", "#3b1d12"); small("yard", 0, 1400, 2048, 150, "HORSES FOR SALE", bg, cream); small("ride", 0, 1560, 1400, 120, "ASK BEFORE YOU OPEN A GATE", "#d8c49a", "#3b1d12");
    yield;
    R.bills = [["RODEO", "SATURDAY", "BULLS  BRONCS  BARRELS", "#c23b22", "#f1e3bf"], ["ROPING", "NIGHTLY", "BRING YOUR OWN HORSE", "#1f4a5c", "#f1e3bf"], ["STOCK SALE", "THURSDAY", "NO CHECKS", "#d9a441", "#2a1a12"], ["LOST", "ONE GREY MARE", "ANSWERS TO NOTHING", "#ead9b0", "#2a1a12"]].map((q, i) => { const X = 1040 + (i % 4) * 250, Y = 904, W = 240, H = 346; x.fillStyle = q[3]; x.fillRect(X, Y, W, H); x.strokeStyle = q[4]; x.lineWidth = 4; x.strokeRect(X + 9, Y + 9, W - 18, H - 18); letter(x, q[0], X + W / 2, Y + 58, W - 44, 60, q[4]); if (i === 3) { x.strokeRect(X + 45, Y + 100, W - 90, 130); } else { star(x, X + W / 2, Y + 160, 58, q[4]); star(x, X + W / 2, Y + 160, 34, q[3]); } letter(x, q[1], X + W / 2, Y + 256, W - 40, 34, q[4]); letter(x, q[2], X + W / 2, Y + 300, W - 40, 19, q[4]); return r(X, Y, W, H); });
    yield; house(F, B, o, R); yield; fittings(F, B, R); yield; const cells = pens(F, o); B.quad((AX0 + AX1) / 2, 3.66, -15.2 - .05, 4, .62, PI, R.yard); B.quad((AX0 + AX1) / 2, 3.66, -15.2 + .05, 4, .62, 0, R.yard); F.box("signDk", (AX0 + AX1) / 2, 3.66, -15.2, 4.1, .7, .06); B.quad(AX1 + 2.9, 1.2, -14.17, 1.9, .24, PI, R.ride);
    yield;
    polesign(F, B, -21.3, -28.4, R.pole); trailer(F, 19.4, -21.5);
    yield;
    F.under = null; const land = ground(o.root, F, [{ x0: -23, x1: 23, z0: -30.6, z1: -13.8, hex: o.gravel || 0x4f483d }, { x0: -.2, x1: AX1 + 1, z0: -14.6, z1: 4.6, hex: 0x4b3f30, hard: 1, y: .007 }, { x0: AX0, x1: AX1, z0: 4.4, z1: 21, hex: 0x4b3f30, hard: 1, y: .007 }, { x0: AX1 - .8, x1: PX1 + .9, z0: -14.6, z1: 21, hex: o.dirt || 0x43321f, y: .018 }, { x0: X0 - .9, x1: AX0 + .8, z0: 3.8, z1: 21, hex: o.dirt || 0x43321f, y: .018 }]);
    yield;
    const grp = F.finish(M, { glass: false, neonA: false, neonB: false, bulb: false, water: false }); grp.name = "outfitter " + o.id; grp.userData.dynamic = true; grp.add(land, hangGates(F, M)); const bm = B.mesh(.75); bm.userData.outskirts = "boards"; grp.add(bm, dusk(F)); grp.updateMatrixWorld(true); S.shell = grp;
    yield;
    // ---- who is there, and what the city knows of it
    const P = (a, b) => { const w = F.w(a, b); return { x: w[0], z: w[1] }; }, yaw = (fx, fz) => { const d = F.dir(fx, fz); return Math.atan2(d[0], d[1]); }; S.P = P; S.yaw = yaw;
    crew(o, S, [["clerk", -3.3, -.75, 0, -1, "shop clerk", FY, "west_clerk"], ["trader", 2.3, -12.4, .5, -1, "horse trader", 0, "west_trader"], ["hand", 3.9, 14.9, 1, .3, "ranch hand", 0, "west_hand"], ["buyer", 4.4, -2, 1, -.1, "rancher", 0, "west_buyer"], ["shopper", -12.4, -7.8, .2, 1, "shopper", FY, null]]);
    const door = P(DX, Z0 - 1.2), mid = P(MID, (Z0 + Z1) / 2), a = P(X0, Z0), b = P(X1, Z1); S.cx = mid.x; S.cz = mid.z; S.rect = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
    S.lot = { cx: mid.x, cz: mid.z, w: 20, d: 16, kind: "outfitter", venue: true, town: o.town || null, building: { name: o.name, kind: "outfitter", door, shop: { kind: "outfitter", name: o.name } } }; Object.defineProperty(S.lot.building, "vendor", { configurable: true, get: () => { const p = S.crew.clerk && S.crew.clerk.ped; return p && !p.dead ? p : null; } });
    if (o.city) (o.city.venues || (o.city.venues = [])).push(S.lot); lamps(o, F, [[MID, -15.4, 2.8], [MID - 5, -9, 3], [MID + 5, -9, 3], [5.3, -15, 4.2], [-21.3, -28, 6]]);
    const gp = P(5.3, -18.2), dk = P(2.4, -13.6); S.dealer = CBZ.horseTrade.open({ id: o.id, name: o.name, kind: "sale", deals: o.deals || DEALS.sale, markup: o.markup, cells, gate: gp, desk: dk, root: o.root, y: o.y || 0, man: () => S.crew.trader && S.crew.trader.ped });
    CBZ.stable.place({ id: "yard:" + o.id, name: o.name, stalls: 0, x: gp.x, z: gp.z, mine: () => false });
    ALL.push(S); return S;
  });

  /* ---- THE COUNTY'S YARD: wild ones off the range, for a fee ------------------ */
  const yard = CBZ.steps(function* (o) {
    const O = kit(); if (!O || !CBZ.horseTrade) return null; const F = frame(o), M = mats(Object.assign({ tone: {} }, o)), B = Boards(1024, 512), x = B.x, S = { id: o.id, name: o.name, o, F, root: o.root, kind: "adopt", slots: [] };
    planks(x, 0, 0, 1024, 250, "#2f4a35", 5); x.strokeStyle = "#e8dcb8"; x.lineWidth = 5; x.strokeRect(12, 12, 1000, 226); letter(x, o.name.toUpperCase(), 512, 74, 960, 74, "#f3ead0"); letter(x, "WILD HORSE ADOPTION", 512, 150, 940, 62, "#e2b04a"); letter(x, "FROM $25. BRING A TRAILER OR A LOT OF PATIENCE", 512, 208, 940, 34, "#f3ead0"); planks(x, 0, 260, 1024, 120, "#e8e0c8", 2); letter(x, "THEY KICK. HANDS OUT OF THE PANELS", 512, 322, 960, 54, "#7a2320");
    yield;
    // two rows of three pens of tall steel panels, an aisle between them
    const cells = [], H6 = [.3, .6, .9, 1.2, 1.5, 1.8], pan = (a, b, c, d) => rails(F, a, b, c, d, { pipe: 1, key: "slat", hs: H6 }), W = 9.4;
    for (const s of [-1, 1]) { const zi = s > 0 ? 1.9 : -1.9, zo = s * 11; for (let i = 0; i <= 3; i++) pan(-14 + i * W, zi, -14 + i * W, zo); pan(-14, zo, -14 + 3 * W, zo); for (let i = 0; i < 3; i++) { const x0 = -14 + i * W; pan(x0 + 3.2, zi, x0 + W, zi); const G = penGate(F, x0 + .1, zi, x0 + 3.1, zi, 0, s, [[x0 + .8, -1], [-15, -1], [-16.4, 0]]); tank(F, x0 + 1.4, zo - s * 1.2, .7); const a = F.w(x0 + .3, Math.min(zi, zo) + .3), b = F.w(x0 + W - .3, Math.max(zi, zo) - .3), hx = x0 + 6, hz = zo - s * 1; for (let q = 0; q < 14; q++) F.box(q % 2 ? "hay" : "hayDk", hx + (hash(q, i) - .5) * 1.8, .12 + .12 * hash(q, 3), hz + (hash(q, i + 5) - .5) * .8, .4, .14, .34, hash(q, 7) * 3); const h = F.w(hx, hz), c = F.w(x0 + 6.2, zi - s * .1); cells.push({ minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]), hay: { x: h[0], z: h[1] }, card: { x: c[0], z: c[1], yaw: (s > 0 ? PI : 0) + F.ry }, gate: G, by: [] }); } }
    yield;
    // the ranger's shelter by the way in: a roof on four posts, a table, water, papers
    for (const [a, b] of [[-14.6, -14.6], [-10.6, -14.6], [-14.6, -12], [-10.6, -12]]) { F.box("timber", a, 1.25, b, .11, 2.5, .11); F.solid(a - .07, a + .07, b - .07, b + .07, 0, 2.5); } F.box("tin", -12.6, 2.62, -13.3, 4.7, .04, 3.4, 0, .06); F.box("panel", -12.6, .76, -13.6, 1.9, .05, .75); for (const s of [-.8, .8]) F.box("iron", -12.6 + s, .38, -13.6, .05, .74, .6); F.solid(-13.55, -11.65, -14, -13.2, 0, .8); F.box("white", -12.9, .8, -13.6, .3, .04, .22, .2); F.box("white", -12.3, .795, -13.7, .3, .02, .22, -.1); F.box("steel", -13.3, .93, -13.5, .24, .3, .24);
    for (const s of [-3.3, 3.3]) { F.box("timber", 4 + s, 1.7, -14, .16, 3.4, .16); F.solid(3.9 + s, 4.1 + s, -14.1, -13.9, 0, 3.4); } F.box("signDk", 4, 2.5, -14, 6.4, 1.7, .08); B.quad(4, 2.5, -14.05, 6.2, 1.52, PI, [0, 0, 1024, 250]); B.quad(-5, 1.25, -11.06, 2.6, .3, PI, [0, 260, 1024, 120]); trailer(F, 13, -13.4); bales(F, -8.4, -13.4, 3, 2, 2, false);
    yield;
    const land = ground(o.root, F, [{ x0: -15.5, x1: 15.5, z0: -15, z1: 12, hex: o.dirt || 0x463521 }]), grp = F.finish(M, { water: false }); grp.name = "adoption yard " + o.id; grp.userData.dynamic = true; grp.add(land, B.mesh(0), hangGates(F, M)); grp.updateMatrixWorld(true); S.shell = grp;
    const P = (a, b) => { const w = F.w(a, b); return { x: w[0], z: w[1] }; }; S.P = P; S.yaw = (fx, fz) => { const d = F.dir(fx, fz); return Math.atan2(d[0], d[1]); }; S.cx = o.x; S.cz = o.z; crew(o, S, [["ranger", -12.6, -12.7, 0, -1, "park ranger", 0, "west_ranger"], ["hand", 8, 0, -.2, 1, "ranch hand", 0, "west_hand"], ["looker", -4.6, .7, .1, 1, "rancher", 0, "west_buyer"]]);
    const c = P(0, -14.6); if (o.city) (o.city.venues || (o.city.venues = [])).push(S.lot = { cx: c.x, cz: c.z, w: 20, d: 20, kind: "ranger", venue: true, town: o.town || null, building: { name: o.name, kind: "ranger", door: c, shop: { kind: "ranger", name: o.name } } });
    S.dealer = CBZ.horseTrade.open({ id: o.id, name: o.name, kind: "adopt", deals: o.deals || DEALS.adopt, cells, gate: P(-16.4, 0), desk: P(-12.6, -14.8), root: o.root, y: o.y || 0, man: () => S.crew.ranger && S.crew.ranger.ped }); ALL.push(S); return S;
  });

  // what stands there, as a rule: from a pony nobody wants to something with a pedigree
  const DEALS = {
    sale: [{ breed: "pony", lift: -.9, ages: [15, 23] }, { breed: "quarter", lift: .1, ages: [5, 13] }, { breed: "thoroughbred", lift: 1.6, ages: [2, 4], sex: "stallion" }, { breed: "thoroughbred", lift: -.3, ages: [4, 9] }, { breed: "paint", lift: .2, ages: [4, 12] }, { breed: "mustang", lift: .2, ages: [4, 10] }, { breed: "arabian", lift: .4, ages: [4, 10] }, { breed: "draft", lift: .1, ages: [5, 14] }],
    adopt: [0, 1, 2, 3, 4, 5].map((i) => ({ breed: "mustang", wild: 1, lift: i === 3 ? .8 : -.1, ages: i % 2 ? [2, 6] : [4, 12] })),
  };

  /* ---- PEOPLE, dressed out of the store --------------------------------------- */
  const FITS = { west_clerk: ["snap_two", "jean_starch", "vest_black", "belt_trophy", "boot_stitch", "rag_silk"], west_trader: ["snap_white", "jean_dark", "vest_leather", "belt_trophy", "boot_roper", "silver"], west_hand: ["snap_blue", "jean_work", "chaps_chinks", "belt_plain", "boot_work", "straw", "rag_red"], west_buyer: ["snap_green_plaid", "jean_work", "denim", "belt_tooled", "boot_roper", "gus"], west_ranger: ["snap_two", "jean_work", "belt_plain", "boot_work", "tele"] };
  function fits() { const C = CBZ.cityOutfitCatalog && CBZ.cityOutfitCatalog(), W = CBZ.westernWear; if (!C || !W) return; for (const k in FITS) if (!C[k]) { C[k] = W.look(FITS[k]); C[k].west = true; } if (C.west_ranger) { C.west_ranger.colors.torso = 0xb9a67a; C.west_ranger.colors.yoke = 0xa8956a; C.west_ranger.colors.pipe = 0x8a784f; C.west_ranger.colors.legs = 0x4a5238; } }
  function crew(o, S, L) {
    S.crew = {}; if (!CBZ.cityStaffPost) return; fits(); const v = "west:" + o.id; if (CBZ.cityStaffVenue) CBZ.cityStaffVenue(v, { stations: L.length, note: o.name });
    for (const [id, x, z, fx, fz, job, y, fit] of L) { const p = S.P(x, z); S.crew[id] = CBZ.cityStaffPost({ venue: v, id: v + ":" + id, x: p.x, z: p.z, face: S.yaw(fx, fz), near: 120, far: 230, job, archetype: id === "clerk" || id === "trader" ? "professional" : "laborer", opts: Object.assign({ wealth: .45, aggr: id === "trader" ? .3 : .15, floorY: (o.y || 0) + y || undefined }, fit ? { outfit: fit } : {}) }); }
  }
  function lamps(o, F, L) { const H = L.map(([x, z, y]) => { const w = F.w(x, z); return { im: null, i: 0, x: w[0], z: w[1], y: (o.y || 0) + y, h: Math.max(3.2, y), ang: 0 }; }); if (o.city) (o.city._townLampHeads || (o.city._townLampHeads = [])).push(...H); if (CBZ.lodLights && CBZ.lodLights.lights) CBZ.lodLights.lights("west-" + o.id, H.map((h) => ({ x: h.x, y: h.y, z: h.z, c: 0xffdca6, s: 1.3, g: 9 }))); }

  /* ---- GANG CITY: Calloway's on the causeway a mile short of the racecourse, the county's yard on Brandt Road.
     (The republic's are in its towns' own plans: src/frontier/towns.js, `outfitter` and `yard`.) ---- */
  const SITES = [
    { kind: "store", id: "calloway", name: "Calloway's", title: "Calloway's Western Outfitters", x: 426.4, z: -1990, q: 3 },
    { kind: "yard", id: "mercycounty", name: "Mercy County", title: "Mercy County Wild Horse Yard", x: 1050, z: -2374, q: 2 },
  ];
  function rectOf(s) { const z = SIZE[s.kind], odd = s.q % 2, R = s.q === 0 ? [-z.x, z.x, z.z0, z.z1] : s.q === 2 ? [-z.x, z.x, -z.z1, -z.z0] : s.q === 1 ? [z.z0, z.z1, -z.x, z.x] : [-z.z1, -z.z0, -z.x, z.x]; return { minX: s.x + R[0], maxX: s.x + R[1], minZ: s.z + R[2], maxZ: s.z + R[3], odd }; }
  if (CBZ.addLandmass && !CBZ.FRONTIER) CBZ.addLandmass(CBZ.steps(function* (city) {
    clear(); for (const s of SITES) {
      const r = rectOf(s), box = { name: s.title, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ }; if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder(Object.assign({ pad: 6 }, box));
      if (CBZ.registerCityRegion) CBZ.registerCityRegion(city, Object.assign({ subtitle: s.kind === "yard" ? "Adoption, every day" : "Boots, saddles, horses", biome: "store", kind: "rect", pad: 2, underlay: true, terrainGrade: true }, box)); if (CBZ.registerNoSpawnZone) CBZ.registerNoSpawnZone(city, Object.assign({ kind: "rect" }, box));
      yield* (s.kind === "yard" ? yard : store).steps(Object.assign({ root: city.root, city }, s)); yield;
    }
  }), 24);
  else if (CBZ.addLandmass) CBZ.addLandmass(clear, 1);
  // a town of the republic: `d` from its plan, `at` its middle
  function inTown(A, town, d, kind) { return (kind === "yard" ? yard : store)(Object.assign({ root: A.root, city: A, town: town.id, id: "f" + town.id + kind }, d, { x: town.x + d.x, z: town.z + d.z })); }

  function clear() { for (const S of ALL.splice(0)) { if (S.clear) S.clear(); CBZ.horseTrade.close(S.id); if (S.shell && S.shell.parent) S.shell.parent.remove(S.shell); } }
  CBZ.outfitter = { store, yard, inTown, rectOf, clear, SIZE, DEALS, all: () => ALL, shops: () => ALL.filter((s) => s.kind === "outfitter"), kit: { Boards, letter, planks, star, ground, rails, gate, shed, hayrack, tank, bales, trailer, mats, frame, wood, dim, hash }, FY, ROOM: { X0, X1, Z0, Z1, DX }, usd };
})();
