/* CBZ.boltwork: A DOOR WITH BOLTS IN IT, AND THE HANDS ON IT.

   A strongroom's door and a safe's are one machine at two sizes: a lock that
   is worked with the fingers, a wheel or a handle that draws the bolts, and a
   leaf whose weight shows in how it starts and how it stops. city/bank.js owns
   what is behind it, who may open it and what that costs; this file is the
   steel and the body in front of it.

     CBZ.boltwork.fit(v, leaf, kit, spec)   what moves on a strongroom door
     CBZ.boltwork.vault(actor, v, o)        dial or key, wheel, pull -> job | null
     CBZ.boltwork.safe(actor, sf, o)        o.how: "dial" | "ear" | "pad" | "key" |
                                            "hand" | "pry" | "drill" -> job | null
         o.open()   the bolts are out: it is open from here (once)
         o.done(cut)
     CBZ.boltwork.box(parent, o)            a safe's own body: { group, pivot, leaf, dims }
     CBZ.boltwork.tick(d, dt)               the leaf itself, each frame it moves
     CBZ.boltwork.blow(d, at)               what a charge leaves of it
     CBZ.boltwork.stand(d) / shut(d)        as it is found: open / shut again
     CBZ.boltwork.fill(sf, dollars, room)   what is on its shelves; room: what may yet
                                            be put there (your own, city/roomsafe.js)
     CBZ.boltwork.store(sf, take)           that, to a pair of hands (moneywork.js)
     CBZ.boltwork.close(actor, sf, o)       shut again, by hand (o.done(cut))

   Broken off before the bolts are out, nothing opens and the lock is where it
   was left; after that the leaf has its swing and goes on by itself. */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {}, THREE = window.THREE;
  if (!THREE) return;
  const BW = CBZ.boltwork = {};
  const TAU = Math.PI * 2, V3 = THREE.Vector3;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const smooth = function (v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const hash = function (a, b) { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const isP = function (a) { return !a || a === CBZ.player || a.isPlayer === true; };
  const body = function (a) { return isP(a) ? CBZ.player : a; };
  const safely = function (f) { try { return f(); } catch (e) { console.error("[boltwork]", e); return null; } };
  function sfx(n, x, z, vol) {
    if (!CBZ.sfx) return;
    const P = CBZ.player && CBZ.player.pos;
    try { CBZ.sfx(n, { dist: P ? Math.hypot(P.x - x, P.z - z) : 0, volume: vol == null ? 1 : vol }); } catch (e) {}
  }
  const UP = new V3(0, 1, 0);

  /* a point on a leaf, wherever it stands: x from the hinge toward the free
     edge, y up, z out of its face */
  function Leaf(pivot, S) { this.p = pivot; this.S = S; this.n = new V3(); this.u = new V3(); }
  Leaf.prototype.see = function () {
    this.p.updateWorldMatrix(true, false);
    const e = this.p.matrixWorld.elements;
    this.n.set(e[8], e[9], e[10]).normalize(); this.u.set(e[0] * this.S, e[1] * this.S, e[2] * this.S).normalize();
    return this;
  };
  Leaf.prototype.at = function (x, y, z, out) { return out.set(this.S * x, y, z).applyMatrix4(this.p.matrixWorld); };

  /* ============================================================
     THE DIAL: a hundred numbers, and they are the numbers it is turned to
     ============================================================ */
  let dialMat = null;
  function dialMaterial() {
    if (dialMat) return dialMat;
    let tex = null;
    const c = typeof document !== "undefined" && document.createElement ? document.createElement("canvas") : null, x = c && c.getContext ? c.getContext("2d") : null;
    if (x && x.fillText) {
      c.width = c.height = 256;
      x.fillStyle = "#101114"; x.fillRect(0, 0, 256, 256);
      x.strokeStyle = "#e6e9ec"; x.fillStyle = "#e6e9ec"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "bold 21px Arial, sans-serif";
      for (let i = 0; i < 100; i++) {
        const a = i / 100 * TAU, s = Math.sin(a), k = -Math.cos(a), r0 = 112, r1 = i % 10 === 0 ? 92 : i % 5 === 0 ? 97 : 103;
        x.lineWidth = i % 10 === 0 ? 3 : 1.6;
        x.beginPath(); x.moveTo(128 + s * r0, 128 + k * r0); x.lineTo(128 + s * r1, 128 + k * r1); x.stroke();
        if (i % 10 === 0) { x.save(); x.translate(128 + s * 76, 128 + k * 76); x.rotate(a); x.fillText(String(i), 0, 0); x.restore(); }
      }
      x.fillStyle = "#26282c"; x.fillRect(0, 0, 14, 14);                       // the knob, and the edge
      x.fillStyle = "#b9bec6"; x.fillRect(242, 0, 14, 14);                     // its cap
      tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    }
    dialMat = new THREE.MeshPhongMaterial({ map: tex, color: tex ? 0xffffff : 0x16171a, specular: 0x3a3d42, shininess: 40 });
    dialMat._shared = true;
    return dialMat;
  }
  let dialGeo = null;                                      // for a face of radius 1
  function dialGeometry() {
    if (dialGeo) return dialGeo;
    const P = [], N = [], T = [], seg = 40;
    const tri = function (a, b, c, n, ta, tb, tc) { P.push.apply(P, a); P.push.apply(P, b); P.push.apply(P, c); for (let i = 0; i < 3; i++) N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); T.push.apply(T, ta); T.push.apply(T, tb); T.push.apply(T, tc); };
    const EDGE = [0.02, 0.98], CAP = [0.98, 0.98];
    const ring = function (r0, z0, r1, z1, sg, uv0, uv1, flute) {
      const nx = z0 - z1 === 0 ? 0 : 1, sl = (r0 - r1) / ((z1 - z0) || 1e9);
      for (let i = 0; i < sg; i++) {
        const a = i / sg * TAU, b = (i + 1) / sg * TAU, fa = flute && i % 2 ? 0.88 : 1, fb = flute && (i + 1) % 2 ? 0.88 : 1;
        const A = [Math.sin(a) * r0 * fa, Math.cos(a) * r0 * fa, z0], B = [Math.sin(b) * r0 * fb, Math.cos(b) * r0 * fb, z0], C = [Math.sin(b) * r1 * fb, Math.cos(b) * r1 * fb, z1], D = [Math.sin(a) * r1 * fa, Math.cos(a) * r1 * fa, z1];
        const na = nx ? [Math.sin(a), Math.cos(a), sl] : [0, 0, 1], nb = nx ? [Math.sin(b), Math.cos(b), sl] : [0, 0, 1];
        const t = function (p, uv) { return uv || [0.5 + p[0] * 0.4375, 0.5 + p[1] * 0.4375]; };
        tri(A, C, B, na.concat(nb, nb), t(A, uv0), t(C, uv1), t(B, uv0)); tri(A, D, C, na.concat(na, nb), t(A, uv0), t(D, uv1), t(C, uv1));
      }
    };
    ring(1.04, 0, 1, 0.36, seg, EDGE, EDGE);
    ring(1, 0.36, 0.46, 0.36, seg, null, null);
    ring(0.50, 0.36, 0.46, 0.92, 24, EDGE, EDGE, true);
    ring(0.46, 0.92, 0.15, 0.92, 24, EDGE, EDGE);
    ring(0.15, 0.93, 0.0001, 0.93, 12, CAP, CAP);
    dialGeo = new THREE.BufferGeometry();
    dialGeo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    dialGeo.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    dialGeo.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2));
    dialGeo._shared = true;
    return dialGeo;
  }
  function dialMesh(r) { const m = new THREE.Mesh(dialGeometry(), dialMaterial()); m.scale.setScalar(r); m.name = "dial"; return m; }
  // the three numbers of a lock, and how the dial goes to say them (left is up through the numbers)
  function combo(id) {
    let h = 7; const s = String(id || "lock"); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
    const n = [];
    for (let i = 0; i < 3; i++) { let v = Math.floor(hash(h, i + 1) * 100); if (i && Math.abs(v - n[i - 1]) < 9) v = (v + 23) % 100; n.push(v); }
    return n;
  }
  BW.combo = combo;
  function turnsOf(n, by) {
    const f = function (a, b) { return (((a - b) % 100) + 100) % 100 / 100; };
    const t1 = TAU * ((by ? 1 : 2) + n[0] / 100), t2 = t1 - TAU * (1 + f(n[0], n[1])), t3 = t2 + TAU * f(n[2], n[1]);
    return [t1, t2, t3, t3 - 1.1];
  }
  /* where the dial is t seconds in, by a man who knows the number, or by one
     who is listening for it (`ear`: the seconds a wheel takes him) */
  function Dialling(id, ear, from) {
    const T = turnsOf(combo(id), ear); this.legs = []; this.ear = ear || 0;
    let a = 0;
    for (let i = 0; i < 4; i++) {
      const d = T[i] - a, secs = i === 3 ? 0.3 : ear ? ear : Math.abs(d) / 9.5 + 0.10;
      this.legs.push({ a: a, d: d, secs: secs }); a = T[i];
    }
    this.i = from || 0; this.t = 0; this.a = this.i ? T[this.i - 1] : 0; this.v = 0;
  }
  Dialling.prototype.step = function (dt) {                // -> "wheel" when a number is found, "done" at the stop
    const L = this.legs[this.i], was = this.a;
    if (!L) return "done";
    this.t += dt;
    const u = Math.min(1, this.t / L.secs);
    if (this.ear && this.i < 3) {                          // most of the way, then back and forth over it, less each time
      const g = smooth(u / 0.45), w = u > 0.42 ? (1 - (u - 0.42) / 0.58) * 0.42 * Math.sin((u - 0.42) * this.ear * 5.2) : 0;
      this.a = L.a + L.d * g + w;
    } else this.a = L.a + L.d * smooth(u);
    this.v = (this.a - was) / Math.max(1e-4, dt);
    if (u < 1) return null;
    this.a = L.a + L.d; this.i++; this.t = 0;
    return this.i >= 4 ? "done" : "wheel";
  };

  /* ============================================================
     WHAT MOVES ON A STRONGROOM DOOR
     ============================================================ */
  const WTURN = TAU * 1.4;                                  // the handwheel, from shut to drawn
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new V3(), _s = new V3(), _e = new THREE.Euler();
  /* spec { cx, cy        the middle of the face, leaf frame (x from the hinge's side as built)
            face          z of the face;  wheel {z, r}
            lugs [{x, y, z, a, len, rad}]     the bolts in its edge
            rods [{a, r0, r1}]                the rods across its face that draw them
            dial {x, y, z, r}, bar {x, y, z, h} } */
  BW.fit = function (v, leaf, k, o) {
    const at = [], LITE = 0x9aa5b3, DRK = 0x30363f, BRASS = 0xcaa64a, H = Math.PI / 2;
    for (const l of o.lugs) at.push({ x: l.x, y: l.y, z: l.z, a: l.a, len: l.len || 0.18, rad: l.rad || 0.05, go: l.go || 0.13 });
    for (const r of o.rods) {
      const c = Math.cos(r.a), s = Math.sin(r.a), m = (r.r0 + r.r1) / 2;
      at.push({ x: o.cx + c * m, y: o.cy + s * m, z: o.face + 0.035, a: r.a, len: r.r1 - r.r0, rad: 0.024, go: 0.105 });
      const g = r.r0 + (r.r1 - r.r0) * 0.52;                 // the guide it runs through, and its socket in the rim
      k.box(o.cx + c * g, o.cy + s * g, o.face + 0.032, 0.09, 0.085, 0.07, DRK, "metal", 0, 0, r.a);
      k.cyl(o.cx + c * (r.r1 - 0.01), o.cy + s * (r.r1 - 0.01), o.face + 0.035, 0.036, 0.036, 0.05, LITE, "metal", 0, 0, r.a + H, 10);
    }
    const geo = new THREE.CylinderGeometry(1, 1, 1, 10); geo.rotateZ(H);
    const mesh = new THREE.InstancedMesh(geo, CBZ.cmat ? CBZ.cmat(0x9aa5b3) : new THREE.MeshLambertMaterial({ color: 0x9aa5b3 }), at.length);
    mesh.name = "vault-bolts"; mesh.castShadow = false;
    leaf.add(mesh);
    v.bolts = { mesh: mesh, at: at, k: -1 };
    if (o.dial) {
      const d = o.dial;
      k.cyl(d.x, d.y, d.z - 0.012, d.r * 1.34, d.r * 1.44, 0.03, LITE, "metal", H, 0, 0, 28);
      k.box(d.x, d.y + d.r * 1.2, d.z + 0.006, 0.006, d.r * 0.26, 0.006, 0xd23c2c, "solid");
      v.dial = dialMesh(d.r); v.dial.position.set(d.x, d.y, d.z); leaf.add(v.dial);
    }
    const b = o.bar;                                         // a pull a man can lean back on
    k.cyl(b.x, b.y, b.z, 0.021, 0.021, b.h, BRASS, "metal", 0, 0, 0, 12);
    for (const q of [-1, 1]) {
      k.cyl(b.x, b.y + q * (b.h / 2 - 0.03), (b.z + o.face) / 2, 0.018, 0.026, b.z - o.face, BRASS, "metal", H, 0, 0, 10);
      k.sphere(b.x, b.y + q * b.h / 2, b.z, 0.027, BRASS, "metal");
    }
    const S = v.hingeSign, W2 = v.dw / 2;                    // the leaf's own middle is half its width from the hinge
    v.works = {
      face: o.face, w: v.dw, h: v.dh,
      wheel: { x: W2 + S * o.cx, y: o.cy, z: o.wheel.z, r: o.wheel.r },
      dial: o.dial ? { x: W2 + S * o.dial.x, y: o.dial.y, z: o.dial.z, r: o.dial.r } : null,
      bar: { x: W2 + S * b.x, y: b.y, z: b.z, h: b.h },
    };
    if (v.draw == null) v.draw = 0;
    draw(v, v.draw);
  };
  function draw(v, k) {
    v.draw = k;
    if (v.wheel) v.wheel.rotation.z = k * WTURN;
    const B = v.bolts;
    if (!B || Math.abs(B.k - k) < 0.002) return;
    B.k = k;
    const e = smooth((k - 0.08) / 0.92);
    for (let i = 0; i < B.at.length; i++) {
      const b = B.at[i], d = b.go * e;
      B.mesh.setMatrixAt(i, _m.compose(_p.set(b.x - Math.cos(b.a) * d, b.y - Math.sin(b.a) * d, b.z), _q.setFromEuler(_e.set(0, 0, b.a)), _s.set(b.len, b.rad, b.rad)));
    }
    B.mesh.instanceMatrix.needsUpdate = true;
  }

  /* ============================================================
     THE LEAF, BY ITS WEIGHT
     ============================================================ */
  const VOPEN = 1.72, SOPEN = 1.9;
  BW.VOPEN = VOPEN; BW.SOPEN = SOPEN;
  function hang(d) {
    const p = d.pivot; if (!p) return;
    const S = d.hingeSign || 1, w = d.blown;
    if (w) {
      p.rotation.order = "YXZ"; p.rotation.set(w.lean, -S * (d.swing + (w.off || 0)), -S * w.roll);
      p.position.y = (d.y0 || 0) + w.lift;
    } else p.rotation.set(0, -S * d.swing, 0);
  }
  /* d is a strongroom's record or a safe's: {pivot, swing, sw, opening, hingeSign}.
     A tonne of door starts slowly, is slowed before the stop and still rocks
     when it meets it. -> true while it moves */
  BW.tick = function (d, dt) {
    if (!(d.opening > 0)) return false;
    const big = !d.grade, END = big ? VOPEN : SOPEN, W = d.blown;
    if (big && !W && d.draw < 1) {                           // (nobody at the wheel: it draws itself)
      draw(d, Math.min(1, d.draw + dt / 0.9));
      if (d.draw < 0.55) return true;
    }
    let a, top;
    if (W) { a = -3.0 * d.sw; top = 99; }
    else if (big) { a = d.puller && !d.puller.done ? 0.62 : 0.95; top = 0.85; }
    else { a = 2.4; top = 2.1; }
    const left = END - d.swing;
    d.sw = d.sw || 0;
    if (left > 0) {
      d.sw += a * dt;
      if (!W) d.sw = Math.min(d.sw, top, Math.sqrt(2 * (big ? 0.42 : 2.2) * left) + (big ? 0.15 : 0.3));
      else if (d.sw < 0 && d.swing < END - W.back) d.sw = 0;
    } else {
      if (!d.hit) {
        d.hit = 1;
        const p = d.pivot; if (p) { p.updateWorldMatrix(true, false); _p.setFromMatrixPosition(p.matrixWorld); sfx("thud", _p.x, _p.z, big ? 1 : 0.6); if (big) sfx("metal_hit", _p.x, _p.z, 0.5); if (big && CBZ.shake && near(_p, 9)) CBZ.shake(W ? 0.4 : 0.1); }
      }
      if (W) d.sw = -0.30 * Math.abs(d.sw);
      else d.sw += (-(big ? 500 : 900) * -left - 15 * d.sw) * dt;                 // (the stop gives a little)
    }
    d.swing = Math.max(0, d.swing + d.sw * dt);
    if (W) sag(d, dt);
    hang(d);
    if (big) light(d);
    if (Math.abs(d.sw) < 0.012 && d.swing > END - (W ? W.back + 0.1 : 0.05) && (!W || W.still)) { d.opening = 0; d.sw = 0; if (big) stands(d); }
    return true;
  };
  function near(p, r) { const P = CBZ.player && CBZ.player.pos; return !!P && Math.hypot(P.x - p.x, P.z - p.z) < r; }

  /* An open leaf is as solid as a shut one, where there is still a way past the
     end of it. */
  function stands(v) {
    if (v.leafCol || !CBZ.colliders || !v.pivot || !v.works) return;
    const D = new Leaf(v.pivot, v.hingeSign).see(), c = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, y0: v.y, y1: v.y + v.dh, leaf: true };
    for (const x of [0.12, v.dw - 0.08]) for (const z of [-0.08, v.works.face + 0.04]) { D.at(x, 0, z, _p); c.minX = Math.min(c.minX, _p.x); c.maxX = Math.max(c.maxX, _p.x); c.minZ = Math.min(c.minZ, _p.z); c.maxZ = Math.max(c.maxZ, _p.z); }
    const G = 0.8;
    for (const k of CBZ.colliders) {
      if (k === v.col || (v.jambCols && v.jambCols.indexOf(k) >= 0) || k.y0 != null && (k.y0 > v.y + 1.4 || k.y1 < v.y + 0.3)) continue;
      if (k.maxX - k.minX > 60 || k.maxZ - k.minZ > 60) continue;
      D.at(v.dw + G / 2, 0, 0.1, _p);
      if (_p.x > k.minX - G / 2 && _p.x < k.maxX + G / 2 && _p.z > k.minZ - G / 2 && _p.z < k.maxZ + G / 2) return;
    }
    v.leafCol = c; CBZ.colliders.push(c); CBZ.markCollidersDirty && CBZ.markCollidersDirty();
  }
  function unstand(v) {
    if (!v.leafCol || !CBZ.colliders) { v.leafCol = null; return; }
    if (CBZ.colliderRemove) CBZ.colliderRemove(v.leafCol); else { const i = CBZ.colliders.indexOf(v.leafCol); if (i >= 0) CBZ.colliders.splice(i, 1); }
    v.leafCol = null;
  }

  /* THE STRONGROOM'S LIGHT, across the floor outside, as far as the leaf lets it */
  const RAYS = 11;
  let lightMat = null;
  function light(v) {
    if (!v.group || !v.works) return;
    let m = v.shaft;
    if (!m) {
      const P = new Float32Array(RAYS * 4 * 3), C = new Float32Array(RAYS * 4 * 3), I = [];
      for (let i = 0; i < RAYS; i++) {
        const edge = 1 - Math.pow(Math.abs(i / (RAYS - 1) * 2 - 1), 6);
        const f = [0.13, 0.085, 0.035, 0];
        for (let j = 0; j < 4; j++) { const q = (i * 4 + j) * 3, b = f[j] * (0.25 + 0.75 * edge) * (i === 0 || i === RAYS - 1 ? 0 : 1); C[q] = 0.74 * b; C[q + 1] = 0.83 * b; C[q + 2] = b; }
      }
      for (let i = 0; i < RAYS - 1; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; I.push(a, a + 1, b, b, a + 1, b + 1); }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3)); g.setIndex(I);
      if (!lightMat) lightMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m = v.shaft = new THREE.Mesh(g, lightMat); m.name = "vault-light"; m.frustumCulled = false; m.renderOrder = 2;
      v.group.add(m);
    }
    m.visible = v.swing > 0.05;
    const P = m.geometry.attributes.position, S = v.hingeSign, half = v.round ? 0.58 : v.dw / 2 - 0.1, zs = -Math.min(2.6, v.rd * 0.55), hx = -S * v.dw / 2, c = S * Math.cos(v.swing), s = Math.sin(v.swing);
    for (let i = 0; i < RAYS; i++) {
      const x = lerp(-half, half, i / (RAYS - 1)), dx = x, dz = -zs, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
      // ray (x,0)+t(ux,uz) against the leaf (hx,0)+r(c,s)
      const den = ux * s - uz * c; let t = 3.4;
      if (Math.abs(den) > 1e-4) { const tt = ((hx - x) * s) / den, r = Math.abs(c) > Math.abs(s) ? (x + ux * tt - hx) / c : uz * tt / s; if (tt > 0 && r > 0 && r < v.dw) t = Math.min(t, tt); }
      for (let j = 0; j < 4; j++) { const q = t * [0, 0.22, 0.55, 1][j]; P.setXYZ(i * 4 + j, x + ux * q, 0.02, 0.1 + uz * q); }
    }
    P.needsUpdate = true;
  }

  /* ============================================================
     A MAN AT A STRONGROOM DOOR
     ============================================================ */
  const HOLD = 80 * Math.PI / 180, CYCLE = HOLD / 0.62;
  // a hand on a rim that turns the way it is pulled: along with it, off, back, on again
  function rim(h, D, W, turn, off, a0) {
    const c = (((turn / CYCLE + off) % 1) + 1) % 1, back = c > 0.62 ? (c - 0.62) / 0.38 : -1;
    onRim(h, D, W, a0 + (back < 0 ? c / 0.62 * HOLD : HOLD * (1 - smooth(back))), back < 0 ? 0 : Math.sin(Math.PI * back));
  }
  function onRim(h, D, W, a, up) {
    const r = W.r + 0.012 + 0.045 * up, ca = Math.cos(a), sa = Math.sin(a), n = D.n;
    // (across the leaf his right is +X as built, whichever edge it hangs on)
    D.p.localToWorld(_p.set(D.S * W.x + ca * r, W.y + sa * r, W.z + 0.03 * up));
    const rx = D.u.x * D.S, rz = D.u.z * D.S;
    h.to(_p.x, _p.y, _p.z, rx * ca + n.x * 0.55, sa, rz * ca + n.z * 0.55, -n.x - rx * ca * 0.2, -sa * 0.2, -n.z - rz * ca * 0.2, up > 0.25 ? "scoop" : "grip");
    h.rate = 45;
  }
  /* finger and thumb on a knob, the wrist rolled: straight at one that is level
     with his eyes, from his own side at a low one, so that he sees the numbers */
  function pinch(h, p, n, u, roll, low) {
    const c = Math.cos(roll), s = Math.sin(roll);
    if (!low) { h.to(p.x, p.y, p.z, u.x * s + n.x * 0.35, c, u.z * s + n.z * 0.35, -n.x, -0.18, -n.z, "card"); return; }
    const fx = -n.x * 0.45 - u.x * 0.87, fy = 0.10, fz = -n.z * 0.45 - u.z * 0.87, bx = n.x * 0.82, by = 0.5, bz = n.z * 0.82;
    h.to(p.x, p.y, p.z, bx * c + (fy * bz - fz * by) * s, by * c + (fz * bx - fx * bz) * s, bz * c + (fx * by - fy * bx) * s, fx, fy, fz, "card");
  }
  const regrip = function (a) { const k = a / 1.25; return (k - Math.floor(k + 0.5)) * 1.1; };

  BW.vault = function (actor, v, o) {
    o = o || {};
    const V = CBZ.verbs, who = body(actor);
    if (!V || !V.work || !V.body || !v || v.open || !v.works || !v.pivot || !v.group) return null;
    if (v.job && !v.job.done) return v.job.actor === who ? v.job : null;
    const W = v.works, S = v.hingeSign, D = new Leaf(v.pivot, S).see(), man = isP(actor), pace = o.pace || 1;
    const at = { x: 0, z: 0, yaw: 0, speed: man ? 2.0 : 1.7 }, look = new V3(), pt = new V3(), focus = new V3();
    const stand = function (x, z) { D.at(x, 0, z, _p); at.x = _p.x; at.z = _p.z; at.yaw = Math.atan2(-D.n.x, -D.n.z); };
    const key = o.how === "key", dial = W.dial, first = dial && v.draw < 0.02;
    const lock = first && !key ? new Dialling(v.id, 0, 0) : null;
    let ph = first ? "lock" : "wheel", u = 0, tick = 0;
    if (first) { stand(dial.x - 0.10, dial.z + 0.45); D.at(dial.x, dial.y, dial.z, focus); } else { stand(W.wheel.x, W.wheel.z + 0.47); D.at(W.wheel.x, W.wheel.y, W.wheel.z, focus); }
    // (his right hand is on the side the leaf's own +X is; the dial is on the free side)
    const side = D.u;
    const J = V.work(actor, {
      key: "vault", at: at, calm: true, focus: focus, broken: o.broken, lens: { pitch: 0.13, boom: 3.1, up: 1.22, x: side.x, z: side.z },
      tick: function (J, dt) {
        const b = J.body, n = D.see().n, near = S > 0 ? J.r : J.l, far = S > 0 ? J.l : J.r;
        b.look = look; b.leanMax = 0.62; b.kneel = 0;
        if (ph === "lock") {
          D.at(dial.x, dial.y, dial.z + dial.r * 0.95, pt); look.copy(pt);
          b.lean = 0.06; b.drop = 0;
          pinch(near, pt, n, D.u, lock ? regrip(lock.a) : key ? 0.2 - 1.3 * smooth(u) : 0);
          far.off();
          if (!J.there || J.t < 0.34) return false;
          let over = false;
          if (lock) {
            const r = lock.step(dt * pace); over = r === "done";
            if (v.dial) v.dial.rotation.z = lock.a;
            tick += Math.abs(lock.v) * dt; if (tick > 0.62) { tick = 0; sfx("click", pt.x, pt.z, 0.28); }
            if (r) sfx("switch", pt.x, pt.z, 0.7);
          } else { u += dt * pace / 0.55; if (v.dial) v.dial.rotation.z = -1.3 * smooth(u); over = u >= 1; if (over) sfx("switch", pt.x, pt.z, 0.9); }
          if (over) { ph = "wheel"; u = 0; }
          return false;
        }
        if (ph === "wheel") {
          const Q = W.wheel, A = v.draw * WTURN;
          stand(Q.x, Q.z + 0.47); D.at(Q.x, Q.y, Q.z, look); focus.copy(look);
          rim(J.r, D, Q, A, 0.18, -0.62); rim(J.l, D, Q, A, 0.68, 2.18);
          const sway = Math.sin(A / CYCLE * TAU);
          b.lean = 0.14; b.drop = 0.09; b.stride = 0.24; b.twist = 0.10 * sway; b.roll = 0.05 * sway;
          if (!J.there) { u = 0; return false; }
          u += dt;
          if (u < 0.22) { b.lean = 0.20; return false; }        // he puts his back into it before it gives
          const rate = (0.30 + 1.25 * smooth(v.draw / 0.45)) * (v.draw > 0.86 ? 0.75 : 1);
          draw(v, Math.min(1, v.draw + dt * rate * pace / (man ? 2.2 : 2.7)));
          tick += dt * rate; if (tick > 0.24) { tick = 0; sfx("click", look.x, look.z, 0.5); }
          if (v.draw >= 1) { sfx("thud", look.x, look.z); sfx("metal_hit", look.x, look.z, 0.6); ph = "bar"; u = 0; }
          return false;
        }
        // the bar, one hand over the other; the weight of him, leaning away from it
        const B = W.bar;
        if (ph === "bar" || ph === "pull") {
          stand(B.x, B.z + 0.44); D.at(B.x, B.y, B.z, look); focus.copy(look); b.arms = 0.98;
          for (let i = 0; i < 2; i++) {
            const h = i ? J.r : J.l, sg = i ? 1 : -1, rx = D.u.x * S * sg, rz = D.u.z * S * sg;
            D.at(B.x, B.y + (i ? 0.10 : -0.10), B.z, _p); h.rate = ph === "pull" ? 60 : 24;
            h.to(_p.x, _p.y, _p.z, rx + n.x * 0.35, 0.15, rz + n.z * 0.35, -n.x - rx * 0.1, 0, -n.z - rz * 0.1, ph === "pull" || J.there ? "grip" : "scoop");
          }
          b.twist = 0; b.roll = 0;
          if (ph === "bar") {
            b.lean = 0.10; b.drop = 0.06;
            if (!J.there) return false;
            u += dt;
            b.lean = lerp(0.10, -0.20, smooth(u / 0.3)); b.drop = 0.13; b.stride = 0.34;
            if (u < 0.3) return false;
            ph = "pull"; u = 0; at.speed = 3; v.puller = J;
            if (o.open) o.open();
            sfx("rumble", look.x, look.z, 0.35);
            return false;
          }
          b.lean = -0.20; b.drop = 0.12; b.leanMax = 0.30;
          if (!v.open) return true;                          // (somebody would not have it)
          if (v.swing > 0.6) { ph = "clear"; u = 0; v.puller = null; at.speed = 1.9; }
          return false;
        }
        // out of its way: let it come round by itself
        const G = v.group.matrixWorld.elements, r = v.dw + 0.62, a = 1.08, lx = -S * v.dw / 2 + S * r * Math.cos(a), lz = r * Math.sin(a);
        at.x = G[12] + G[0] * lx + G[8] * lz; at.z = G[14] + G[2] * lx + G[10] * lz; at.yaw = Math.atan2(v.x - at.x, v.z - at.z);
        look.set(v.rx == null ? v.x : v.rx, v.y + 1.1, v.rz == null ? v.z : v.rz); focus.copy(look);
        J.l.off(); J.r.off(); b.lean = 0.02; b.drop = 0; b.stride = 0;
        u += dt;
        return J.there && u > 0.3 || u > 1.1;
      },
      end: function (J, cut) { if (v.puller === J) v.puller = null; if (o.done) o.done(cut, ph); },
    });
    if (J) v.job = J;
    return J;
  };

  /* ============================================================
     A MAN AT A SAFE
     ============================================================ */
  /* the box itself: a carcass, and its leaf hung on the left edge. Two draws while
     it is shut (city/bank.js citySafe; your own, city/roomsafe.js) */
  BW.box = function (parent, o) {
    const P = CBZ.safeParts ? CBZ.safeParts({ w: o.w, h: o.h, d: o.d, grade: o.grade }) : null; if (!P || !parent) return null;
    const g = new THREE.Group(), pivot = new THREE.Group(), body = new THREE.Mesh(P.body, P.mat), leaf = new THREE.Mesh(P.door, P.mat);
    g.name = "safe-" + o.grade; g.position.set(o.x, o.y, o.z); g.rotation.y = o.yaw || 0;
    body.receiveShadow = leaf.receiveShadow = true;
    pivot.position.set(-o.w / 2, 0, o.d / 2); pivot.add(leaf); g.add(body); g.add(pivot); parent.add(g);
    return { group: g, pivot: pivot, leaf: leaf, dims: { w: o.w, h: o.h, d: o.d } };
  };
  // the parts a hand works, taken off the baked leaf while somebody is at it
  BW.split = function (sf) {
    if (sf.works || !sf.leaf || !sf.dims || !CBZ.safeParts) return sf.works || null;
    const P = CBZ.safeParts({ w: sf.dims.w, h: sf.dims.h, d: sf.dims.d, grade: sf.grade, split: true });
    if (!P || !P.works) return null;
    const W = sf.works = Object.assign({}, P.works);
    sf.whole = sf.leaf.geometry; sf.leaf.geometry = P.door;
    sf.parts = {};
    const add = function (n, m) { sf.parts[n] = m; m.castShadow = false; sf.pivot.add(m); return m; };
    if (W.dial) { const m = add("dial", dialMesh(W.dial.r)); m.position.set(W.dial.x, W.dial.y, W.dial.z); }
    if (W.handle && P.handle) { const m = add("handle", new THREE.Mesh(P.handle, P.mat)); m.position.set(W.handle.x, W.handle.y, W.handle.z); }
    if (P.bolts) add("bolts", new THREE.Mesh(P.bolts, P.mat));
    W.t = P.t; W.zc = P.zc;
    turnHandle(sf, sf.open ? 1 : 0);
    return W;
  };
  BW.whole = function (sf) {
    if (!sf.works) return;
    if (sf.parts) for (const n in sf.parts) if (sf.parts[n].parent) sf.parts[n].parent.remove(sf.parts[n]);
    if (sf.leaf && sf.whole) sf.leaf.geometry = sf.whole;
    sf.works = sf.parts = sf.whole = null;
  };
  function turnHandle(sf, k) {
    const W = sf.works, P = sf.parts; if (!W || !P) return;
    if (P.handle) P.handle.rotation.z = W.handle.turn * k;
    if (P.bolts) P.bolts.position.x = -W.ext * smooth((k - 0.15) / 0.85) * 1.05;
  }
  const SECS = { dial: 1, ear: { floor: 3.4, office: 4.4, strong: 5.6 }, pry: { box: 1.6, wall: 5.5, floor: 7.5, office: 10.5 }, drill: { wall: 5.5, floor: 7, office: 9, strong: 13 } };
  // can this one be opened that way at all
  BW.can = function (sf, how) {
    if (how === "pry" || how === "drill" || how === "ear") return !!SECS[how][sf.grade];
    return true;
  };

  let buzz = null;                                           // the drill's motor
  function motor(on, x, z, load) {
    const bus = CBZ.audioLoopBus && CBZ.audioLoopBus(), ctx = bus && bus.context;
    if (!ctx) return;
    if (!buzz && on) {
      try {
        const g = ctx.createGain(), f = ctx.createBiquadFilter(), a = ctx.createOscillator(), b = ctx.createOscillator();
        a.type = "sawtooth"; b.type = "square"; f.type = "bandpass"; f.Q.value = 0.8; g.gain.value = 0;
        a.connect(f); b.connect(f); f.connect(g); g.connect(bus); a.start(); b.start();
        buzz = { g: g, f: f, a: a, b: b, ctx: ctx };
      } catch (e) { return; }
    }
    if (!buzz) return;
    const P = CBZ.player && CBZ.player.pos, d = P ? Math.hypot(P.x - x, P.z - z) : 0, t = ctx.currentTime;
    const hz = on ? 330 - 120 * (load || 0) : 60;
    buzz.a.frequency.setTargetAtTime(hz, t, 0.06); buzz.b.frequency.setTargetAtTime(hz * 2.02, t, 0.06); buzz.f.frequency.setTargetAtTime(hz * 5, t, 0.06);
    buzz.g.gain.setTargetAtTime(on ? 0.05 / (1 + d * d * 0.03) : 0, t, on ? 0.05 : 0.09);
    if (!on) { const B = buzz; buzz = null; try { B.a.stop(t + 0.5); B.b.stop(t + 0.5); } catch (e) {} }
  }

  // a tool in the world, held where his hands are: p its origin, f its +z, up its +y
  const _b1 = new V3(), _b2 = new V3(), _b3 = new V3();
  function toolAt(m, p, f, up) {
    _b3.copy(f).normalize(); _b1.crossVectors(up, _b3).normalize(); _b2.crossVectors(_b3, _b1);
    if (m) { m.matrixAutoUpdate = false; m.matrix.makeBasis(_b1, _b2, _b3).setPosition(p); m.matrixWorldNeedsUpdate = true; }
  }
  // a hand on that tool: where, the back of it and its fingers, in the tool's own frame
  const mix = function (k, x, y, z) { return _b1[k] * x + _b2[k] * y + _b3[k] * z; };
  function hold(h, p, x, y, z, bx, by, bz, fx, fy, fz, pose) {
    h.to(p.x + mix("x", x, y, z), p.y + mix("y", x, y, z), p.z + mix("z", x, y, z), mix("x", bx, by, bz), mix("y", bx, by, bz), mix("z", bx, by, bz), mix("x", fx, fy, fz), mix("y", fx, fy, fz), mix("z", fx, fy, fz), pose);
    h.rate = 40;
  }
  /* HE HAS IT UNDER HIS JACKET. p, f, up are where a tool is wanted and how it
     lies there; k 1 there .. 0 back against his ribs, across them or along. */
  const _c0 = new V3(), _c1 = new V3(), AWAY = [];
  function coat(J, k, p, f, up, across) {
    if (k >= 1) return;
    const B = J.B, g = B.ch && B.ch.group, y = g ? g.rotation.y : 0, s = Math.sin(y), c = Math.cos(y), l = J.c.lean.x, sl = Math.sin(l), cl = Math.cos(l), d = across ? 0.10 : 0.20, o = across ? 0.07 : 0.05, a = d * sl + o * cl;
    _c0.set(B.pos.x + s * a, (B.pos.y || 0) + (B.hipY || 0.9) + (J.c.sink || 0) + d * cl - o * sl, B.pos.z + c * a);
    p.sub(_c0).multiplyScalar(k).add(_c0);
    if (across) { f.lerp(_c1.set(c, 0, -s), 1 - k).normalize(); up.lerp(_c1.set(0, 1, 0), 1 - k); }
    else { f.lerp(_c1.set(s * sl, cl, c * sl), 1 - k).normalize(); up.lerp(_c1.set(s * cl, -sl, c * cl), 1 - k); }
  }
  // broken off with it in his hand: back under there it goes
  function putAway(m, J, across) {
    if (!m) return;
    if (!J || !J.near || !m.visible) { if (m.parent) m.parent.remove(m); return; }
    const e = m.matrix.elements; AWAY.push({ m: m, J: J, across: across, t: 0, p: new V3(e[12], e[13], e[14]), f: new V3(e[8], e[9], e[10]), up: new V3(e[4], e[5], e[6]) });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(91.6, function (dt) {
    for (let i = AWAY.length - 1; i >= 0; i--) {
      const r = AWAY[i]; r.t += dt / 0.26;
      if (r.t < 1) { const p = r.p.clone(), f = r.f.clone(), up = r.up.clone(); coat(r.J, 1 - smooth(r.t), p, f, up, r.across); toolAt(r.m, p, f, up); }
      else { if (r.m.parent) r.m.parent.remove(r.m); AWAY.splice(i, 1); }
    }
  });
  Object.assign(BW, { toolAt: toolAt, coat: coat, putAway: putAway });
  const tool = BW.tool = function (kind) {
    const m = CBZ.itemAssetBaked ? safely(function () { return CBZ.itemAssetBaked(null, null, null, { kind: kind }); }) : null;
    const r = CBZ.moneyWork && CBZ.moneyWork.root ? CBZ.moneyWork.root() : CBZ.scene;
    if (m && r) r.add(m);
    return m;
  };

  BW.safe = function (actor, sf, o) {
    o = o || {};
    const V = CBZ.verbs, who = body(actor);
    if (!V || !V.work || !V.body || !sf || sf.open || !sf.pivot) return null;
    if (sf.job && !sf.job.done) return sf.job.actor === who ? sf.job : null;
    const W = BW.split(sf);
    if (!W) return null;
    let how = o.how || "dial";
    if (how === "dial" && !W.dial) how = W.pad ? "pad" : W.key ? "key" : "hand";
    if (!BW.can(sf, how)) return null;
    const D = new Leaf(sf.pivot, 1).see(), pos = who.pos, P = sf.parts;
    const spot = how === "pry" ? { x: W.x0 + W.w, y: W.cy - W.h * 0.06, z: W.face } : how === "pad" ? W.pad : how === "key" ? W.key : how === "hand" ? W.pull || W.key : W.dial || W.pad || W.key;
    const floor = pos.y || 0, hw = D.at(spot.x, spot.y, spot.z, new V3()).y - floor, low = hw < 0.98;
    const at = { x: 0, z: 0, yaw: 0 }, look = new V3(), pt = new V3(), q = new V3(), focus = D.at(spot.x, spot.y, spot.z, new V3());
    const reach = low ? 0.53 : 0.45;
    const stand = function (x, z, turn) { D.at(x, 0, z, _p); at.x = _p.x; at.z = _p.z; at.yaw = Math.atan2(-D.n.x, -D.n.z) + (turn || 0); };
    // the leaf comes to him and past his left: how far off he has to be by then
    const x0 = Math.min(W.x0 + W.w, spot.x + 0.24), clear = Math.sqrt(Math.max(0.2, Math.pow(W.x0 + W.w + 0.24, 2) - x0 * x0));
    const H = W.handle || (W.pull ? { x: W.pull.x, y: W.pull.y, z: W.pull.z, L: 0, n: 0, a0: 0, turn: 0 } : null);
    const ear = how === "ear" ? SECS.ear[sf.grade] : 0;
    const lock = how === "dial" || how === "ear" ? new Dialling(sf.id, ear, how === "ear" ? sf.heard || 0 : 0) : null;
    const code = combo(sf.id + "#").concat(combo(sf.id + "*")).map(function (v) { return v % 10; }).slice(0, 4);
    let ph = how === "hand" ? "handle" : "lock", u = 0, tick = 0, kn = 0, m = null, opened = false, sparks = 0;
    if (how === "pry" || how === "drill" || how === "key") m = tool(how === "pry" ? "crowbar" : how);
    // listening, his head is beside the dial, against the steel
    const earAt = { th: 0, x: 0 }; earAt.th = clamp(Math.acos(clamp((hw + 0.17 - (low ? 0.44 : 0.90)) / 0.89, 0.2, 0.95)), 0.35, 1.2); earAt.x = 0.89 * Math.sin(earAt.th) + 0.12;
    if (how === "ear") stand(spot.x + 0.04, W.face + earAt.x); else if (how === "drill") stand(W.dial ? W.dial.x + 0.10 : spot.x + 0.1, 0.60); else if (how === "pry") stand(W.x0 + W.w + 0.06, 0.56, 0.30); else stand(spot.x + 0.10, reach);
    // the other hand: on the top of it while he listens, on his knee, or flat on the door by the hinge
    const top = D.at(0, sf.dims.h, 0, _p).y - floor, onTop = !!ear && sf.grade !== "wall" && top < 0.98 && top > 0.5;
    const lend = function (h, n, R) {
      if (onTop) { D.at(W.x0 + W.w * 0.24, sf.dims.h, W.face - 0.09, _p); h.to(_p.x, _p.y + 0.004, _p.z, 0, 1, 0, -n.x + R.x * 0.2, 0, -n.z + R.z * 0.2, "plant"); }
      else if (low) h.knee();
      else { D.at(W.x0 + W.w * 0.17, spot.y - 0.10, W.face + 0.004, _p); h.to(_p.x, _p.y, _p.z, n.x, 0.15, n.z, R.x * 0.2, 1, R.z * 0.2, "plant"); }
    };
    const J = V.work(actor, {
      key: how === "pry" || how === "drill" ? how : "safe", at: at, calm: true, focus: focus, broken: o.broken,
      lens: { pitch: low ? 0.40 : 0.16, boom: 2.2, up: low ? 0.92 : 1.2, x: D.u.x * 0.6, z: D.u.z * 0.6 },
      tick: function (J, dt) {
        const b = J.body, n = D.see().n, R = D.u;                                       // R: his right
        b.kneel = low && J.there ? 1 : 0; b.both = how === "pry" ? 0 : 1; b.look = look; b.leanMax = low ? 0.85 : 0.6; b.drop = 0; b.twist = null; b.roll = 0;      // (on both knees: a foot out in front would be in the leaf's way)
        b.lean = low ? 0.16 : 0.08;
        if (ph === "lock" && lock) {
          D.at(W.dial.x, W.dial.y, W.dial.z + W.dial.r * 0.9, pt); look.copy(pt);
          pinch(J.r, pt, n, R, regrip(lock.a), low); J.r.rate = 40;
          lend(J.l, n, R);
          if (ear) {                                          // his ear to the steel, his eyes on nothing
            b.lean = b.leanMax = earAt.th; b.roll = 0.12; b.twist = 0.35;
            look.set(J.B.pos.x - R.x * 2 - n.x * 0.4, pt.y - 0.22, J.B.pos.z - R.z * 2 - n.z * 0.4);
            const hd = J.B.ch && J.B.ch.head;
            if (hd && J.there && J.near) {                    // as near as this body's own neck needs
              const e = hd.matrixWorld.elements; D.at(0, 0, W.face, _p);
              earAt.x = clamp(earAt.x - clamp((e[12] - _p.x) * n.x + (e[14] - _p.z) * n.z - 0.088, -0.35 * dt, 0.35 * dt), 0.45, 1.1);
              stand(spot.x + 0.04, W.face + earAt.x);
            }
          }
          if (!J.there || J.t < (low ? 0.55 : 0.3)) return false;
          const r = lock.step(dt * (o.pace || 1));
          if (P.dial) P.dial.rotation.z = lock.a;
          tick += Math.abs(lock.v) * dt; if (tick > 0.55) { tick = 0; sfx("click", pt.x, pt.z, 0.22); }
          if (r) { sfx("switch", pt.x, pt.z, 0.6); if (ear) sf.heard = Math.min(3, lock.i); }
          if (r === "done") { ph = "handle"; u = 0; }
          return false;
        }
        if (ph === "lock" && how === "pad") {
          const G = W.pad, T = 0.21, i = Math.min(code.length, Math.floor(u / T)), f = u / T - i, press = i < code.length ? Math.sin(Math.PI * clamp((f - 0.35) / 0.45, 0, 1)) : 0;
          const d = i < code.length ? code[i] : 11, cell = d === 0 ? [1, 3] : d === 11 ? [2, 3] : [(d - 1) % 3, Math.floor((d - 1) / 3)];
          D.at(G.x + (cell[0] - 1) * G.px, G.y - cell[1] * G.py, G.z + 0.022 - 0.024 * press, pt); look.copy(pt);
          J.r.to(pt.x, pt.y, pt.z, n.x * 0.5 + R.x * 0.15, 0.85, n.z * 0.5 + R.z * 0.15, -n.x, -0.35, -n.z, "point"); J.r.rate = 34;
          lend(J.l, n, R);
          if (!J.there || J.t < (low ? 0.55 : 0.34)) return false;
          u += dt * (o.pace || 1);
          if (press > 0.8 && kn <= i) { kn = i + 1; sfx("key", pt.x, pt.z, 0.6); }
          if (u > T * (code.length + 0.9)) { sfx("switch", pt.x, pt.z, 0.7); ph = "handle"; u = 0; }
          return false;
        }
        if (ph === "lock" && how === "key") {
          D.at(W.key.x, W.key.y, W.key.z, pt); look.copy(pt);
          const near = smooth((J.t - 0.2) / 0.3), roll = 1.35 * smooth((u - 0.2) / 0.5), out = 0.06 * (1 - near);
          pt.addScaledVector(n, 0.05 + out);
          pinch(J.r, pt, n, R, roll - 0.2);
          lend(J.l, n, R);
          if (m) { m.visible = J.near && J.r.w > 0.9; q.copy(R).multiplyScalar(Math.cos(roll)).addScaledVector(UP, -Math.sin(roll)); _p.copy(J.r.q).addScaledVector(n, 0.012); toolAt(m, _p, focus.clone().copy(n).multiplyScalar(-1), q.clone()); }
          if (!J.there || J.t < 0.55) return false;
          u += dt * (o.pace || 1) / 0.7;
          if (u >= 1) { sfx("switch", pt.x, pt.z, 0.8); drop(); ph = "handle"; u = 0; }
          return false;
        }
        if (ph === "lock" && how === "drill") {
          const S0 = W.dial || W.pad || W.key, dx = S0.x + (S0.r || 0.05) * 1.75, dy = S0.y - (S0.r || 0.05) * 0.4, T = SECS.drill[sf.grade];
          const go = J.there && J.t > (low ? 0.8 : 0.7), bore = sf.bore || 0, buzzing = go && bore < 1;
          const jx = buzzing ? (Math.random() - 0.5) * 0.0022 : 0, jy = buzzing ? (Math.random() - 0.5) * 0.0022 : 0;
          D.at(dx + jx, dy + jy, W.face + 0.012 + 0.07 * (1 - smooth((J.t - 0.55) / 0.2)) - 0.030 * bore, pt);
          look.copy(pt); stand(dx + 0.04, 0.62);
          drillAt(J, smooth((J.t - 0.12) / 0.45), n, R);
          b.lean = lerp(low ? 0.26 : 0.16, low ? 0.36 : 0.26, bore);
          if (!go) return false;
          if (!sf.hole) { sf.hole = holeAt(sf, dx, dy, W.face); }
          sf.bore = Math.min(1, bore + dt * (o.pace || 1) / T);
          const bite = 0.55 + 0.45 * Math.sin(J.t * 2.1); motor(true, pt.x, pt.z, bite);
          sparks -= dt;
          if (sparks <= 0 && J.near) { sparks = 0.05 + 0.05 * Math.random(); if (CBZ.volfx) CBZ.volfx.sparks(pt.x + n.x * 0.01, pt.y, pt.z + n.z * 0.01, 3 + (bite > 0.8 ? 3 : 0), { r: 0.01, speed: 2.6, nrm: { x: n.x * 0.7, y: -0.35, z: n.z * 0.7 }, floorY: floor, life: 0.30 }); }
          if (o.noise) { kn -= dt; if (kn <= 0) { kn = 3; o.noise(how); } }
          if (sf.bore >= 1) { motor(false, pt.x, pt.z); sfx("thud", pt.x, pt.z); sfx("switch", pt.x, pt.z); ph = "away"; u = 0; }
          return false;
        }
        if (ph === "away") {                                  // out of the hole, and back where he had it
          u += dt / 0.46; pt.copy(focus).addScaledVector(n, 0.05 * smooth(u / 0.3)); b.lean = low ? 0.24 : 0.14;
          drillAt(J, 1 - smooth((u - 0.2) / 0.8), n, R);
          if (u >= 1) { drop(); ph = "handle"; u = 0; }
          return false;
        }
        if (ph === "lock" && how === "pry") return pry(J, dt, b, n, R);
        if (ph === "handle") {
          const hx = Math.min(W.x0 + W.w, H.x + 0.16), a = H.a0 + H.turn * smooth(u), arm = H.L;
          stand(hx, reach + 0.03);
          D.at(H.x + Math.cos(a) * arm, H.y + Math.sin(a) * arm, H.z + (arm ? 0.03 : 0), pt); look.copy(pt);
          grip(J.r, pt, n, R, a, arm);
          if (how !== "hand") lend(J.l, n, R); else J.l.knee();
          kn = kn > 0 && kn < 1 ? kn : 0.001;
          const close = J.there && J.r.q.distanceTo(pt) < 0.035;
          if (!close && u <= 0) { tick += dt; if (tick < 1.2) return false; }
          u += dt * (o.pace || 1) / (arm ? 0.42 : 0.12);
          turnHandle(sf, smooth(u));
          if (u >= 1) { sfx("thud", pt.x, pt.z, 0.7); sfx("metal_hit", pt.x, pt.z, 0.35); ph = "pull"; u = 0; J.r.rate = 60; go(); }
          return false;
        }
        if (ph === "pull") {
          if (!sf.open) return true;
          u += dt;
          at.speed = 2; stand0(x0, clear);
          if (sf.swing < 0.75) {
            const a = H.a0 + H.turn; D.at(H.x + Math.cos(a) * H.L, H.y + Math.sin(a) * H.L, H.z + (H.L ? 0.03 : 0), pt); grip(J.r, pt, n, R, a, H.L);
            look.copy(pt); if (low) J.l.knee(); else J.l.off();
          } else { J.r.off(); J.l.off(); look.set(sf.x, sf.y + sf.h * 0.55, sf.z); focus.copy(look); }
          b.lean = 0.04;
          return sf.swing > 1.15 || u > 2;
        }
        return true;
      },
      end: function (J, cut) {
        putAway(m, J, how === "drill"); m = null; motor(false, sf.x, sf.z);
        if (o.done) o.done(cut, ph);
      },
    });
    // the closed face's own frame, which the opening leaf no longer is
    const F0 = { x: 0, z: 0, ux: D.u.x, uz: D.u.z, nx: D.n.x, nz: D.n.z }; D.at(0, 0, 0, _p); F0.x = _p.x; F0.z = _p.z;
    function stand0(x, z) { at.x = F0.x + F0.ux * x + F0.nx * z; at.z = F0.z + F0.uz * x + F0.nz * z; at.yaw = Math.atan2(-F0.nx, -F0.nz); }
    function go() { if (!opened) { opened = true; if (o.open) o.open(); } }
    function drop() { if (m && m.parent) m.parent.remove(m); m = null; }
    // the drill: +z into the door, the tip of its bit at pt; a hand on the grip, the other over the motor
    function drillAt(J, k, n, R) {
      if (ph === "lock") focus.copy(pt);
      q.copy(n).negate(); _p.copy(pt).addScaledVector(q, -0.18); _p.y -= 0.215; up.copy(UP);
      coat(J, k, _p, q, up, true); toolAt(m, _p, q, up); if (m) m.visible = J.near && J.r.w > 0.8;
      hold(J.r, _p, 0, 0.125, -0.045, -1, 0.15, 0, 0, -0.1, 1, "grip");
      if (k > 0.75) hold(J.l, _p, 0.038, 0.222, 0.02, 1, 0.35, 0, 0, 0.2, 1, "clasp"); else lend(J.l, n, R);
    }
    function grip(h, p, n, R, a, arm) {
      if (arm) { const c = Math.cos(a), s = Math.sin(a); h.to(p.x, p.y, p.z, -R.x * s * 0.8 + n.x * 0.6, c * 0.8 + 0.1, -R.z * s * 0.8 + n.z * 0.6, -n.x * 0.9 - R.x * 0.1, -0.35, -n.z * 0.9 - R.z * 0.1, "grip"); }
      else h.to(p.x, p.y, p.z, n.x * 0.6, 0.8, n.z * 0.6, -n.x, -0.35, -n.z, "card");
    }
    const up = new V3(), pw = new V3(), fw = new V3(), BAR_X = -0.0387;
    function barAt(J, k) {
      _p.copy(pw); q.copy(fw); up.copy(UP); coat(J, k, _p, q, up, false); toolAt(m, _p, q, up); if (m) m.visible = J.near && J.r.w > 0.8;
      hold(J.r, _p, BAR_X, 0.015, 0.182, -0.15, 0.95, -0.07, 0.9, -0.2, -0.2, "grip");
    }
    /* THE BAR: its flat end in the seam on the lock side, and his weight on the
       other end of it, again and again, until the bolts let go. */
    function pry(J, dt, b, n, R) {
      const T = SECS.pry[sf.grade], D0 = sf.forced || 0, seam = W.x0 + W.w + 0.006;
      D.at(seam, spot.y, W.face, pt); pt.addScaledVector(n, 0.004);
      const ready = J.there && J.t > (low ? 0.8 : 0.7), beat = 0.95, c = (u % beat) / beat;
      const push = ready ? (c < 0.55 ? smooth(c / 0.55) : 1 - smooth((c - 0.55) / 0.45)) : 0, give = 0.10 + 0.42 * D0;
      const a = lerp(-0.34, give, push) + (push > 0.7 ? 0.012 * Math.sin(J.t * 60) : 0);          // (the bar shakes when he is all on it)
      const back = 0.08 * (1 - smooth((J.t - 0.5) / 0.2)), k = smooth((J.t - 0.12) / 0.45);
      // along the bar from the seam to his hands
      const L = q.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(R, Math.sin(a)); L.y += 0.10; L.normalize();
      stand(seam + 0.10 + 0.12 * push, 0.62 + 0.05 * push, 0.34);
      look.copy(pt);
      // (the bar lies on its side: its shaft is not in the middle of it, the hook is)
      up.crossVectors(UP, L).normalize(); _p.copy(pt).addScaledVector(L, 0.283 + back).addScaledVector(up, 0.054); _p.y -= 0.015; pw.copy(_p); fw.copy(L); barAt(J, k);
      if (k > 0.75) hold(J.l, _p, BAR_X, 0.015, -0.018, -0.15, 0.95, -0.07, 0.9, -0.2, -0.2, "grip"); else lend(J.l, n, R);
      b.lean = (low ? 0.24 : 0.22) + 0.16 * push; b.roll = 0.20 * push; b.twist = -0.16 + 0.42 * push; if (!low) b.drop = 0.12 + 0.08 * push;
      if (!ready) return false;
      const was = Math.floor(u / beat); u += dt * (o.pace || 1);
      if (c > 0.30 && kn !== was + 1) { kn = was + 1; sfx("metal_hit", pt.x, pt.z, 0.35 + 0.4 * D0); if (o.noise) o.noise(how); }
      sf.forced = push > 0.35 ? Math.min(1, D0 + dt * (o.pace || 1) / (T * 0.52)) : D0;
      sf.swing = 0.055 * sf.forced * (0.6 + 0.4 * push); hang(sf);
      if (sf.forced >= 1) {
        sfx("car_metal", pt.x, pt.z); sfx("thud", pt.x, pt.z);
        if (CBZ.volfx && J.near) CBZ.volfx.sparks(pt.x, pt.y, pt.z, 8, { r: 0.02, speed: 2.4, nrm: { x: n.x, y: 0.3, z: n.z }, floorY: floor, life: 0.4 });
        sf.sw = 1.5; turnHandle(sf, 1); sf.torn = true; go(); ph = "sprung"; u = 0;
      }
      return false;
    }
    if (J) {
      sf.job = J;
      const tk = J.spec.tick;
      J.spec.tick = function (J, dt) {
        if (ph !== "sprung") return tk(J, dt);
        // it lets go all at once, and he with it
        u += dt; const b = J.body; b.kneel = low ? 1 : 0; b.lean = 0.30 * (1 - smooth(u / 0.5)); b.twist = 0.35 * (1 - smooth(u / 0.5));
        at.speed = 1.6; stand0(x0 + 0.1, clear); look.set(sf.x, sf.y + sf.h * 0.55, sf.z); b.look = look; focus.copy(look);
        J.l.off(); if (m) barAt(J, 1 - smooth((u - 0.3) / 0.45)); else J.r.off();
        if (m && u > 0.76) drop();
        return u > 0.9;
      };
    }
    return J;
  };
  /* SHUT AGAIN: his left hand carries the leaf round, his right puts the handle over. */
  BW.close = function (actor, sf, o) {
    o = o || {};
    const V = CBZ.verbs, who = body(actor), W = sf && sf.open && !sf.blown && !sf.torn ? BW.split(sf) : null;
    if (!W || !V || !V.work || sf.job && !sf.job.done) return null;
    const D = new Leaf(sf.pivot, 1).see(), G = sf.group.matrixWorld, n = new V3(G.elements[8], 0, G.elements[10]).normalize(), R = new V3(G.elements[0], 0, G.elements[2]).normalize();
    const shutAt = function (x, y, z, out) { return out.set(x - sf.dims.w / 2, y, z + sf.dims.d / 2).applyMatrix4(G); };
    const H = W.handle || { x: W.pull.x, y: W.pull.y, z: W.pull.z, L: 0, a0: 0, turn: 0 }, low = (sf.y + H.y) - (who.pos.y || 0) < 0.98;
    const x0 = Math.min(W.x0 + W.w, H.x + 0.10), clear = Math.sqrt(Math.max(0.2, Math.pow(W.x0 + W.w + 0.20, 2) - x0 * x0));
    const at = { x: 0, z: 0, yaw: Math.atan2(-n.x, -n.z), speed: 1.4 }, p = new V3(), look = new V3(), edge = new V3();
    shutAt(x0, 0, clear, p); at.x = p.x; at.z = p.z;
    let ph = 0, u = 0, from = sf.swing, wait = 0;
    sf.opening = 0;
    const J = V.work(actor, {
      key: "shut", at: at, calm: true, focus: look, broken: o.broken, lens: { pitch: low ? 0.40 : 0.16, boom: 2.2, up: low ? 0.92 : 1.2, x: R.x * 0.6, z: R.z * 0.6 },
      tick: function (J, dt) {
        const b = J.body, m = D.see().n; b.kneel = low && J.there ? 1 : 0; b.both = 1; b.lean = low ? 0.12 : 0.05; b.leanMax = 0.6; b.look = look;
        if (ph === 0) {
          D.at(W.x0 + W.w * 0.86, W.cy, W.face + 0.004, edge); look.copy(edge);
          const k = smooth((sf.swing - 0.55) / 0.5);          // his fingers round its edge, then the flat of his hand on it
          if (k > 0) { D.at(W.x0 + W.w + 0.012, W.cy + W.h * 0.18, W.face - 0.02, p); edge.lerp(p, k); }
          J.l.to(edge.x, edge.y, edge.z, m.x + (D.u.x - m.x) * k, 0.12, m.z + (D.u.z - m.z) * k, D.u.x * 0.8 + (m.x - D.u.x * 0.8) * k, 0.5 - 0.3 * k, D.u.z * 0.8 + (m.z - D.u.z * 0.8) * k, k > 0.5 ? "grip" : "plant"); J.l.rate = from !== sf.swing ? 60 : 26;
          if (!J.there || J.t < (low ? 0.4 : 0.2) || from === sf.swing && J.l.q.distanceTo(edge) > 0.06 && J.t < 1.4) return false;
          u += dt * (o.pace || 1) / 0.62;
          sf.swing = Math.max(0, from * (1 - smooth(u))); hang(sf);
          if (u >= 1) { ph = 1; u = 0; sf.swing = 0; hang(sf); D.see(); sfx("thud", edge.x, edge.z, 0.6); }
          return false;
        }
        const a = H.a0 + H.turn * (1 - smooth(u)), c = Math.cos(a), s = Math.sin(a);
        D.at(H.x + c * H.L, H.y + s * H.L, H.z + (H.L ? 0.03 : 0), p); look.copy(p);
        J.r.to(p.x, p.y, p.z, -R.x * s * 0.8 + n.x * 0.6, c * 0.8 + 0.1, -R.z * s * 0.8 + n.z * 0.6, -n.x * 0.9 - R.x * 0.1, -0.35, -n.z * 0.9 - R.z * 0.1, "grip");
        if (u <= 0 && J.r.q.distanceTo(p) > 0.05 && (wait += dt) < 0.7) return false;
        J.l.off(); J.r.rate = 60;
        u += dt * (o.pace || 1) / 0.34; turnHandle(sf, 1 - smooth(u));
        if (sf.parts && sf.parts.dial) sf.parts.dial.rotation.z -= dt * 9;
        if (u < 1) return false;
        sfx("switch", p.x, p.z, 0.7); sf.open = false;
        return true;
      },
      end: function (J, cut) { if (!sf.open) BW.shut(sf); if (o.done) o.done(cut); },
    });
    if (J) sf.job = J;
    return J;
  };
  let holeGeo = null;
  function holeAt(sf, x, y, z) {
    if (!holeGeo) holeGeo = new THREE.CircleGeometry(1, 12);
    const m = new THREE.Mesh(holeGeo, CBZ.cmat ? CBZ.cmat(0x050506) : new THREE.MeshBasicMaterial({ color: 0x050506 }));
    m.scale.setScalar(0.0065); m.position.set(x, y, z + 0.0012); sf.pivot.add(m);
    return m;
  }

  /* ============================================================
     WHAT A CHARGE LEAVES
     ============================================================ */
  // steel that was flat, as it is after: struck in, folded at the free edge, holed, black and blue
  function crater(o) {
    // o: { rho(phi), cx, cy, front, back, S, dent, hole, seed, kit, scale }
    const RI = 11, SG = 44, P = [], C = [], I = [], s = o.scale || 1;
    const field = function (x, y, r, j) {
      const f = (x * o.S - o.fold) / s;
      return -o.dent * Math.exp(-(r * r) / (0.16 * s * s)) + (f > 0 ? 0.30 * s * Math.pow(f, 1.5) * (1 + 0.4 * Math.sin(y / s * 3.1 + o.seed)) : 0)
        + 0.014 * s * (hash(Math.round(x * 40), Math.round(y * 40) + o.seed) - 0.5) - (j < 2 ? (2 - j) * 0.055 * s * (0.6 + hash(Math.round(x * 90), o.seed)) : 0);
    };
    o.field = function (x, y) { return field(x, y, Math.hypot(x, y), 9); };
    for (let face = 0; face < 2; face++) for (let j = 0; j <= RI; j++) for (let i = 0; i < SG; i++) {
      const a = i / SG * TAU, R = o.rho(a), h = o.hole * (0.72 + 0.7 * hash(i, 3 + o.seed)), r = lerp(h, R, Math.pow(j / RI, 0.85)), x = Math.cos(a) * r, y = Math.sin(a) * r;
      P.push(o.cx + x, o.cy + y, (face ? o.back : o.front) + field(x, y, r, j) * (face ? 0.85 : 1));
      const soot = clamp(1.35 * Math.exp(-(r * r) / (0.42 * s * s)) + 0.5 * (hash(i, 11 + o.seed) - 0.55) * (1 - j / RI), 0, 0.96), blue = Math.exp(-Math.pow((r / s - 0.62) / 0.12, 2)) * 0.5;
      let cr = 0.24, cg = 0.27, cb = 0.31;
      cr = lerp(cr, 0.27, blue); cg = lerp(cg, 0.21, blue); cb = lerp(cb, 0.24, blue);
      cr = lerp(cr, 0.030, soot); cg = lerp(cg, 0.028, soot); cb = lerp(cb, 0.027, soot);
      if (j === 0 && hash(i, 21) > 0.35) { cr = 0.52; cg = 0.53; cb = 0.55; }          // bare, where it tore
      C.push(cr, cg, cb);
    }
    const at = function (f, j, i) { return f * (RI + 1) * SG + j * SG + (i % SG); };
    for (let j = 0; j < RI; j++) for (let i = 0; i < SG; i++) {
      I.push(at(0, j, i), at(0, j + 1, i), at(0, j + 1, i + 1), at(0, j, i), at(0, j + 1, i + 1), at(0, j, i + 1));
      I.push(at(1, j, i), at(1, j + 1, i + 1), at(1, j + 1, i), at(1, j, i), at(1, j, i + 1), at(1, j + 1, i + 1));
    }
    for (let i = 0; i < SG; i++) {
      I.push(at(0, RI, i), at(1, RI, i), at(1, RI, i + 1), at(0, RI, i), at(1, RI, i + 1), at(0, RI, i + 1));
      I.push(at(0, 0, i), at(1, 0, i + 1), at(1, 0, i), at(0, 0, i), at(0, 0, i + 1), at(1, 0, i + 1));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose();
    o.kit.put(flat, new THREE.Matrix4(), 0xffffff, "metal", true, true);
  }
  // soot as it is thrown: over whatever is behind the door, and out along the floor
  let sootMat = null;
  function soot(parent, o) {
    const P = [], C = [], I = [], SG = 30;
    const strip = function (pt, al, rings) {
      const b0 = P.length / 3;
      for (let j = 0; j <= rings; j++) for (let i = 0; i <= SG; i++) { const p = pt(j / rings, i / SG); P.push(p[0], p[1], p[2]); C.push(0.022, 0.020, 0.018, al(j / rings, i / SG, i)); }
      for (let j = 0; j < rings; j++) for (let i = 0; i < SG; i++) { const a = b0 + j * (SG + 1) + i, b = a + SG + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    };
    if (o.plate) strip(function (j, i) { const a = i * TAU, r = o.plate.r + j * o.plate.w; return [Math.cos(a) * r, o.plate.y + Math.sin(a) * r, o.plate.z]; },
      function (j, i, k) { return Math.pow(1 - j, 1.3) * 0.85 * (0.6 + 0.5 * hash(k % SG, 5)); }, 4);
    strip(function (j, i) { const a = (i - 0.5) * 2.5, r = j * o.far; return [Math.sin(a) * r, o.floor, (o.z0 || 0) + Math.cos(a) * r]; },
      function (j, i, k) { return Math.pow(1 - j, 1.5) * 0.72 * (0.8 + 0.28 * hash(k, 9)) * (1 - Math.pow(Math.abs(i * 2 - 1), 4)); }, 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I);
    if (!sootMat) sootMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(g, sootMat); m.name = "soot"; m.renderOrder = 1; parent.add(m);
    return m;
  }
  function sag(d, dt) {
    const w = d.blown, k = w.k;
    w.vl += (-(k ? 60 : 60) * (w.lean - w.toLean) - 7 * w.vl) * dt; w.lean += w.vl * dt;
    w.vr += (-80 * (w.roll - w.toRoll) - 9 * w.vr) * dt; w.roll += w.vr * dt;
    w.lift = w.toLift * clamp(w.lean / (w.toLean || 1), 0, 1.2);
    w.t += dt; w.still = w.t > 1.1 && Math.abs(w.vl) + Math.abs(w.vr) < 0.02;
  }
  /* The charge was on the outside, so the leaf cannot go in: the seat throws
     it back, off its top hinge, with its bolts still out. */
  BW.blow = function (d, at) { return safely(function () { return blow(d, at, false); }); };
  function blow(d, at, still) {
    const KIT = CBZ.storeFixtureKit, big = !d.grade;
    if (!d.pivot || d.blown) return;
    const S = d.hingeSign || 1, seed = Math.round(Math.abs((d.x || 0) * 3.1 + (d.z || 0) * 1.7)) % 97;
    d.y0 = d.pivot.position.y;
    d.blown = { t: 0, lean: 0, roll: 0, lift: 0, vl: still ? 0 : 1.4, vr: 0, back: big ? 0.34 : 0.5, toLean: big ? 0.115 : 0.10, toRoll: big ? 0.012 : 0.05, toLift: big ? 0.045 : 0, still: still, k: big ? 1 : 0 };
    d.sw = big ? 8.5 : 16; d.hit = 0;
    if (KIT && !big && !d.works) BW.split(d);
    const W = d.works, wreck = new THREE.Group(); wreck.name = "blown-leaf";
    if (KIT && W) {
      const k = KIT.create().frame(0, 0, 0, 0), LITE = 0x3c4046, BLK = 0x121211, H = Math.PI / 2;
      if (big) {
        const R = d.round ? Math.min(d.dw, d.dh) / 2 - 0.03 : 0, cy = W.wheel.y, hw = d.dw / 2 - 0.03, hh = d.dh / 2 - 0.03;
        const rho = d.round ? function () { return R; } : function (a) { return Math.min(hw / Math.max(1e-3, Math.abs(Math.cos(a))), (Math.sin(a) > 0 ? d.dh - 0.05 - cy : cy - 0.05) / Math.max(1e-3, Math.abs(Math.sin(a)))); };
        const o = { rho: rho, cx: 0, cy: cy, front: W.face, back: 0.10, S: S, dent: 0.26, hole: 0.15, fold: 0.42, seed: seed, kit: k };
        crater(o);
        if (d.round) {                                       // the bright rim, out of true; and what is left of the wheel's boss
          const g = new THREE.TorusGeometry(R - 0.03, 0.05, 6, 52), p = g.attributes.position, c = new Float32Array(p.count * 3);
          for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), so = 0.25 + 0.5 * hash(Math.round(Math.atan2(y, x) * 6), seed); p.setZ(i, p.getZ(i) + o.field(x, y)); c[i * 3] = 0.42 * so; c[i * 3 + 1] = 0.44 * so; c[i * 3 + 2] = 0.47 * so; }
          g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.computeVertexNormals();
          k.put(g, new THREE.Matrix4().makeTranslation(0, cy, W.face), 0xffffff, "metal", true, true);
        }
        for (let i = 0; i < 5; i++) { const a = i * 1.31 + seed, r = 0.44 + 0.12 * hash(i, seed); k.cyl(Math.cos(a) * r, cy + Math.sin(a) * r, W.face - 0.02, 0.022, 0.022, 0.30 + 0.16 * hash(i, 5), i % 2 ? LITE : BLK, "metal", 0.5 * (hash(i, 7) - 0.5), 0.9 * (hash(i, 8) - 0.5), a + H + 0.5 * (hash(i, 9) - 0.5), 8); }
        for (let i = 0; i < 9; i++) { const a = (i + 0.5) * TAU / 9, rr = (d.round ? R : Math.min(hw, hh)) - 0.02; k.cyl(Math.cos(a) * rr, cy + Math.sin(a) * rr, 0.09, 0.045, 0.045, 0.16, LITE, "metal", 0.3 * (hash(i, 2) - 0.5), 0.8 * (hash(i, 4) - 0.5), a + H + 0.3 * (hash(i, 6) - 0.5), 8); }
        k.build(wreck); wreck.position.x = S * d.dw / 2;
        for (const c of d.leaf.children) c.visible = false;
        d.leaf.visible = true; d.pivot.add(wreck);
      } else {
        const cx = W.x0 + W.w / 2, s = Math.min(W.w, W.h) / 1.9;
        const rho = function (a) { return Math.min(W.w / 2 / Math.max(1e-3, Math.abs(Math.cos(a))), W.h / 2 / Math.max(1e-3, Math.abs(Math.sin(a)))); };
        crater({ rho: rho, cx: cx, cy: W.cy, front: W.face, back: W.back, S: 1, dent: 0.30 * s, hole: 0.10 * s, fold: 0.10 * W.w, seed: seed, kit: k, scale: s });
        for (let i = 0; i < 3; i++) k.cyl(W.x0 + W.w - 0.01, W.cy + (i - 1) * W.h * 0.33, (W.face + W.back) / 2, 0.011, 0.011, 0.06, LITE, "metal", 0, 0.5 * (hash(i, seed) - 0.5), H + 0.6 * (hash(i, 4) - 0.5), 8);
        k.build(wreck); d.pivot.add(wreck); d.leaf.visible = false;
        for (const n in d.parts) d.parts[n].visible = false;
        if (d.hole) d.hole.visible = false;
      }
      d.wreck = wreck;
    }
    if (big && W) { d.sootMesh = soot(d.group, { plate: d.round ? { r: Math.min(d.dw, d.dh) / 2 - 0.04, w: 0.5, y: W.wheel.y, z: 0.137 } : null, far: 2.9, floor: 0.022, z0: 0.05 }); draw(d, 1); if (d.bolts) d.bolts.mesh.visible = false; }
    else if (d.dims) d.sootMesh = soot(d.group, { far: 1.2, floor: (d.floorY || d.y) - d.y + 0.008, z0: d.dims.d / 2 });
    if (still) return;
    // what comes off it
    d.pivot.updateWorldMatrix(true, true);
    const D = new Leaf(d.pivot, S).see(), c = W ? D.at(big ? W.wheel.x : W.x0 + W.w / 2, big ? W.wheel.y : W.cy, W.face + 0.1, new V3()) : new V3(d.x, d.y + 1, d.z);
    if (big && d.wheel && CBZ.debris && CBZ.debris.shatter) {
      d.wheel.visible = true;
      safely(function () { CBZ.debris.shatter(d.wheel, { at: { x: c.x - D.n.x * 0.5, y: c.y - 0.2, z: c.z - D.n.z * 0.5 }, power: 1.5, whole: true, snap: false, owner: "vault:" + d.id, grit: 0.4, dust: 0.3 }); });
      d.wheel.visible = false;
    }
    const fl = big ? d.y : d.floorY;
    if (CBZ.volfx) {
      CBZ.volfx.sparks(c.x, c.y, c.z, big ? 46 : 22, { speed: big ? 9 : 6, nrm: { x: D.n.x, y: 0.25, z: D.n.z }, floorY: fl, ember: 0.4, life: 0.9 });
      safely(function () { CBZ.volfx.fire(c.x, c.y - (big ? 0.5 : 0.1), c.z, { size: big ? 0.16 : 0.06, dur: big ? 8 : 3, smoke: 1.6 }); });
    }
    if (big && CBZ.breachBlowOut) safely(function () { CBZ.bulletImpact && CBZ.bulletImpact(c, D.n, { kind: "metal", power: 2 }); });
    const MW = CBZ.moneyWork;
    if (MW && MW.notes) {
      const inX = -D.n.x, inZ = -D.n.z, k = big ? 0.7 : 0.05;
      MW.notes((big ? d.x : sfx3(d, "x")) + inX * k, fl + (big ? 1.2 : d.y - fl + d.h * 0.5), (big ? d.z : sfx3(d, "z")) + inZ * k, big ? 70 : 16, { spread: big ? 1.7 : 0.8, up: big ? 2.9 : 1.6, vx: D.n.x * (big ? 2.2 : 1.1), vz: D.n.z * (big ? 2.2 : 1.1), life: 70, floorY: fl });
    }
  }
  function sfx3(d, k) { return d[k]; }

  /* as it is found, by somebody who was not there */
  BW.stand = function (d) {
    const big = !d.grade;
    d.opening = 0; d.sw = 0; d.hit = 1;
    if (big) draw(d, 1); else { BW.split(d); turnHandle(d, 1); }
    if (d.breached) { safely(function () { blow(d, null, true); }); const w = d.blown; if (w) { w.lean = w.toLean; w.roll = w.toRoll; w.lift = w.toLift; } d.swing = big ? VOPEN - 0.12 : SOPEN - 0.3; }
    else d.swing = big ? VOPEN : SOPEN;
    hang(d);
    if (big) { light(d); stands(d); }
  };
  BW.shut = function (d) {
    const big = !d.grade;
    if (d.job && !d.job.done) d.job.stop("stopped");
    d.job = null; d.puller = null; d.swing = d.opening = d.sw = 0; d.hit = 0; d.heard = d.forced = d.bore = 0; d.torn = false;
    if (d.blown) {
      d.pivot.position.y = d.y0 || 0; d.blown = null;
      if (d.wreck && d.wreck.parent) d.wreck.parent.remove(d.wreck);
      if (d.sootMesh && d.sootMesh.parent) { d.sootMesh.parent.remove(d.sootMesh); d.sootMesh.geometry.dispose(); }
      d.wreck = d.sootMesh = null;
      if (d.leaf) { d.leaf.visible = true; for (const c of d.leaf.children) c.visible = true; }
    }
    if (d.hole) { if (d.hole.parent) d.hole.parent.remove(d.hole); d.hole = null; }
    if (d.shaft) d.shaft.visible = false;
    if (big) { draw(d, 0); if (d.bolts) d.bolts.mesh.visible = true; unstand(d); } else { BW.whole(d); BW.empty(d); }
    if (d.dial) d.dial.rotation.z = 0;
    hang(d);
  };

  /* ============================================================
     ON ITS SHELVES
     ============================================================ */
  const NOTE = { 10000: 0, 2000: 1, 5000: 2 }, CW = 0.0735, CL = 0.166, CT = 0.0126;
  BW.fill = function (sf, dollars, room) {
    BW.empty(sf);
    if (!sf.dims || !CBZ.moneyBundles) return;
    const W = BW.split(sf), w = sf.dims.w, h = sf.dims.h, d = sf.dims.d, t = W ? W.t : 0.04, zc = W ? W.zc : 0, most = dollars + (room || 0);
    const inner = d - t - 0.05, iw = w - 2 * t - 0.03, shelf = h >= 0.6, y0 = t + 0.005, y1 = t + (h - 2 * t) * 0.58 + 0.010;
    const unit = most >= 400000 ? 10000 : most >= 120000 ? 5000 : 2000, all = Math.ceil(most / unit);
    const side = sf.aside ? 0.085 : 0, cols = Math.max(1, Math.floor((iw - side) / CW)), rows = Math.max(1, Math.min(3, Math.floor(inner / CL)));      // (aside: a strip along the right wall is kept for something else)
    const lev = shelf ? [{ y: y1, up: h - t - y1 - 0.02 }, { y: y0, up: y1 - y0 - 0.03 }] : [{ y: y0, up: h - 2 * t - 0.02 }];
    const st = { of: dollars, left: dollars, unit: unit, all: all, slots: [], cols: cols, rows: rows, mesh: null, props: null };
    // the fullest shelf first; columns of three or more, from the hinge side to the lock's
    // (one that is added to: in fives, so that what lies there never has to move)
    let need = all;
    for (let l = 0; l < lev.length && need > 0; l++) {
      const L = lev[l], max = Math.max(1, Math.floor(L.up / CT)), high = room == null ? clamp(Math.ceil(need / (cols * rows)), Math.min(max, 4), max) : 5;
      for (let j0 = 0; j0 < (room == null ? 1 : max) && need > 0; j0 += high) for (let c = 0; c < cols && need > 0; c++) for (let r = 0; r < rows && need > 0; r++) {
        const k = c * 7 + r * 3 + l * 11;
        for (let j = j0; j < Math.min(max, j0 + high) && need > 0; j++, need--) st.slots.push([(c - (cols - 1) / 2) * CW - side / 2 + 0.004 * (hash(k, j) - 0.5), L.y + j * CT, zc - inner / 2 + CL / 2 + 0.012 + r * CL + 0.010 * (hash(j, k) - 0.5) + (inner - rows * CL) * 0.45, 0.10 * (hash(k + 1, j) - 0.5), l]);
      }
    }
    while (need-- > 0) { const s = st.slots[st.slots.length - 1] || [0, y0, zc, 0, 0]; st.slots.push([s[0], s[1] + CT * 0.2, s[2], s[3], s[4]]); }
    if (all > 0) {
      const m = st.mesh = CBZ.moneyBundles(all); m.name = "safe-money"; m.receiveShadow = true; m.frustumCulled = false;
      for (let i = 0; i < all; i++) { m.setMatrixAt(i, slotLocal(st, i, _m)); m.setNote(i, NOTE[unit]); }
      m.count = Math.ceil(dollars / unit); m.instanceMatrix.needsUpdate = true; sf.group.add(m);
    }
    st.props = props(sf, W, w, h, d, t, zc, st);
    sf.stock = st;
  };
  function slotLocal(st, i, out) { const s = st.slots[Math.min(i, st.slots.length - 1)]; return out.compose(_p.set(s[0], s[1], s[2]), _q.setFromEuler(_e.set(0, s[3], 0)), _s.set(1, 1, 1)); }
  BW.empty = function (sf) {
    const st = sf.stock; sf.stock = null;
    if (!st) return;
    if (st.mesh) { if (st.mesh.parent) st.mesh.parent.remove(st.mesh); if (st.mesh.dispose) st.mesh.dispose(); }
    if (st.thing && st.thing.parent) st.thing.parent.remove(st.thing);
    if (st.props && st.props.parent) { st.props.parent.remove(st.props); st.props.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); }); }
  };
  // papers: what else people keep in one. Behind and beside the money, never under it.
  function props(sf, W, w, h, d, t, zc, st) {
    const KIT = CBZ.storeFixtureKit; if (!KIT || sf.grade === "box") return null;
    const g = new THREE.Group(), k = KIT.create().frame(0, 0, 0, 0), s = Math.round(Math.abs(sf.x * 7 + sf.z * 13)) % 991, r = function (i) { return hash(s, i); };
    const free = h >= 0.6 && (st.slots.length === 0 || st.slots[st.slots.length - 1][4] === 0), y = t + 0.005, iw = w - 2 * t;
    if (free) {                                              // the floor of it is all paper
      let yy = y; const n = 2 + Math.floor(r(1) * 3), MAN = [0xd9bd7f, 0xcfae6a, 0xb9c2c9, 0xe6dfcc];
      for (let i = 0; i < n; i++) { const th = 0.008 + 0.022 * r(10 + i); k.box(-iw * 0.18 + 0.02 * (r(20 + i) - 0.5), yy + th / 2, zc + 0.01 * (r(30 + i) - 0.5), Math.min(0.30, iw * 0.55), th, Math.min(0.235, d * 0.5), MAN[Math.floor(r(40 + i) * 4)], "solid", 0, 0.14 * (r(50 + i) - 0.5), 0); yy += th + 0.001; }
      k.box(-iw * 0.18, yy + 0.002, zc + 0.02, 0.215, 0.002, 0.10, 0xf0eee6, "solid", 0, 0.35 * (r(3) - 0.5), 0);       // an envelope on top
      if (sf.keeps && sf.keepsModel) {                       // (a jeweller's: his stones on their tray)
        const m = sf.keepsModel(sf, Math.min(0.34, iw * 0.6), Math.min(0.24, d * 0.52));
        m.userData.item = sf.keeps; m.position.set(-iw * 0.18, yy + 0.004, zc + 0.02); sf.group.add(m); st.thing = m;
      } else if (sf.keeps && CBZ.itemAssetBaked) {           // and on that, sometimes, a thing of worth (city/bank.js)
        let m = null; try { m = CBZ.itemAssetBaked(null, sf.keeps); } catch (e) { m = null; }
        if (m) { m.geometry._shared = true; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); m.name = "kept"; m.userData.item = sf.keeps; m.position.set(-iw * 0.18, yy + 0.005 - m.geometry.boundingBox.min.y, zc + 0.05); m.rotation.y = 0.9 * (r(5) - 0.5); sf.group.add(m); st.thing = m; }
      }
      if (iw > 0.42) { const bx = iw * 0.27; for (let i = 0; i < 3; i++) k.box(bx + i * 0.034 - 0.04, y + 0.115, zc - 0.03, 0.030, 0.23, 0.17, [0x5b2f2a, 0x23364a, 0x2f4433][i], "solid", 0, 0, i === 2 ? -0.10 : 0); }
    } else if (h < 0.6) k.box(0, h - t - 0.05, zc - d * 0.18, iw * 0.7, 0.004, 0.10, 0xf0eee6, "solid", -0.9, 0, 0);
    k.build(g); g.name = "safe-papers"; sf.group.add(g);
    return g;
  }
  BW.left = function (sf) { const st = sf.stock; return st ? Math.ceil(st.left / st.unit) : 0; };
  // a thing that lies in it, for a hand: p its place in the safe's own metres
  BW.lies = function (sf, p, q) {
    sf.group.updateWorldMatrix(true, false);
    const G = sf.group.matrixWorld, e = G.elements, L = Math.hypot(e[8], e[10]) || 1, edge = sf.dims.d / 2 - p.z, w = new V3().copy(p).applyMatrix4(G);
    return { x: w.x, y: w.y, z: w.z, q: new THREE.Quaternion().setFromRotationMatrix(G).multiply(q), fx: -e[8] / L, fz: -e[10] / L, edge: edge, roof: e[13] + sf.dims.h, brace: braceOf(sf) };
  };
  // where a hand goes that holds on to it: the front of its top, on his left
  function braceOf(sf) { return sf.grade === "wall" ? null : new V3(-sf.dims.w * 0.27, sf.dims.h + 0.004, sf.dims.d / 2 - 0.09).applyMatrix4(sf.group.matrixWorld); }
  /* take(want) -> dollars that really left the books (city/bank.js) */
  BW.store = function (sf, take, mark, adding) {
    const st = sf.stock; if (!st) return null;
    sf.group.updateWorldMatrix(true, false);
    const e = sf.group.matrixWorld.elements, fx = -e[8], fz = -e[10], L = Math.hypot(fx, fz) || 1, G = sf.group.matrixWorld;
    const top = st.slots.length ? st.slots[clamp(BW.left(sf) - (adding ? 0 : 1), 0, st.slots.length - 1)] : [0, 0.1, 0, 0, 0];
    const _p2 = new V3(0, sf.dims.h, 0).applyMatrix4(G);
    _p.set(0, top[1], st.slots.length ? top[2] : 0).applyMatrix4(G);
    return {
      x: _p.x, y: _p.y - 0.02, z: _p.z, fx: fx / L, fz: fz / L, edge: sf.dims.d / 2 + 0.02 - (st.slots.length ? top[2] : 0), low: 0, side: -1, one: sf.dims.w < 0.8, safe: sf, roof: _p2.y, brace: braceOf(sf),
      name: sf.name, src: sf.id,
      n: function () { return BW.left(sf); }, unit: function () { return st.unit; }, note: function () { return NOTE[st.unit]; },
      slot: function (j, out) { return slotLocal(st, j, out).premultiply(G); },
      take: function (k) {
        const left = BW.left(sf), got = take(Math.max(0, st.left - (left - k) * st.unit)) | 0;
        st.left = Math.max(0, st.left - got); if (st.mesh) st.mesh.count = BW.left(sf);
        return got;
      },
      give: function (d) { st.left += d; if (st.mesh) st.mesh.count = Math.min(st.all, BW.left(sf)); },
      mark: mark || null,
      ok: function () { return sf.stock === st && sf.open; },
    };
  };
})();
