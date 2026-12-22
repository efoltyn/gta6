/* ============================================================
   city/beamshadows.js — WHAT STANDS IN A BEAM. (Gang City, Frontier)

   A torch in the dark is two things at once: the light on a man, and the black
   shape that leaps up behind him. Without the second the beam goes through
   people like glass. And the first thing a torch finds at night is not a body
   at all, it is a pair of eyes.

   Two beams throw shadows: yours (the torch, the phone, the car's lamps:
   CBZ.playerFlashlight.beam) and the one other real lamp on the street
   (city/nighttorches.js: an officer's torch, a passing car). For the few
   people nearest each lamp and inside its cone:

     ON THE GROUND  a wedge from his feet away from the light, widening as the
                    light spreads, laid along the drawn ground;
     ON THE WALL    where the wedge meets one, his own outline, as large as the
                    light makes it: a man three metres from a torch and nine
                    from the wall behind him is three times his size up there.
                    That is the officer coming up the alley behind you.
     THE EYES       an animal facing the light gives it straight back from
                    twice as far as you can make out the animal (the hunting
                    red of city/wildlife.js stays its own); a man, a glint.

   No shadow map: one more light that casts would add a depth pass over the
   street and a sampler to every lit program in the game, phones included. This
   is a quad or two per body, black, over a surface that is only ever bright
   because the same beam lit it. Four bodies a beam (two on a phone); nobody in
   a beam, or daylight: one early return. Nothing allocated per frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.nightSight || !CBZ.onAlways) return;
  const NS = CBZ.nightSight, PER = CBZ.isMobileDevice ? 2 : 4;
  // frames between two looks for the wall behind him, and at the ground under his shadow
  const LAG = CBZ.isMobileDevice ? 8 : 5;
  const LONG = 15, MAN = 1.76, ROWS = 6, COLS = 3;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function step(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  /* ---- the two shapes, computed (no canvas): alpha of a black texture ----- */
  function shape(w, h, f) {
    const d = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = Math.round(255 * clamp01(f((x + 0.5) / w * 2 - 1, (y + 0.5) / h)));
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    if (CBZ.texKeep) CBZ.texKeep(t);
    return t;
  }
  // u -1..1 across, v 0 at his feet .. 1 at the far end: two legs that close
  // into a body, soft at the sides, gone at the end
  function wedge(u, v) {
    const legs = 1 - step(0.06, 0.20, v), a = Math.abs(u);
    const body = 1 - step(0.62, 0.98, a), gap = 1 - 0.75 * legs * (1 - step(0.10, 0.30, a));
    return 0.88 * body * gap * (1 - step(0.45, 1, v)) * step(0, 0.02, v);
  }
  // a man standing, seen from the front: distance to a handful of rounded limbs
  const LIMBS = [ // x0, y0, x1, y1, radius (his height = 1, x in the same units)
    [0, 0.925, 0, 0.945, 0.058], [0, 0.80, 0, 0.88, 0.030], [-0.085, 0.79, 0.085, 0.79, 0.040], [-0.03, 0.60, -0.045, 0.77, 0.075], [0.03, 0.60, 0.045, 0.77, 0.075], [-0.035, 0.50, 0.035, 0.50, 0.062],
    [-0.055, 0.03, -0.05, 0.50, 0.040], [0.065, 0.03, 0.05, 0.50, 0.040], [-0.125, 0.77, -0.155, 0.60, 0.027], [-0.155, 0.60, -0.145, 0.44, 0.023], [0.125, 0.77, 0.155, 0.60, 0.027], [0.155, 0.60, 0.145, 0.44, 0.023],
  ];
  function man(u, v) {
    const x = u * 0.27; let best = 9;
    for (const L of LIMBS) {
      const ex = L[2] - L[0], ey = L[3] - L[1], q = clamp01(((x - L[0]) * ex + (v - L[1]) * ey) / (ex * ex + ey * ey + 1e-9));
      best = Math.min(best, Math.hypot(x - L[0] - ex * q, v - L[1] - ey * q) - L[4]);
    }
    return 0.92 * (1 - step(-0.012, 0.022, best));
  }

  /* ---- a slot: one body in one beam ---------------------------------------- */
  let texWedge = null, texMan = null, cardGeo = null;
  const slots = [];
  function black(map) {
    return new THREE.MeshBasicMaterial({ color: 0x000000, map: map, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -6 });
  }
  function make() {
    if (!texWedge) {
      texWedge = shape(32, 64, wedge); texMan = shape(64, 128, man);
      cardGeo = new THREE.PlaneGeometry(1, 1);
    }
    const g = new THREE.BufferGeometry(), uv = new Float32Array(ROWS * COLS * 2), idx = [];
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      uv[(j * COLS + i) * 2] = i / (COLS - 1); uv[(j * COLS + i) * 2 + 1] = j / (ROWS - 1);
      if (j < ROWS - 1 && i < COLS - 1) { const a = j * COLS + i; idx.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1); }
    }
    const pos = new THREE.BufferAttribute(new Float32Array(ROWS * COLS * 3), 3); pos.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", pos); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const floor = new THREE.Mesh(g, black(texWedge)), wall = new THREE.Mesh(cardGeo, black(texMan));
    floor.matrixAutoUpdate = false; floor.renderOrder = 2.5; wall.renderOrder = 2.5;       // over the pools of light (2), under the lit air (3)
    for (const m of [floor, wall]) { m.visible = false; m.frustumCulled = false; m.userData.mover = true; m.userData.roadPaint = true; m.raycast = function () {}; CBZ.scene.add(m); }
    return { who: null, key: null, beam: 0, floor: floor, wall: wall, k: 0, seen: false, cast: 0, t: LONG, hit: { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 }, rows: new Float32Array(ROWS), tick: 0 };
  }

  /* ---- the eyes: one draw for all of them ----------------------------------- */
  const EYES = 24;
  const eyes = { pts: null, n: 0, pos: new Float32Array(EYES * 3), col: new Float32Array(EYES * 4) };
  function eyePoints() {
    if (eyes.pts) return eyes.pts;
    const g = new THREE.BufferGeometry();
    const p = new THREE.BufferAttribute(eyes.pos, 3), c = new THREE.BufferAttribute(eyes.col, 4);
    p.setUsage(THREE.DynamicDrawUsage); c.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", p); g.setAttribute("aCol", c);
    const m = new THREE.ShaderMaterial({
      uniforms: { uProj: { value: 1000 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: [
        "attribute vec4 aCol; uniform float uProj; varying vec3 vC;",
        "void main() {",
        "  vec4 mv = modelViewMatrix * vec4( position, 1.0 ); float d = length( mv.xyz );",
        "  float px = aCol.a * uProj / max( d, 0.5 ), ps = clamp( px, 2.0, 26.0 );",
        "  vC = aCol.rgb * min( 1.0, px / ps + 0.25 );",
        "  mv.xyz *= 1.0 - 0.06 / max( d, 0.2 );",                        // just proud of the eyeball
        "  gl_Position = projectionMatrix * mv; gl_PointSize = ps;",
        "}",
      ].join("\n"),
      fragmentShader: [
        "varying vec3 vC;",
        "void main() {",
        "  vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot( q, q ); if ( r >= 1.0 ) discard;",
        "  gl_FragColor = vec4( vC * ( exp( -r * 9.0 ) + 0.25 * exp( -r * 2.5 ) * ( 1.0 - r ) ), 1.0 );",
        "}",
      ].join("\n"),
    });
    m.name = "eyeshine";
    eyes.pts = new THREE.Points(g, m);
    eyes.pts.frustumCulled = false; eyes.pts.matrixAutoUpdate = false; eyes.pts.renderOrder = 4; eyes.pts.raycast = function () {};
    eyes.pts.userData.mover = true;
    CBZ.scene.add(eyes.pts);
    return eyes.pts;
  }
  function eye(x, y, z, r, g, b, size) {
    if (eyes.n >= EYES) return;
    const i = eyes.n++;
    eyes.pos[i * 3] = x; eyes.pos[i * 3 + 1] = y; eyes.pos[i * 3 + 2] = z;
    eyes.col[i * 4] = r; eyes.col[i * 4 + 1] = g; eyes.col[i * 4 + 2] = b; eyes.col[i * 4 + 3] = size;
  }
  const _e = new THREE.Vector3(), _f = new THREE.Vector3(), _q = new THREE.Quaternion();
  // how squarely a head faces the light: the shine is a mirror behind a lens
  function facing(obj, axisX, B) {
    obj.getWorldQuaternion(_q); _f.set(axisX ? 1 : 0, 0, axisX ? 0 : 1).applyQuaternion(_q);
    const dx = B.ox - _e.x, dy = B.oy - _e.y, dz = B.oz - _e.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    return (_f.x * dx + _f.y * dy + _f.z * dz) / d;
  }
  function manEyes(p, B, k) {
    const ch = p.char, n = ch && ch.neck, P = ch && ch.profile;
    if (!n || !P || !(P.headSize > 0)) return;
    const hk = P.headSize / 0.60;
    n.updateWorldMatrix(true, false);
    for (let s = -1; s <= 1; s += 2) {
      n.localToWorld(_e.set(0.118 * hk * s, 0.30 * hk, 0.265 * hk));
      const f = facing(n, false, B);
      if (f < 0.72) return;
      const g = k * 0.55 * step(0.72, 0.97, f);
      eye(_e.x, _e.y, _e.z, g, g * 0.72, g * 0.55, 0.018);
    }
  }
  function beastEyes(a, B, d, reach) {
    const hm = a.gait && a.gait.headMesh;
    if (!hm || a.dead) return;
    const de = hm.userData && hm.userData.eyes, g = hm.geometry && hm.geometry.parameters || {};
    hm.updateWorldMatrix(true, false);
    for (let i = 0; i < 2; i++) {
      if (de && de[i]) _e.set(de[i][0], de[i][1], de[i][2]);
      else _e.set((g.width || 0.4) / 2, (g.height || 0.4) * 0.22, (i ? 1 : -1) * (g.depth || 0.4) * 0.42);
      hm.localToWorld(_e);
      const f = facing(hm, true, B);                        // (a beast's head looks down its own +x)
      if (f < 0.35) return;
      const k = 1.5 * step(0.35, 0.8, f) * (1 - step(reach * 0.8, reach, d));
      eye(_e.x, _e.y, _e.z, 0.55 * k, 0.95 * k, 0.60 * k, 0.05);
    }
  }

  /* ---- who stands in which beam, seven times a second ------------------------ */
  function inCone(B, x, z, y, far) {
    const px = x - B.ox, pz = z - B.oz, d2 = px * px + pz * pz;
    if (d2 > far * far || d2 < 0.8 || Math.abs(y + 1 - B.oy) > 4 + 0.1 * Math.sqrt(d2)) return -1;
    const bx = B.x - B.ox, bz = B.z - B.oz, bl = Math.sqrt(bx * bx + bz * bz);
    if (bl < 0.4 || px * bx + pz * bz < B.cos * Math.sqrt(d2) * bl) return -1;
    if (B.wall && d2 > bl * bl) return -1;                                     // the wall is in front of him
    return Math.sqrt(d2);
  }
  const _w = [], _d = [];
  let nw = 0;
  function near(p, d) {
    let i = nw;
    if (i >= PER) { if (d >= _d[PER - 1]) return; i = PER - 1; } else nw++;
    while (i > 0 && _d[i - 1] > d) { _w[i] = _w[i - 1]; _d[i] = _d[i - 1]; i--; }
    _w[i] = p; _d[i] = d;
  }
  // (a man asleep in his bunk threw the shadow of a man standing in front of the lockers)
  function stands(p) { return p && p.pos && !p.dead && !(p.ko > 0) && !p._propBed && !p._propLie && !p.inCar && !(p.enterT > 0) && p.group && p.group.visible; }
  function pick(B, bi, holder) {
    nw = 0;
    const far = Math.min(B.reach || 20, 30);
    B.body = 0;
    for (let q = 0; q < 2; q++) {
      const L = q ? CBZ.cityPeds : CBZ.cityCops;
      if (L) for (let i = 0; i < L.length; i++) { const p = L[i]; if (!p || !p.pos || p === holder) continue; const d = inCone(B, p.pos.x, p.pos.z, p.pos.y, far); if (d > 0 && stands(p)) near(p, d); }
    }
    // you, in somebody else's light (not from behind your own eyes)
    const Y = CBZ.player;
    if (bi && Y && Y.pos && !Y.dead && !Y.driving && !Y._aircraft && !(CBZ.fps && CBZ.fps.active)) { const d = inCone(B, Y.pos.x, Y.pos.z, Y.pos.y, far); if (d > 0) near(Y, d * 0.5); }
    if (nw && !bi) B.body = _d[0];                                              // your eye stops down for him (playerflashlight.js shine)
    for (let i = 0; i < nw; i++) {
      const p = _w[i]; _w[i] = null;
      let S = null, idle = null;
      for (const s of slots) { if (s.beam === bi && s.who === p) { S = s; break; } if (!s.who && !idle) idle = s; }
      if (!S) { S = idle; if (!S) { if (slots.length >= PER * 2) continue; S = make(); slots.push(S); } S.who = p; S.beam = bi; S.k = 0; S.cast = 0; S.tick = 0; }
      S.seen = true;
    }
  }

  function ground(x, z) {
    const A = CBZ.city && CBZ.city.arena;
    let y = A && A.groundDecalY ? +A.groundDecalY(x, z) : NaN;
    if (!(y === y) && A && A.groundHeightAt) y = +A.groundHeightAt(x, z);
    return y;
  }
  const _n = new THREE.Vector3(), _u = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(), _m = new THREE.Matrix4();
  function drive(S, B, dt) {
    const p = S.who, x = p.pos.x, z = p.pos.z, dx = x - B.ox, dz = z - B.oz, d = Math.sqrt(dx * dx + dz * dz) || 1e-3, ux = dx / d, uz = dz / d;
    S.k = S.seen ? Math.min(1, S.k + dt * 7) : Math.max(0, S.k - dt * 7);
    const y0 = p.pos.y, h = MAN * (p.group && p.group.scale ? p.group.scale.y || 1 : 1) * (p._propSeat && p.state === "sit" ? 0.74 : 1), hl = Math.max(0.25, B.oy - y0);
    // how strong the light is on him is how black his shadow is
    const e = S.k * (B.kind === "phone" ? 0.55 : 0.95) * (1 - step((B.reach || 20) * 0.45, (B.reach || 20) * 0.95, d));
    let far = hl > h + 0.05 ? Math.min(LONG, d * h / (hl - h)) : LONG;
    if (--S.cast <= 0) {
      S.cast = LAG;
      const H = CBZ.torchBeam && CBZ.torchBeam.cast(x + ux * 0.35, y0 + 0.9, z + uz * 0.35, ux, 0, uz, LONG, null, S.hit);
      S.t = H && H.hit && H.wall ? H.t + 0.35 : LONG;
    }
    const wall = S.t < Math.min(far + 0.01, LONG - 0.1);
    if (wall) far = S.t * 1.7;                                                 // (its fading end goes into the wall)
    // the wedge, laid on the drawn ground, the light's own spread its width
    const P = S.floor.geometry.attributes.position.array, resample = (S.tick++ % (LAG - 1)) === 0;
    for (let j = 0, o = 0; j < ROWS; j++) {
      const s = far * j / (ROWS - 1), w = 0.27 * (d + s) / d, cx = x + ux * s, cz = z + uz * s;
      if (resample) { const y = ground(cx, cz); S.rows[j] = y === y && Math.abs(y - y0) < 1.5 + s * 0.4 ? y : (j ? S.rows[j - 1] : y0); }
      for (let i = 0; i < COLS; i++) { const a = (i / (COLS - 1) * 2 - 1) * w; P[o++] = cx - uz * a; P[o++] = S.rows[j] + 0.035; P[o++] = cz + ux * a; }
    }
    S.floor.geometry.attributes.position.needsUpdate = true;
    S.floor.material.opacity = e; S.floor.visible = e > 0.02;
    // his outline on the wall
    const W = S.wall;
    if (wall && e > 0.02) {
      const g = (d + S.t) / d, lo = hl - hl * g, hi = hl + (h - hl) * g, H = S.hit;
      _n.set(H.nx, 0, H.nz); if (_n.lengthSq() < 1e-4) _n.set(-ux, 0, -uz); _n.normalize();
      const slant = Math.max(0.35, Math.abs(_n.x * ux + _n.z * uz));
      _x.crossVectors(_u, _n).normalize();
      _m.makeBasis(_x, _u, _n); W.quaternion.setFromRotationMatrix(_m);
      W.position.set(H.x + _n.x * 0.03, y0 + (lo + hi) / 2, H.z + _n.z * 0.03);
      W.scale.set(0.54 * h * g / slant, Math.max(0.2, hi - lo), 1);
      W.material.opacity = e * clamp01(1.5 / Math.sqrt(g)); W.visible = true;
    } else W.visible = false;
    if (S.seen && e > 0.05 && p !== CBZ.player && d > 2.5) manEyes(p, B, e);
  }

  let t = 0, live = false;
  function off() {
    if (!live) return;
    live = false;
    for (const S of slots) { S.who = null; S.k = 0; S.floor.visible = S.wall.visible = false; }
    if (eyes.pts) eyes.pts.visible = false;
  }
  // 54.9: both lights are aimed for this frame (54.7, 54.8)
  CBZ.onAlways(54.9, function (dt) {
    const g = CBZ.game, dark = g && g.mode === "city" ? CBZ.nightAmount || 0 : 0;
    const mine = CBZ.playerFlashlight && CBZ.playerFlashlight.beam, theirs = CBZ.nightTorches && CBZ.nightTorches.lamp ? CBZ.nightTorches.lamp() : null;
    const a = mine && mine.on && dark > 0.4 ? mine : null, b = theirs && theirs.on && dark > 0.4 ? theirs : null;
    if (!a && !b) { off(); return; }
    live = true;
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    t -= dt;
    if (t <= 0) {
      t = 0.18;
      for (const S of slots) S.seen = false;
      if (a) pick(a, 0, null);
      if (b) pick(b, 1, b.holder);
    }
    eyes.n = 0;
    for (const S of slots) {
      if (!S.who) continue;
      const B = S.beam ? b : a;
      if (!B || !stands(S.who) && S.who !== CBZ.player) S.seen = false;
      if (!B || (!S.seen && S.k <= 0)) { S.who = null; S.floor.visible = S.wall.visible = false; continue; }
      drive(S, B, dt);
    }
    // the animals: found by their eyes, from further off than their bodies
    const W = CBZ.cityWildlife;
    if (a && a.kind !== "phone" && W) for (let i = 0; i < W.length && eyes.n < EYES - 2; i++) {
      const q = W[i], gp = q && (q.pos || (q.group && q.group.position));
      if (!gp || !q.group || !q.group.visible) continue;
      const r = a.reach * 1.5, d = inCone(a, gp.x, gp.z, gp.y, r);
      if (d > 3) beastEyes(q, a, d, r);
    }
    if (eyes.n || eyes.pts) {
      const E = eyePoints(), G = E.geometry;
      G.attributes.position.needsUpdate = G.attributes.aCol.needsUpdate = true;
      G.setDrawRange(0, eyes.n);
      E.visible = eyes.n > 0;
      if (CBZ.sightPixelRange) E.material.uniforms.uProj.value = CBZ.sightPixelRange(1);
    }
  });

  CBZ.beamShadows = {
    state: function () {
      let floors = 0, walls = 0, big = 0;
      for (const S of slots) { if (S.floor.visible) floors++; if (S.wall.visible) { walls++; big = Math.max(big, S.wall.scale.y); } }
      return { slots: slots.length, cap: PER * 2, floors: floors, walls: walls, tallest: Math.round(big * 100) / 100, eyes: eyes.n };
    },
  };
})();
