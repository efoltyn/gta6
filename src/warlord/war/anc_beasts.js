/* ============================================================
   warlord/war/anc_beasts.js : THE HORSES AND THE ELEPHANTS, MANY OF THEM.

   The animals are the ones this repo already has (units/species/horse.js,
   units/species/african_elephant.js: one skinned body, real footfalls).
   One of them is a skinned mesh; sixty of them would be sixty. So each is
   walked, galloped, reared and frightened ONCE, every frame of it written
   into a texture, and the herd is one instanced draw that reads it.

     B.ready()                 -> Promise(true): the species files are in
     B.herd(kind, parent, cap) -> { begin, add(...), commit, dispose }
     B.seat(kind, clip, phase) -> where a rider sits in that frame (metres,
                                  +z is forward)
     B.clip(kind, id)          -> { T, stride, once }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.warlord) return;
  const W = CBZ.warlord, WAR = (W.war = W.war || {});
  const B = (WAR.ancBeasts = {});
  const PI = Math.PI;
  const DEV = CBZ.deviceClass || "desktop";
  let readyP = null;
  B.ready = function () {
    if (readyP) return readyP;
    const root = (CBZ.studio && CBZ.studio.root) || "../src/";
    const one = (rel) => new Promise(function (res) { const s = document.createElement("script"); s.src = root + rel; s.async = false; s.onload = () => res(true); s.onerror = () => { console.warn("[warlord/beasts] no " + rel); res(false); }; document.head.appendChild(s); });
    readyP = (W.mounts && W.mounts.ready ? W.mounts.ready() : Promise.resolve(false)).then(function () { return CBZ.elephantKit ? true : one("units/species/african_elephant.js"); }).then(function () { return !!CBZ.horseKit; });
    return readyP;
  };

  // ------------------------------------------------------------ the frames
  const HORSE = [
    { id: "stand", v: 0, n: 16, T: 2.6 }, { id: "walk", v: 1.6, n: 28 }, { id: "trot", v: 3.6, n: 24 }, { id: "canter", v: 6.4, n: 22 }, { id: "gallop", v: 10.5, n: 22 },
    { id: "rear", v: 0, n: 28, T: 1.7, once: 1, act: "rear" }, { id: "shy", v: 0, n: 16, T: 0.6, once: 1, act: "spook" }, { id: "kick", v: 0, n: 20, T: 0.9, once: 1, act: "buck" },
  ];
  const ELE = [
    { id: "stand", v: 0, n: 16, T: 3.2, mood: "calm" }, { id: "walk", v: 1.6, n: 32, mood: "calm" }, { id: "charge", v: 5.2, n: 26, mood: "charge" },
    { id: "trumpet", v: 0, n: 24, T: 2.0, mood: "display" }, { id: "flee", v: 5.6, n: 26, mood: "flee" },
    { id: "swat", v: 0, n: 22, T: 1.1, once: 1, mood: "charge", act: "swat" }, { id: "gore", v: 1.0, n: 22, T: 1.1, once: 1, mood: "charge", act: "gore" },
  ];
  const KIND = {};
  const TURN = new THREE.Matrix4().makeRotationY(-PI / 2);            // their noses are at +x, ours at +z

  function stepHorse(rig) {
    const HK = CBZ.horseKit, c = rig.ctl;
    return {
      reset() { c.x = c.z = c.y = 0; c.heading = 0; c.ground = null; c.act = null; c.alert = 1; c.aggr = 0; c.fear = 0; c.tired = 0; c.rest = 0; c.lookAt = null; c.ridden = true; },
      go(cl, dt, p) {
        c.x += cl.v * dt; c.alert = 1; c.fear = cl.id === "shy" ? 0.9 : 0.15; c.ridden = true;
        if (cl.act) c.act = { kind: cl.act, p: p, side: 1 }; else c.act = null;
        rig.st.toss = 0; rig.st.stomp = 0; rig.st.lookTY = 0; rig.st.lookTP = 0; rig.st.lookT = 9;
        HK.pose(rig, dt, c);
      },
    };
  }
  function stepElephant(m, E) {
    const EK = CBZ.elephantKit;
    return {
      reset() { m.pos.x = m.pos.z = 0; m.heading = 0; E.act = null; E.v = E.turn = 0; if (CBZ.quadGait) CBZ.quadGait.reset(E.G, 0, 0, 0, null, 0); },
      go(cl, dt, p) {
        m.pos.x += cl.v * dt; E.t += dt; E.v = cl.v; E.turn = 0; E.mood = cl.mood; E.idle = null; E.idleT = 9; E.engaged = cl.act ? 1 : 0;
        if (cl.act) { if (!E.act || E.act.kind !== cl.act) E.act = { kind: cl.act, t: 0, T: cl.T, side: 1, leg: 0, tgt: null, aimY: 0 }; E.act.t = p * cl.T; } else E.act = null;
        EK.pose(m, E, dt);
      },
    };
  }

  // corners gathered into cells: the same animal in fewer triangles
  function thinner(g, cell) {
    const P = g.attributes.position, S = g.attributes.skinIndex, Q = g.attributes.skinWeight, C = g.attributes.color, I = g.index;
    const at = new Map(), to = new Int32Array(P.count), pos = [], col = [], si = [], sw = [], num = [];
    for (let i = 0; i < P.count; i++) {
      let mb = S.getX(i), mw = Q.getX(i); if (Q.getY(i) > mw) { mb = S.getY(i); mw = Q.getY(i); }
      const y = P.getY(i), k = Math.round(P.getX(i) / cell) + "," + Math.round(y / cell) + "," + Math.round(P.getZ(i) / cell) + "," + mb;
      let r = at.get(k);
      if (r == null) { r = num.length; at.set(k, r); num.push(0); pos.push(0, 0, 0); col.push(0, 0, 0); si.push(S.getX(i), S.getY(i), S.getZ(i), S.getW(i)); sw.push(Q.getX(i), Q.getY(i), Q.getZ(i), Q.getW(i)); }
      num[r]++; pos[r * 3] += P.getX(i); pos[r * 3 + 1] += y; pos[r * 3 + 2] += P.getZ(i);
      if (C) { col[r * 3] += C.getX(i); col[r * 3 + 1] += C.getY(i); col[r * 3 + 2] += C.getZ(i); } else { col[r * 3] += 0.45; col[r * 3 + 1] += 0.42; col[r * 3 + 2] += 0.40; }
      to[i] = r;
    }
    for (let r = 0; r < num.length; r++) for (let e = 0; e < 3; e++) { pos[r * 3 + e] /= num[r]; col[r * 3 + e] /= num[r]; }
    const idx = [], n = I ? I.count : P.count;
    for (let t = 0; t < n; t += 3) { const a = to[I ? I.getX(t) : t], b = to[I ? I.getX(t + 1) : t + 1], c = to[I ? I.getX(t + 2) : t + 2]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
    return { pos, col, si, sw, idx };
  }
  /* THE CLOTH ON ITS BACK. No saddle and no stirrups in 218: a blanket and a
     girth. It is cut to the animal: how far its hide is from a line through
     the trunk, angle by angle, station by station, and a finger more. */
  function blanket(D, x0, x1, cy, span, bone, hex, trim) {
    const NX = 7, NA = 15, R = [];
    for (let i = 0; i <= NX; i++) R.push(new Float32Array(NA + 1));
    for (let i = 0; i < D.pos.length; i += 3) {
      const x = D.pos[i], y = D.pos[i + 1] - cy, z = D.pos[i + 2]; if (x < x0 - 0.06 || x > x1 + 0.06) continue;
      const a = Math.atan2(z, y); if (Math.abs(a) > span + 0.12) continue;
      const u = (x - x0) / (x1 - x0) * NX, v = (a + span) / (2 * span) * NA, r = Math.hypot(y, z);
      for (let p = Math.max(0, Math.floor(u - 0.6)); p <= Math.min(NX, Math.ceil(u + 0.6)); p++) for (let q = Math.max(0, Math.floor(v - 0.8)); q <= Math.min(NA, Math.ceil(v + 0.8)); q++) if (r > R[p][q]) R[p][q] = r;
    }
    for (let p = 0; p <= NX; p++) for (let q = 0; q <= NA; q++) if (!R[p][q]) R[p][q] = R[Math.min(NX, p + 1)][q] || R[p][Math.max(0, q - 1)] || 0.3;
    const base = D.pos.length / 3, look = CBZ.lookColor || ((q) => q), c = look(new THREE.Color(hex)), t = look(new THREE.Color(trim)), g = (x1 - x0) * 0.022 + 0.004;
    for (let p = 0; p <= NX; p++) for (let q = 0; q <= NA; q++) {
      const a = (q / NA * 2 - 1) * span, r = R[p][q] + g, e = p === 0 || p === NX || q === 0 || q === NA ? t : c;
      D.pos.push(x0 + (x1 - x0) * p / NX, cy + Math.cos(a) * r, Math.sin(a) * r); D.col.push(e.r, e.g, e.b); D.si.push(bone, 0, 0, 0); D.sw.push(1, 0, 0, 0);
    }
    for (let p = 0; p < NX; p++) for (let q = 0; q < NA; q++) { const a = base + p * (NA + 1) + q, b = a + 1, d = a + NA + 1, e = d + 1; D.idx.push(a, b, e, a, e, d); }
  }
  function toGeo(D) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(D.pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(D.col, 3));
    g.setAttribute("aBone", new THREE.Float32BufferAttribute(D.si, 4)); g.setAttribute("aWeight", new THREE.Float32BufferAttribute(D.sw, 4));
    g.setIndex(D.idx); g.computeVertexNormals(); return g;
  }

  const SKIN = [
    "uniform sampler2D uVat; attribute vec4 aBone; attribute vec4 aWeight; attribute vec3 iFrame;",
    "vec4 bT(float b, float r) { return texelFetch(uVat, ivec2(int(b), int(r)), 0); }",
    "mat4 bM(float b, float row) { float x = b * 3.0; vec4 a = bT(x, row), c = bT(x + 1.0, row), d = bT(x + 2.0, row); return mat4(a.x, c.x, d.x, 0.0, a.y, c.y, d.y, 0.0, a.z, c.z, d.z, 0.0, a.w, c.w, d.w, 1.0); }",
    "mat4 bS(float row) { mat4 m = bM(aBone.x, row) * aWeight.x; if (aWeight.y > 0.001) m += bM(aBone.y, row) * aWeight.y; if (aWeight.z > 0.001) m += bM(aBone.z, row) * aWeight.z; if (aWeight.w > 0.001) m += bM(aBone.w, row) * aWeight.w; return m; }",
  ].join("\n");
  function hideMat(tex) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    m._shared = true;
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uVat = { value: tex };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + SKIN)
        .replace("#include <beginnormal_vertex>", "mat4 sk = bS(iFrame.x); if (iFrame.z > 0.002) sk = sk * (1.0 - iFrame.z) + bS(iFrame.y) * iFrame.z;\nvec3 objectNormal = mat3(sk) * normal;")
        .replace("#include <begin_vertex>", "vec3 transformed = (sk * vec4(position, 1.0)).xyz;");
    };
    m.customProgramCacheKey = function () { return "warlord-beast-1"; };
    return m;
  }

  function bake(kind) {
    if (KIND[kind]) return KIND[kind];
    const horse = kind === "horse", cell = (DEV === "phone" ? 0.040 : DEV === "tablet" ? 0.030 : 0.020) * (horse ? 1 : 1.9);
    let grp, skin, bones, drive, chest, seatM, geos = [], D;
    const floor = CBZ.floorAt; CBZ.floorAt = null;
    try {
      if (horse) {
        const HK = CBZ.horseKit; if (!HK) return null;
        // three coats of the same frame (one skeleton fits them all)
        const got = new Set();
        for (let s = 1; s < 400 && geos.length < (DEV === "phone" ? 2 : 3); s++) {
          const q = ((s % 7919) * 7 + 3) % 12; if (q < 8) continue;
          const g = HK.build({ seed: s }), r = g && g.userData.horseRig; if (!r || r.sex !== "gelding" || got.has(r.coat)) continue;
          got.add(r.coat); geos.push(r.mesh.geometry); if (!grp) { grp = g; skin = r.mesh; D = r.D; bones = r.bones; drive = stepHorse(r); chest = r.table.BN.chest; }
        }
        if (!grp) return null;
        seatM = { x: D.seat.x - D.shX, y: D.seat.y - D.sh - 0.02 };
      } else {
        const EK = CBZ.elephantKit; if (!EK) return null;
        grp = EK.build({ THREE: THREE, seed: 0 }); if (!grp) return null;
        const m = { i: 0, team: "blue", group: grp, pos: { x: 0, y: 0, z: 0 }, heading: 0, hp: 100, maxHp: 1e9, tn: {} }, E = EK.ensure(m); if (!E) return null;
        m.maxHp = 100; const R = E.rig; D = R.D; skin = R.mesh; bones = R.bones; chest = R.BN.chest; geos.push(skin.geometry); drive = stepElephant(m, E);
        seatM = { x: 1.42 * D.K - D.shX, y: 3.02 * D.K - D.sh };
      }
      const list = (horse ? HORSE : ELE).map((c) => Object.assign({}, c)), NB = bones.length;
      let rows = 0; for (const c of list) { c.row = rows; rows += c.n; }
      const data = new Float32Array(NB * 3 * rows * 4), M = new THREE.Matrix4(), S = new THREE.Vector3(), seat = [];
      const inv = skin.skeleton.boneInverses;
      const rec = function (row) {
        grp.updateMatrixWorld(true);
        for (let b = 0; b < NB; b++) {
          M.multiplyMatrices(bones[b].matrixWorld, inv[b]).premultiply(TURN); const e = M.elements, o = (row * NB * 3 + b * 3) * 4;
          for (let k = 0; k < 3; k++) { data[o + k * 4] = e[k]; data[o + k * 4 + 1] = e[4 + k]; data[o + k * 4 + 2] = e[8 + k]; data[o + k * 4 + 3] = e[12 + k]; }
        }
        S.set(seatM.x, seatM.y, 0).applyMatrix4(bones[chest].matrixWorld).applyMatrix4(TURN); seat.push(S.x, S.y, S.z);
      };
      for (const c of list) {
        drive.reset();
        for (let i = 0; i < 150; i++) drive.go(c.act ? Object.assign({}, c, { act: null }) : c, 1 / 60, 0);
        if (c.v > 0 && !c.act) {                      // one whole stride, by the first hoof's own swing
          const G = horse ? skin.parent.userData.horseRig.G : grp.userData.elRig.unit._el.G;
          let a = G.phase, sum = 0, t = 0; while (sum < 1 && t < 4) { drive.go(c, 1 / 240, 0); t += 1 / 240; let d = G.phase - a; if (d < -0.5) d += 1; sum += Math.max(0, d); a = G.phase; }
          c.T = t; c.stride = t * c.v;
        }
        const sub = 6;
        for (let k = 0; k < c.n; k++) { rec(c.row + k); const dt = c.T / (c.once ? c.n - 1 : c.n) / sub; for (let q = 0; q < sub; q++) drive.go(c, dt, Math.min(1, (k + (q + 1) / sub) / (c.n - 1))); }
      }
      const tex = new THREE.DataTexture(data, NB * 3, rows, THREE.RGBAFormat, THREE.FloatType);
      tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
      const O = { kind, clips: {}, list, seat: new Float32Array(seat), geos: [], mat: hideMat(tex), h: horse ? 1.6 : D.K * 3.2 };
      for (const c of list) O.clips[c.id] = c;
      for (const g of geos) {
        const d = thinner(g, cell);
        if (horse) blanket(d, -0.16 * D.H, 0.40 * D.H, 1.14 * D.H, 1.35, chest, geos.indexOf(g) === 1 ? 0xb89a5c : 0x7c2a22, 0xd8c79a);
        else blanket(d, -0.75 * D.K, 0.95 * D.K, 1.95 * D.K, 1.05, chest, 0x7a1f2b, 0xd9b04a);
        O.geos.push(toGeo(d));
      }
      return (KIND[kind] = O);
    } finally { CBZ.floorAt = floor; }
  }
  B.bake = bake;
  B.clip = function (kind, id) { const o = KIND[kind]; return o ? o.clips[id] : null; };
  const _seat = { x: 0, y: 0, z: 0 };
  B.seat = function (kind, id, phase) {
    const o = KIND[kind], c = o && o.clips[id]; if (!c) { _seat.x = _seat.z = 0; _seat.y = 1.5; return _seat; }
    const f = c.once ? Math.min(1, phase) * (c.n - 1) : (phase - Math.floor(phase)) * c.n, a = Math.floor(f) % c.n, b = c.once ? Math.min(c.n - 1, a + 1) : (a + 1) % c.n, k = f - Math.floor(f), A = (c.row + a) * 3, Q = (c.row + b) * 3, S = o.seat;
    _seat.x = S[A] + (S[Q] - S[A]) * k; _seat.y = S[A + 1] + (S[Q + 1] - S[A + 1]) * k; _seat.z = S[A + 2] + (S[Q + 2] - S[A + 2]) * k; return _seat;
  };

  // the dark under them, away from the sun, as the men have it
  let shadeM = null, shadeG = null;
  function shade() {
    if (shadeM) return;
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 3, 32, 32, 31); g.addColorStop(0, "rgba(0,0,0,.62)"); g.addColorStop(0.55, "rgba(0,0,0,.36)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    shadeM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); shadeM._shared = true;
    shadeG = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  }
  B.herd = function (kind, parent, cap) {
    const O = bake(kind); if (!O) return null;
    shade();
    const parts = O.geos.map(function (g0) {
      const g = g0.clone(), f = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); f.setUsage(THREE.DynamicDrawUsage); g.setAttribute("iFrame", f);
      const m = new THREE.InstancedMesh(g, O.mat, cap); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.count = 0; m.name = "beasts-" + kind; m.userData.dynamic = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      parent.add(m); return { m, f };
    });
    const dark = new THREE.InstancedMesh(shadeG, shadeM, cap); dark.frustumCulled = false; dark.count = 0; dark.renderOrder = -5; dark.userData.dynamic = true; dark.name = "beasts-dark"; parent.add(dark);
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ"), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
    let nd = 0;
    const row = function (id, ph) { const c = O.clips[id] || O.list[0], k = c.once ? Math.round(Math.min(1, Math.max(0, ph)) * (c.n - 1)) : Math.floor((ph - Math.floor(ph)) * c.n) % c.n; return c.row + k; };
    return {
      begin() { for (const p of parts) p.m.count = 0; nd = 0; },
      // a clip and where he is in it; the one he leaves, and how much of it is left (w)
      add(x, y, z, yaw, pitch, roll, coat, id, ph, id0, ph0, w, tint, lies) {
        const P = parts[coat % parts.length], i = P.m.count; if (i >= cap) return;
        P.m.count++; _e.set(pitch || 0, yaw, roll || 0); _q.setFromEuler(_e); _p.set(x, y, z); _s.setScalar(1); _m.compose(_p, _q, _s); P.m.setMatrixAt(i, _m);
        const c = O.clips[id] || O.list[0]; let a = row(id, ph), b, k;
        if (w > 0.01 && id0) { b = row(id0, ph0); k = w; } else if (c.once) { b = a; k = 0; } else { const f = (ph - Math.floor(ph)) * c.n; b = c.row + (Math.floor(f) + 1) % c.n; k = f - Math.floor(f); }
        P.f.setXYZ(i, a, b, k); const t = tint || 1; P.m.instanceColor.setXYZ(i, t, t, t);
        if (nd < cap) { const L = O.h * (lies ? 1.35 : 1.55), Wd = O.h * (lies ? 1.0 : 0.72); _e.set(0, yaw, 0); _q.setFromEuler(_e); _p.set(x, (lies || 0) ? y - lies + 0.05 : y + 0.05, z); _s.set(Wd, 1, L); _m.compose(_p, _q, _s); dark.setMatrixAt(nd++, _m); }
      },
      commit() {
        for (const p of parts) { p.m.visible = p.m.count > 0; p.m.instanceMatrix.needsUpdate = true; p.f.needsUpdate = true; p.m.instanceColor.needsUpdate = true; }
        dark.count = nd; dark.visible = nd > 0; dark.instanceMatrix.needsUpdate = true;
      },
      dispose() { for (const p of parts) { if (p.m.parent) p.m.parent.remove(p.m); p.m.geometry.dispose(); p.m.dispose(); } if (dark.parent) dark.parent.remove(dark); dark.dispose(); },
    };
  };
})();
