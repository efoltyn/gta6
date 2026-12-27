/* ============================================================
   warlord/war/anc_battle.js : THE FIELD OF 218 BC, AND YOU ON IT.

   anc_sim.js decides who strikes, falls, runs and kneels; this file is what
   you see, hear and do about it. You are one man in the line with a sword, a
   shield and a voice. An order leaves your mouth, the captains who hear it
   say it on, the horn carries it to the wings; nobody moves before he has
   been told.

     WAR.ancBattle.start({ mine:{fac,figs,colour,name}, theirs:{...},
        biome, river, seed, defender:"mine"|"theirs", high, siege, onStage(), onEnd(report) })
        siege: the defender stands on a town wall (anc_siege.js, anc_walls.js)
        -> Promise(true) once it stands. onStage: the scene is about to be taken
     WAR.ancBattle.MAX          most figures a side this device draws
     WAR.ancBattle.live()       is there one
     .freeze(on) .advance(sec) .state()     for tools
   report: { outcome:"won"|"lost"|"retreat", yourDead:[], theirDead:[] } as
   warlord/battle.js gives it: the lengths are the loss.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.warlord || !CBZ.warlord.fieldSound) return;
  const W = CBZ.warlord, WAR = (W.war = W.war || {}), A = (WAR.ancBattle = {});
  const DEV = CBZ.deviceClass || "desktop", PHONE = DEV === "phone";
  A.MAX = { desktop: 120, tablet: 84, phone: 52 }[DEV] || 120;
  const PI = Math.PI, TAU = PI * 2, STEP = 1 / 30;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };
  const turn = (a, b, m) => a + cl(wrap(b - a), -m, m), frac = (v) => v - Math.floor(v), ease = (k) => k * k * (3 - 2 * k);
  const any = (a) => a[(Math.random() * a.length) | 0];

  let K = null, Bs = null, micro = null;
  let live = false, F = null, B = null, O = null, layer = null, herd = null, herdE = null, pools = null, Y = null, hud = null, was = null, acc = 0, frozen = false, T = 0, done = null;
  const COL = [0x9a2a20, 0x3a4a8a];

  // ============================================================ dress
  const FOLK = {
    rome:   { skin: [0xc99a72, 0xb98760, 0xd0a47e], hair: [0x2a1c12, 0x3b2716, 0x1d140e], tunic: [0xa5392e, 0xc8b48a, 0xb0503a, 0x9c3a30] },
    punic:  { skin: [0xa8754c, 0x8f6240, 0xb98760], hair: [0x17110d, 0x241811], tunic: [0xd8ccb0, 0x7a3b6b, 0xc9b48c, 0xb59a6a] },
    gaul:   { skin: [0xe0b592, 0xd8a985, 0xcf9f7c], hair: [0xb5803c, 0x8a5a2a, 0x9c5a2c, 0x5a3a1e], tunic: [0x6f7f3a, 0x4f6a85, 0x8a4a32, 0xa38a52, 0x5d6b4a], legs: [0x6b5a3c, 0x4a5a48, 0x7a5340, 0x5a4a60] },
    greek:  { skin: [0xc59468, 0xb58459, 0xcfa078], hair: [0x2a1c12, 0x4a3018, 0x1d140e], tunic: [0xd9cfb6, 0x4e6f95, 0xa04a3a, 0xc9b98f] },
    berber: { skin: [0x8a5c3a, 0x9c6c46, 0x7a4f32], hair: [0x14100c, 0x1d140e], tunic: [0xe0d6bf, 0xcdbb94, 0xd9c8a0] },
  };
  const TONGUE = { rome: "rome", carthage: "punic", numidia: "berber", cisalpine: "gaul", celtiberi: "gaul", illyria: "gaul", rogue: "gaul" };
  const folkOf = (fac) => FOLK[TONGUE[fac] || "greek"];
  const h01 = (i, s) => { let h = Math.imul(i + 1, 374761393) + Math.imul(s, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function lookOf(m) {
    if (m._look != null) return m._look;
    const f = folkOf(m.k === "nomad" ? (B.sides[m.s].fac === "carthage" ? "numidia" : B.sides[m.s].fac) : m.k === "warband" && B.sides[m.s].fac !== "numidia" ? "cisalpine" : B.sides[m.s].fac), p = (a, s) => a[(h01(m.i, s) * a.length) | 0], skin = p(f.skin, 3);
    return (m._look = CBZ.crowdGPU.look({ build: "m", skin, hair: p(f.hair, 5), shirt: p(f.tunic, 7), sleeve: skin, pants: f.legs ? p(f.legs, 9) : skin, shoes: 0x5a3a22 }));
  }
  const WPN = { none: 0, sword: 1, spear: 2, javelin: 3, pike: 4 }, WNAME = ["none", "sword", "spear", "javelin", "pike"];
  // what he wears this moment. bare: a pose the kit was not cut for (he falls, he crawls): empty hands
  function gearOf(m, bare, noArm) {
    const w = bare || noArm ? 0 : WPN[m.w] || 0, s = bare || !m.shield ? 0 : m.shield === "oval" ? 1 : 2, k = 1 + w + s * 8;
    if (m._gk === k) return m._g;
    m._gk = k; const n = WNAME[w];
    return (m._g = K.wear({ paint: COL[m.s], helmet: m.helm, crest: m.cap, plume: m.helm && !m.cap && (m.k === "legion" || m.k === "triarii" || m.i % 4 === 0), cloak: m.cap, mail: m.mail, oval: s === 1, round: s === 2, sword: n === "sword", spear: n === "spear", javelin: n === "javelin", pike: n === "pike" }));
  }

  // ============================================================ which pose, and where in it
  const S0 = { id: "aEase", ph: 0, rt: 0, bare: false, noArm: false };
  const GAIT = {};                                     // metres one stride of a baked-in walk covers
  function strideOf(id) { if (K.stride[id]) return K.stride[id]; if (GAIT[id] == null) { const c = CBZ.crowdGPU.clip(id); GAIT[id] = c && c.radPerM ? TAU / c.radPerM : 1.4; } return GAIT[id]; }
  function go(id, m, sp) { const st = strideOf(id); S0.id = id; S0.ph = frac(m.way / st); S0.rt = sp > 0 ? sp / st : 0; }
  function loop(id, m, k) { const t = K.T[id] || 2; S0.id = id; S0.ph = frac(B.t / t * (k || 1) + m.i * 0.377); S0.rt = (k || 1) / t; }
  function still(id, ph) { S0.id = id; S0.ph = ph; S0.rt = 0; }
  const LAD = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  const BUILT = { aHeave: 1, fallBack: 1, fallFace: 1, thrownBack: 1, thrownFace: 1, riseBack: 1, riseFace: 1 };
  function poseOf(m) {
    S0.bare = S0.noArm = false; const a = m.act, sp = m.sp;
    if (m.st === "dead" || m.st === "down" || m.st === "stun") {
      S0.bare = true;
      if (m.drag || m.laid) { still("down", 0); return S0; }
      if (m.st === "down" && (m.crawl || m._crawled)) { m._crawled = true; go("crawl", m, m.crawl ? 0.3 : 0); return S0; }
      if (a) { still(a.id, Math.min(1, a.t / a.T)); S0.rt = a.t < a.T ? 1 / a.T : 0; } else still("thrown" + (m.face || "Back"), 1);
      return S0;
    }
    if (m.st === "yield") { loop("aYield", m); S0.noArm = true; return S0; }
    if (m.st === "led") { if (sp > 0.1) go("aLed", m, sp); else still("aLed", 0); S0.noArm = true; return S0; }
    if (m.st === "held") { loop("aSpent", m); S0.noArm = true; return S0; }
    if (a && (B.phase !== "after" || BUILT[a.id])) { still(a.id, Math.min(1, a.t / a.T)); S0.rt = 1 / a.T; S0.bare = !!BUILT[a.id]; S0.noArm = !!(a.x && a.x.stone); return S0; }
    if (m.lad && m.hi >= 0) { still("aClimb", frac(m.way / 0.6)); S0.rt = sp / 0.6; S0.noArm = true; return S0; }
    if (m.st === "haul" && m.haul) {
      S0.noArm = true; if (m.haul === B.siege.ram) { if (m.glue) { const id = B.siege.logRight(m) ? "aRamR" : "aRamL"; still(id, frac(m.way / strideOf(id))); return S0; } }
      else if (m.pose === "hold") { loop("aShove", m, 0.5); S0.bare = true; return S0; } else if (sp > 0.15) { go("aHaul", m, sp); return S0; } else { still("aHaul", 0); return S0; }
    }
    if (m.pose === "shove") { loop("aShove", m); S0.bare = true; return S0; }
    if (m.roof) { if (sp > 0.22) go("aRoofGo", m, sp); else loop("aRoof", m); return S0; }
    if (m.st === "seek") {
      switch (m.pose) {
        case "cheer": loop("aCheer", m, 0.9 + h01(m.i, 4) * 0.25); return S0;
        case "beat": if (m.shield) { loop("aBeat", m); return S0; } loop("aCheer", m); return S0;
        case "sit": loop("aSpent", m); S0.noArm = true; return S0;
        case "lean": if (m.w === "spear" || m.w === "javelin" || m.w === "pike") loop("aLean", m); else loop("aEaseS", m); return S0;
        case "drag": go("dragWalk", m, 0); S0.bare = true; return S0;
      }
      if (sp > 0.15) go(m.w === "spear" || m.w === "javelin" || m.w === "pike" ? "aMarch" : "aMarchS", m, sp); else loop(m.w === "spear" || m.w === "javelin" ? "aEase" : "aEaseS", m); return S0;
    }
    if (m.bear === "horn" && m.blow > 0) { loop("aHorn", m); S0.noArm = true; return S0; }
    if (m.st === "rout") { if (m.shield || m.w && m.w !== "none") go("aRun", m, sp); else { go("run", m, sp); S0.bare = true; } return S0; }
    if (m.warn > 0 && m.shield) { still("aBlock", 0.33); return S0; }
    const u = m.u, f = m.foe, w = m.w, long = w === "spear" || w === "javelin", D = f ? Math.hypot(f.x - m.x, f.z - m.z) : 99;
    const ready = D < 7 || u && (u.contact > 1 && m.row < 2 || u.run) || m.st === "chase" || m.st === "lone" || m.st === "siege" && m.top;
    if (w === "pike") {
      const down = u && m.row < 3 && (u.contact || u.near < 26);
      if (sp > 0.22) go(down ? "aPikeGo" : "aPikeMarch", m, sp); else if (down) loop("aPike", m); else loop("aEase", m); return S0;
    }
    if (sp > 2.5) { go(long ? "aRunOver" : "aRun", m, sp); return S0; }
    if (u && u.brace && m.row === 0 && sp < 0.2 && !u.contact && m.shield) { loop("aBrace", m); return S0; }
    // shoulder in the shield: the front man against the man before him, the next one against his back
    if (u && u.contact > 2 && m.shield && Math.abs(u.push) > 0.05 && (m.row === 0 && D < 1.5 || m.row === 1 && m.i % 3) && !(m.pass > 0)) { const st = strideOf("aPush"); m._pw = (m._pw || h01(m.i, 2)) + T_dt * (0.35 + Math.abs(u.push)) / st; still("aPush", frac(m._pw)); return S0; }
    if (ready) { const g = long ? "aOver" : "aGuard"; if (sp > 0.22) go(g + "Go", m, sp); else loop(g, m); return S0; }
    if (sp > 0.22) { go(long ? "aMarch" : "aMarchS", m, sp); return S0; }
    // before it starts: a warband cannot keep quiet, others only when their captain has them ready
    if (u && !u.contact && u.near < 62 && m.shield && !m.bear && u.k === "warband") { if (m.i % 4) loop("aBeat", m, 0.8 + h01(m.i, 6) * 0.3); else loop("aCheer", m); return S0; }
    if (u && u.near < 34 && m.row === 0) { loop(long ? "aOver" : "aGuard", m); return S0; }
    loop(long ? "aEase" : "aEaseS", m); return S0;
  }
  let T_dt = 0;

  // ============================================================ things: carried, thrown, dropped
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(0, 0, 0, "YXZ"), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();
  function pool(name, cap) {
    const m = new THREE.InstancedMesh(K.geo(name), K.vmat(), cap); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; m.name = "anc-" + name; m.userData.dynamic = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); CBZ.scene.add(m);
    return { m, cap, n: 0, put(p, q, hex, sy) { if (this.n >= cap) return; _s.set(1, sy || 1, 1); _m.compose(p, q, _s); m.setMatrixAt(this.n, _m); if (hex != null) { _c.setHex(hex); m.instanceColor.setXYZ(this.n, _c.r, _c.g, _c.b); } else m.instanceColor.setXYZ(this.n, 1, 1, 1); this.n++; },
      end() { m.count = this.n; m.visible = this.n > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; this.n = 0; }, off() { CBZ.scene.remove(m); m.dispose(); } };
  }
  // a javelin whose head is at p, its shaft lying back along -d
  function shaft(p, d, sink) { _q2.setFromUnitVectors(_UP, d); _w.copy(p).addScaledVector(d, sink - 1.12); pools.javelin.put(_w, _q2); }
  const board = (kind, p, q, hex) => { pools[kind].put(p, q); pools[kind + "Face"].put(p, q, hex); };
  // the ones standing in a board: it is at p, turned by q, and looks along its own +z
  function stuckIn(sj, p, q) {
    if (sj) for (const j of sj) { _v.set(Math.sin(j.a) * 0.45, 0.12 + 0.5 * (j.y + 0.42), -1).normalize().applyQuaternion(q); const hit = _p2.set(j.x, j.y * 0.7, 0.05).applyQuaternion(q).add(p); shaft(hit, _v, 0.24); }
  }
  const _p2 = new THREE.Vector3(), _p3 = new THREE.Vector3(), _qs = new THREE.Quaternion();
  function litter() {
    for (const l of B.litter) {
      if (l.gone) continue; const y0 = l.by != null ? l.by : F.h(l.x, l.z), k = Math.min(1, l.t / 0.38), fall = k * k;
      if (l.k === "oval" || l.k === "round") {
        const up = h01(l.i, 1) < 0.6 ? -1 : 1; _e.set(up * (PI / 2 - 0.10) * fall, l.yaw, (h01(l.i, 2) - 0.5) * 0.25 * fall); _qs.setFromEuler(_e); _p3.set(l.x, y0 + 0.9 * (1 - fall) + 0.07, l.z); board(l.k, _p3, _qs, COL[l.s]); stuckIn(l.sj, _p3, _qs);
      } else {
        const P = pools[l.k]; if (!P) continue; _e.set((PI / 2 - 0.03) * (0.4 + 0.6 * fall), l.yaw, 0); _q.setFromEuler(_e); _p.set(l.x, y0 + 0.9 * (1 - fall) + 0.035, l.z); P.put(_p, _q, null, l.broke ? 0.55 : 1);
      }
    }
    for (const p of B.shots) { if (p.st === "gone") continue; if (p.stone) { const a = p.st === "air" ? acc : 0; _e.set(p.x * 5, p.t * (p.st === "air" ? 7 : 0) + p.z, 0); _q.setFromEuler(_e); _p.set(p.x + p.vx * a, p.y + p.vy * a + (a ? 0 : 0.10), p.z + p.vz * a); pools.stone.put(_p, _q, null, p.light ? 0.5 : 1); continue; } if (p.st === "air") { _v.set(p.vx, p.vy, p.vz).normalize(); _p.set(p.x + p.vx * acc, p.y + p.vy * acc, p.z + p.vz * acc); shaft(_p, _v, 0); } else { _v.set(p.vx, p.vy * 0.8 - 2, p.vz).normalize(); _p.set(p.x, p.y, p.z); shaft(_p, _v, 0.16); } }
  }
  // what they brought to the wall: ladders on shoulders, against it, on the ground, and the trunk between its two files
  function gearOfWar() {
    const G = B.siege; for (const L of G.ladders) { G.lay(L, LAD); _v.set(LAD.dx, LAD.dy, LAD.dz).normalize(); if (Math.abs(_v.y) < 0.3) { _w.set(-_v.z, 0, _v.x).normalize(); _p2.crossVectors(_w, _v); if (L.st === "carry") { _m.makeBasis(_p2, _v, _w.negate()); } else _m.makeBasis(_w, _v, _p2.crossVectors(_w, _v)); } else { _w.set(1, 0, 0); _p2.crossVectors(_w, _v); _m.makeBasis(_w, _v, _p2); } _q2.setFromRotationMatrix(_m); _p.set(LAD.x, LAD.y, LAD.z); pools.ladder.put(_p, _q2, null, L.st === "broke" ? 0.72 : 1); }
    const r = G.ram; if (r) { const b = r.b + r.off + (r.st === "done" ? 0 : (r.dv || 0) / STEP * acc), z = F.wall.zOf(b); _e.set(0, F.wall.yawIn, 0); _q.setFromEuler(_e); _p.set(r.x, F.h(r.x, z) + (r.up = (r.up || 0) + ((r.n >= 3 ? 0.80 : 0.20) - (r.up || 0)) * Math.min(1, T_dt * 5)), z); pools.ram.put(_p, _q); }
  }
  // what hangs on a man who is drawn by the card: javelins in his board, the standard, the horn
  function onMan(m, x, y, z, yaw, id) {
    const s = Math.sin(yaw), c = Math.cos(yaw), at = (px, py, pz) => _p3.set(x + c * px + s * pz, y + py, z - s * px + c * pz);
    if (m.sj && m.shield && !S0.bare && !m.h) { const mar = id === "aMarch" || id === "aMarchS" || id === "aEase" || id === "aEaseS" || id === "aLean"; at(mar ? 0.30 : 0.05, mar ? 0.88 : 1.02 - 0.2 * m.fat, mar ? 0.18 : 0.42); _e.set(0, yaw + (mar ? 0.92 : 0), 0); _qs.setFromEuler(_e); stuckIn(m.sj, _p3, _qs); }
    if (m.act && m.act.id === "aHeave" && m.act.t < m.act.T * 0.55) { const k = m.act.t / m.act.T, u = ease(cl((k - 0.02) / 0.34, 0, 1)), f = ease(cl((k - 0.42) / 0.14, 0, 1)); at(0, 1.10 + 0.86 * u - 0.3 * f, 0.42 - 0.34 * u + 0.3 * f); _q.setFromAxisAngle(_UP, m.i); pools.stone.put(_p3, _q); }
    else if (m.act && m.act.x && m.act.x.stone && !m.act.done) { const k = m.act.t / m.act.T, u = ease(cl(k / 0.40, 0, 1)), f = ease(cl((k - 0.44) / 0.12, 0, 1)); at(-0.42 + 0.20 * f, 1.0 + 0.55 * u + 0.14 * f, 0.10 - 0.46 * u + 0.76 * f); _q.identity(); pools.stone.put(_p3, _q, null, 0.5); }
    if (m.bear === "standard") {
      // it stands beside him when he needs his hand, and goes with him when he walks
      const hold = id === "aEase" || id === "aMarch" || id === "aMarchS" || id === "aEaseS";
      if (hold || !m._std || Math.hypot(m._std.x - m.x, m._std.z - m.z) > 2.4) { const g = m.sp > 0.2 ? 0.10 : 0; at(-0.30, g, 0.20); m._std = { x: _p3.x, y: _p3.y, z: _p3.z, yaw }; }
      flagAt(m._std.x, m._std.y, m._std.z, m._std.yaw, m.sp > 0.2 ? 0.05 : 0.0, m.s);
    } else if (m.bear === "horn") { if (id === "aHorn") { at(-0.02, 1.56, 0.20); _e.set(0.1, yaw, 0); } else { at(-0.05, 1.10, -0.20); _e.set(0.1, yaw + PI / 2, 0.2); } _q.setFromEuler(_e); pools.horn.put(_p3, _q); }
  }
  function flagAt(x, y, z, yaw, tilt, side) { _e.set(tilt, yaw, 0.03 * Math.sin(B.t * 1.3 + x)); _q.setFromEuler(_e); _p.set(x, y, z); pools.standard.put(_p, _q); pools.banner.put(_p, _q, COL[side]); }

  // ============================================================ dust, and what a blow lets out
  const DN = PHONE ? 220 : 620; let dust = null;
  function buildDust() {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(DN * 3), col = new Float32Array(DN * 3), sa = new Float32Array(DN * 2);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aCol", new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute("aSA", new THREE.BufferAttribute(sa, 2).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: { value: 800 } },
      vertexShader: "attribute vec3 aCol; attribute vec2 aSA; varying vec4 vC; uniform float uH; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vC = vec4(aCol, aSA.y * smoothstep(0.6, 2.2, -mv.z)); gl_Position = projectionMatrix * mv; gl_PointSize = min(420.0, aSA.x * uH / max(0.4, -mv.z)); }",
      fragmentShader: "varying vec4 vC; void main(){ vec2 p = gl_PointCoord - 0.5; float d = dot(p,p) * 4.0; if (d > 1.0 || vC.a < 0.004) discard; float a = 1.0 - d; gl_FragColor = vec4(vC.rgb, vC.a * a * a); }" });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 6; pts.name = "anc-dust"; pts.userData.dynamic = true; CBZ.scene.add(pts);
    dust = { pts, g, mat, pos, col, sa, i: 0, v: new Float32Array(DN * 3), age: new Float32Array(DN).fill(9), life: new Float32Array(DN).fill(1), s0: new Float32Array(DN), a0: new Float32Array(DN), grav: new Float32Array(DN) };
    _c.setHex(F.dust); dust.r = _c.r; dust.gg = _c.g; dust.b = _c.b;
  }
  function puff(x, y, z, size, a, life, vx, vy, vz, blood) {
    const D = dust, i = D.i; D.i = (i + 1) % DN; D.pos[i * 3] = x; D.pos[i * 3 + 1] = y; D.pos[i * 3 + 2] = z; D.v[i * 3] = vx || 0; D.v[i * 3 + 1] = vy || 0; D.v[i * 3 + 2] = vz || 0; D.age[i] = 0; D.life[i] = life; D.s0[i] = size; D.a0[i] = a; D.grav[i] = blood ? 9 : 0;
    if (blood) { D.col[i * 3] = 0.30; D.col[i * 3 + 1] = 0.03; D.col[i * 3 + 2] = 0.03; } else { const k = 0.9 + 0.2 * Math.random(); D.col[i * 3] = D.r * k; D.col[i * 3 + 1] = D.gg * k; D.col[i * 3 + 2] = D.b * k; }
  }
  function stepDust(dt) {
    const D = dust, R = CBZ.renderer, cam = CBZ.camera; D.mat.uniforms.uH.value = (R && R.domElement ? R.domElement.height : 800) * 0.5 * (cam ? cam.projectionMatrix.elements[5] : 1.7);
    for (let i = 0; i < DN; i++) { const L = D.life[i]; if (D.age[i] >= L) { D.sa[i * 2 + 1] = 0; continue; } D.age[i] += dt; const k = Math.min(1, D.age[i] / L), o = i * 3; D.v[o + 1] -= D.grav[i] * dt; const dr = D.grav[i] ? 1 : Math.exp(-1.8 * dt); D.v[o] *= dr; D.v[o + 2] *= dr; D.pos[o] += D.v[o] * dt; D.pos[o + 1] += D.v[o + 1] * dt; D.pos[o + 2] += D.v[o + 2] * dt; D.sa[i * 2] = D.s0[i] * (D.grav[i] ? 1 : 0.5 + 1.6 * Math.sqrt(k)); D.sa[i * 2 + 1] = D.a0[i] * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88); }
    D.g.attributes.position.needsUpdate = D.g.attributes.aCol.needsUpdate = D.g.attributes.aSA.needsUpdate = true;
  }
  function feet(dt) {                                  // what feet and hooves raise, near enough to be seen
    const cx = CBZ.camera.position.x, cz = CBZ.camera.position.z, k = PHONE ? 0.35 : 1, up = 0.22;
    for (const m of B.men) if (m.sp > 1.0 && !m.h && B.alive(m) && Math.random() < dt * (m.sp > 2.6 ? 2.4 : 0.5) * k && Math.abs(m.x - cx) < 55 && Math.abs(m.z - cz) < 55) puff(m.x, m.y + 0.08, m.z, 0.35, 0.16, 1.5, m.vx * 0.25, up, m.vz * 0.25);
    for (const h of B.horses) if (h.v > 3 && h.st !== "gone" && Math.random() < dt * h.v * 0.9 * k && Math.abs(h.x - cx) < 75) puff(h.x - Math.sin(h.yaw) * 0.6, h.y + 0.15, h.z - Math.cos(h.yaw) * 0.6, 0.75, 0.26, 2.0, Math.sin(h.yaw) * h.v * 0.2, 0.5, Math.cos(h.yaw) * h.v * 0.2);
    for (const e of B.eles) if (e.v > 1 && e.st !== "gone" && Math.random() < dt * 9 * k) puff(e.x + (Math.random() - 0.5) * 2, e.y + 0.25, e.z + (Math.random() - 0.5) * 2, 1.3, 0.24, 2.4, 0, 0.5, 0);
  }
  // the ground keeps it
  let stains = null;
  function buildStains() {
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    for (let i = 0; i < 26; i++) { const a = h01(i, 1) * TAU, d = h01(i, 2) * 19, r = 3 + h01(i, 3) * 9; const g = x.createRadialGradient(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 0, 32 + Math.cos(a) * d, 32 + Math.sin(a) * d, r); g.addColorStop(0, "rgba(62,14,10,.55)"); g.addColorStop(1, "rgba(62,14,10,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    const cap = PHONE ? 50 : 130, mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), geo = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false; m.count = 0; m.renderOrder = -4; m.name = "anc-stains"; m.userData.dynamic = true; CBZ.scene.add(m); stains = { m, mat, geo, cap, list: [], n: 0 };
  }
  function stain(x, z, s) { const L = stains; L.list[L.n % L.cap] = { x, z, s, t: 0, ry: Math.random() * TAU }; L.n++; }
  function stepStains(dt) {
    const L = stains; L.m.count = L.list.length; let dirty = false;
    for (let i = 0; i < L.list.length; i++) { const q = L.list[i]; if (q.t > 6) continue; q.t += dt; dirty = true; const k = q.s * (0.35 + 0.65 * Math.min(1, q.t / 5)); _e.set(0, q.ry, 0); _q.setFromEuler(_e); _p.set(q.x, F.h(q.x, q.z) + 0.045, q.z); _s.set(k, 1, k); _m.compose(_p, _q, _s); L.m.setMatrixAt(i, _m); }
    if (dirty) L.m.instanceMatrix.needsUpdate = true;
  }

  // ============================================================ sound: warlord/fieldsound.js makes each one, this is the crowd under them
  const FS = W.fieldSound, Snd = { bed: null, osc: null, roar: 0 };
  const voice = FS.play, hiss = FS.hiss, tone = FS.tone, out = FS.out, loud = FS.loud, lag = FS.lag, far = (x, z) => (B.you ? Math.hypot(x - B.you.x, z - B.you.z) : 0);
  // the bed under it all: hundreds of throats and boards at once, no single one of them
  function bed(dt) {
    const c = FS.ready(); if (!c) return; if (Snd.on !== c) { Snd.on = c; Snd.bed = null; } let near = 0;
    for (const u of B.units) if (u.contact > 1) near += u.contact * loud(Math.hypot(u.x - B.you.x, u.z - B.you.z), 22);
    const cheer = B.phase === "after" && B.over < 7 ? 14 * (1 - B.over / 7) : 0, want = cl((near + cheer + Snd.roar) / 26, 0, 1); Snd.roar = Math.max(0, Snd.roar - dt * 6);
    if (!Snd.bed) { const o = CBZ.audioLoopBus && CBZ.audioLoopBus(); if (!o) return; const g = c.createGain(); g.gain.value = 0; g.connect(o); const src = c.createBufferSource(); src.buffer = FS.S.noise; src.loop = true; for (const [f, q, v] of [[210, 0.7, 0.55], [560, 1.6, 0.42], [1080, 2.4, 0.20], [2600, 3, 0.05]]) { const b = c.createBiquadFilter(), w = c.createGain(), l = c.createOscillator(), lg = c.createGain(); b.type = "bandpass"; b.frequency.value = f; b.Q.value = q; w.gain.value = v; l.frequency.value = 0.4 + f * 0.0011; lg.gain.value = v * 0.45; l.connect(lg); lg.connect(w.gain); src.connect(b); b.connect(w); w.connect(g); l.start(); (Snd.osc || (Snd.osc = [])).push(l); } src.start(); Snd.bed = { g, src, v: 0 }; }
    Snd.bed.v += (want - Snd.bed.v) * Math.min(1, 1.6 * dt); Snd.bed.g.gain.setTargetAtTime(Snd.bed.v * 0.5, c.currentTime, 0.12);
    // the tread of men in step, and hooves
    Snd.tr = (Snd.tr || 0) - dt; if (Snd.tr <= 0) { Snd.tr = 0.52; let k = 0, bx = 0, bz = 0; for (const u of B.units) if (u.K.foot && u.v > 0.4 && !u.rout && u.live) { const w = u.live * loud(Math.hypot(u.x - B.you.x, u.z - B.you.z), 12); if (w > k) { k = w; bx = u.x; bz = u.z; } } if (k > 1) { const d = far(bx, bz), t = lag(d), g = out(bx, bz, cl(k * 0.022, 0, 0.35), t, 0.16); hiss(g, t, 0.12, "lowpass", 260, 0.7, 120); hiss(g, t + 0.02, 0.07, "bandpass", 2300, 0.8); } }
    Snd.hv = (Snd.hv || 0) - dt; if (Snd.hv <= 0) { let q = null, bd = 60; for (const h of B.horses) if (h.v > 2.4 && h.st !== "gone") { const d = far(h.x, h.z) * (0.6 + Math.random() * 0.8); if (d < bd) { bd = d; q = h; } } Snd.hv = q ? 0.055 + Math.random() * 0.05 : 0.2; if (q) voice("hoof", q.x, q.z, 1); }
  }
  function silence() { if (Snd.bed) { try { Snd.bed.g.gain.value = 0; Snd.bed.src.stop(); for (const l of Snd.osc || []) l.stop(); Snd.bed.g.disconnect(); } catch (e) {} } Snd.bed = null; Snd.osc = null; Snd.roar = 0; }

  // ============================================================ what they say
  const WORDS = {
    advance: ["Forward!", "Up shields, forward!", "Walk on! Keep the line!"], hold: ["Stand fast!", "Stand! Shields up!", "Nobody moves!"], charge: ["At them!", "Now! At them!", "Run them down!"], flank: ["Round their side!", "Get round them!", "Swing out! Round!"], back: ["Give ground! Faces to them!", "Back! Slowly!", "Step back! Together!"], follow: ["On me!", "To me!", "With me!"],
    pass: { advance: ["Forward!", "You heard! Forward!"], hold: ["Stand!", "Stand fast!"], charge: ["At them, boys!", "Go! Go!"], flank: ["Round, round!", "Swing out!"], back: ["Back, step by step!", "Give ground!"], follow: ["To the general!", "Close on the general!"] },
    captain: ["{n} is down!", "They have killed {n}!", "{n}! No!"], first: ["They're too many!", "I can't, I can't!", "Let me through!"], rout: ["Run!", "It's lost! Run!", "Get away from them!"], rally: ["Turn round! Stand with me!", "Where are you going? Stand!"], reserve: ["Second line, up!", "Our turn! Up!"], flanked: ["Behind us!", "They're behind us!"], ready: ["Javelins! Ready!", "Javelins up!"], mercy: ["Mercy!", "I yield! I yield!", "Don't! Please!"], standard: ["The standard! Get the standard!", "Pick it up!"], raised: ["I have it! I have it!"], refuse: ["They won't go in!", "The horses won't face it!"], panic: ["It's turned! Get out of its way!", "Look out! It's gone mad!"], won: ["They're running!", "Look at them run!"], tired: ["Change! Change!", "Next man up!"], ladders: ["Ladders! Up with them!", "Get it up! Walk it up!"], theirLadder: ["Ladder! Push it off!", "Ladder here! To me!"], over: ["We're on the wall!", "He's up! Follow him!", "Up! Up! They're giving way!"], theirOver: ["They're on the wall!", "One's over! Throw him down!"], gate: ["The gate's down! In! In!", "It's open! Go!"], theirGate: ["They're through the gate!", "The gate! Everybody to the gate!"], ram: ["Together! Swing!", "Again! It's giving!", "Swing! And again!"], stones: ["Stones! Boards over your heads!", "Look up! Look up!"], topple: ["Off with it!", "Down it goes!"], theirTopple: ["It's going over! Jump!"],
    brace: ["Horses! Points out!", "Horses! Down behind the shields!"], quiet: ["Water. Has anybody got water?", "Is it over?", "I can't feel my arm.", "Sit down before you fall down."],
  };
  const saidAt = [0, 0], saidK = {};
  function say(m, k, gap, ear) {
    if (!m || !CBZ.speech || !CBZ.speech.say || B.t < (saidK[m.s + k] || 0) || B.t < saidAt[m.s]) return false;
    const L = Array.isArray(k) ? k : WORDS[k]; if (far(m.x, m.z) > (ear || 38)) return false;
    let ok = false; try { ok = CBZ.speech.say(m, any(L).replace("{n}", say.n || "He"), { secs: 1.8, headY: m.h ? 2.9 : 1.95, ear: ear || 40, force: true }); } catch (e) {}
    if (ok !== false) { saidAt[m.s] = B.t + 0.9; saidK[m.s + k] = B.t + (gap || 6); } return ok !== false;
  }
  const mate = (x, z, side, r) => { let b = null, bd = r || 9; for (const q of B.around(x, z, bd)) if (q.s === side && q !== B.you && B.fights(q)) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; b = q; } } return b; };

  // ============================================================ what happened in that thirtieth of a second
  const EV = {
    cast(e) { voice("air", e.x, e.z, 1); }, miss(e) { voice("air", e.x, e.z, 0.6); },
    shield(e) { voice("wood", e.x, e.z, e.b === "cut" ? 1 : 0.8); if (e.b === "cut" && Math.random() < 0.5) voice("iron", e.x, e.z, 0.5); if (near(e)) jolt(0.6); },
    thud(e) { voice("wood", e.x, e.z, 1.1); }, parry(e) { voice("iron", e.x, e.z, 1); }, snap(e) { voice("crack", e.x, e.z, 1); },
    stick(e) { voice("thud", e.x, e.z, 0.25); puff(e.x, F.h(e.x, e.z) + 0.05, e.z, 0.2, 0.25, 0.7, 0, 0.5, 0); },
    wound(e) { voice("flesh", e.x, e.z, 1); if (Math.random() < 0.5) voice("shout", e.x, e.z, 0.8, true); if (far(e.x, e.z) < 24) for (let i = 0; i < (PHONE ? 2 : 5); i++) puff(e.x, F.h(e.x, e.z) + e.a, e.z, 0.030 + Math.random() * 0.03, 0.9, 0.5, (Math.random() - 0.5) * 1.8, Math.random() * 1.5, (Math.random() - 0.5) * 1.8, true); },
    dead(e) { const m = B.men[e.a]; later(0.75, () => { voice("thud", m.x, m.z, 0.5); puff(m.x, m.y + 0.1, m.z, 0.6, 0.22, 1.2, 0, 0.3, 0); }); later(1.6, () => m.top || stain(m.x, m.z, 1.3 + Math.random() * 0.9)); if (Math.random() < 0.45) voice("shout", e.x, e.z, 1, true); },
    down(e) { const m = B.men[e.a]; later(0.75, () => voice("thud", m.x, m.z, 0.5)); later(1.8, () => m.top || stain(m.x, m.z, 0.9)); voice("shout", e.x, e.z, 1, true); },
    drop(e) { later(0.36, () => voice("wood", e.x, e.z, 0.35)); }, bowl(e) { voice("thud", e.x, e.z, cl(e.a / 8, 0.3, 1.1)); },
    neigh(e) { voice("neigh", e.x, e.z, 1); }, horsedown(e) { voice("neigh", e.x, e.z, 1.2); }, horsefell(e) { voice("thud", e.x, e.z, 1.4); puff(e.x, F.h(e.x, e.z) + 0.2, e.z, 1.5, 0.4, 1.8, 0, 0.6, 0); if (far(e.x, e.z) < 9) shake(0.25); },
    refuse(e) { voice("neigh", e.x, e.z, 0.9); const q = mate(e.x, e.z, 0, 12) || mate(e.x, e.z, 1, 12); if (q && q.K.foot) say(q, "refuse", 25); }, thrown(e) { voice("shout", e.x, e.z, 1, true); },
    trumpet(e) { voice("trumpet", e.x, e.z, 1); }, hide(e) { voice("flesh", e.x, e.z, 0.5); }, eledie(e) { voice("trumpet", e.x, e.z, 1.2); }, chisel(e) { voice("iron", e.x, e.z, 1.2); voice("wood", e.x, e.z, 1); }, elefell(e) { voice("thud", e.x, e.z, 3); for (let i = 0; i < 12; i++) puff(e.x + (Math.random() - 0.5) * 3, F.h(e.x, e.z) + 0.3, e.z + (Math.random() - 0.5) * 3, 2, 0.4, 2.6, (Math.random() - 0.5) * 2, 0.7, (Math.random() - 0.5) * 2); if (far(e.x, e.z) < 30) shake(0.5); },
    panic(e) { voice("trumpet", e.x, e.z, 1.2); say(mate(e.x, e.z, 0, 16), "panic", 10); }, crew(e) { const q = B.eles[e.a], s = seatOf(q, 1); extra.push({ x: s.x, y: s.y, z: s.z, yaw: q.yaw, t: 0, i: extra.length, s: q.s }); voice("shout", e.x, e.z, 1, true); },
    warcry(e) { Snd.roar += 16; for (let i = 0; i < 5; i++) voice("shout", e.x + i, e.z, 1.1, true); }, horn(e) { voice("horn", e.x, e.z, 1, e.a); },
    relay(e) { voice("shout", e.x, e.z, 1); const m = B.men[e.a]; if (m && m.s === 0) { const L = WORDS.pass[e.b]; if (L) say(m, L, 1.2, 46); } },
    ready(e) { const u = B.units[e.a]; if (u && u.cap && u.s === 0) say(u.cap, "ready", 6); }, reserve(e) { const u = B.units[e.a]; if (u && u.cap && u.s === 0) say(u.cap, "reserve", 8); }, relief(e) { if (Math.random() < 0.3) say(mate(e.x, e.z, 0, 2), "tired", 14, 14); },
    captain(e) { const m = B.men[e.a]; say.n = (m.name || "").split(" ")[0] || "The captain"; if (m.s === 0) say(mate(e.x, e.z, 0, 10), "captain", 2, 44); voice("shout", e.x, e.z, 1, true); },
    first(e) { const m = B.men[e.a]; if (m.s === 0) say(m, "first", 9); }, rout(e) { const u = B.units[e.a]; if (u.s === 0) say(mate(e.x, e.z, 0, 12) || u.men[0], "rout", 6, 46); Snd.roar += 8; }, rally(e) { const m = B.men[e.b]; if (m && m !== B.you && m.s === 0) say(m, "rally", 5, 46); },
    flanked(e) { const u = B.units[e.a]; if (u.s === 0) say(mate(e.x, e.z, 0, 8), "flanked", 12); }, yield(e) { say(B.men[e.a], "mercy", 2.5, 26); },
    standard(e) { const u = B.units[e.a]; if (u.s === 0) say(mate(e.x, e.z, 0, 8), "standard", 12); voice("crack", e.x, e.z, 0.5); }, raised(e) { const u = B.units[e.a]; if (u.s === 0) say(mate(e.x, e.z, 0, 4), "raised", 12); Snd.roar += 4; },
    broken(e) { if (e.a === 1) say(mate(B.you.x, B.you.z, 0, 20), "won", 20); Snd.roar += 12; paint(); }, won() { Snd.roar += 26; paint(); },
    ladder(e) { voice("wood", e.x, e.z, 0.7); if (B.siege.D) say(mate(e.x, e.z, 0, 9), "ladders", 9, 50); }, ladderdown(e) { voice("wood", e.x, e.z, 0.8); },
    ladderup(e) { voice("crack", e.x, e.z, 0.5); voice("wood", e.x, e.z, 1.2); if (!B.siege.D) say(mate(e.x, F.wall.zOf(0), 0, 9), "theirLadder", 7, 50); puff(e.x, F.wall.top + 0.6, e.z, 0.7, 0.3, 1.2, 0, 0.2, -F.wall.dir * 0.6); },
    topple(e) { voice("shout", e.x, e.z, 1.2, true); say(mate(e.x, F.wall.zOf(B.siege.D ? -4 : 0), 0, 10), B.siege.D ? "theirTopple" : "topple", 6, 50); }, ladderfell(e) { voice("wood", e.x, e.z, 1.3); voice("thud", e.x, e.z, 1.3); for (let i = 0; i < 6; i++) puff(e.x + (Math.random() - 0.5), F.h(e.x, e.z) + 0.1, e.z - F.wall.dir * i * 0.8, 1.1, 0.34, 1.7, (Math.random() - 0.5) * 1.4, 0.5, 0); if (far(e.x, e.z) < 7) shake(0.25); },
    over(e) { const m = B.men[e.a]; voice("shout", e.x, e.z, 1.1, true); if (e.b < 4) { Snd.roar += 7; if (m.s === 0) say(m, "over", 10, 60); else say(mate(e.x, e.z, 0, 14), "theirOver", 10, 60); } },
    ram(e) { voice("wood", e.x, e.z, 1.7); voice("thud", e.x, e.z, 2.4); if (e.a < 45) voice("crack", e.x, e.z, 0.9); const w = F.wall; for (let i = 0; i < 5; i++) puff(e.x + (Math.random() - 0.5) * 3, w.y + 0.3 + Math.random() * 3, w.zOf(-w.half - 0.1), 0.6, 0.34, 1.4, 0, 0.1, -w.dir * 0.8); const d = far(e.x, e.z); if (d < 26) shake(0.22 * (1 - d / 26)); if (B.siege.D && Math.random() < 0.5) say(mate(e.x, w.zOf(-6), 0, 8), "ram", 5, 44); },
    gate(e) { voice("crack", e.x, e.z, 1.8); voice("wood", e.x, e.z, 1.8); later(0.6, () => { voice("thud", e.x, e.z, 2.2); if (B.siege && B.siege.gate.how === "ram") for (let i = 0; i < 10; i++) puff(e.x + (Math.random() - 0.5) * 3, F.wall.y + 0.2, F.wall.zOf(1 + Math.random() * 3), 1.6, 0.42, 2.4, (Math.random() - 0.5) * 2, 0.6, 0); }); Snd.roar += 14; say(mate(e.x, F.wall.zOf(B.siege.D ? -7 : 5), 0, 30), B.siege.D ? "gate" : "theirGate", 10, 80); },
    stone(e) { voice(e.a === "shield" ? "wood" : "thud", e.x, e.z, 1); if (Math.random() < 0.3 && B.siege.D) say(mate(e.x, e.z, 0, 8), "stones", 14, 40); }, bodyfall(e) { voice("thud", e.x, e.z, cl(e.a / 5, 0.4, 1.6)); puff(e.x, F.h(e.x, e.z) + 0.1, e.z, 0.8, 0.3, 1.4, 0, 0.3, 0); },
    youhit(e) { if (CBZ.eyes && CBZ.eyes.flinch) CBZ.eyes.flinch(cl(e.a / 60, 0.2, 1)); shake(0.18); jolt(1); }, youdown() { if (Y) Y.guard = false; paint(); }, caught(e) { voice("snort", e.x, e.z, 1); },
  };
  const near = (e) => Y && B.you && Math.abs(e.x - B.you.x) < 0.05 && Math.abs(e.z - B.you.z) < 0.05;
  const jolt = (k) => { if (Y) { Y.jolt = Math.max(Y.jolt, k); Y.pitch += 0.012 * k; } }, shake = (k) => { if (CBZ.shake) CBZ.shake(k * 0.5); };
  let wait = [], extra = [];
  function later(t, fn) { wait.push({ t: B.t + t, fn }); }
  function events() { for (const e of B.ev) if (EV[e.k]) EV[e.k](e); B.ev.length = 0; for (let i = wait.length - 1; i >= 0; i--) if (B.t >= wait[i].t) { const q = wait[i]; wait.splice(i, 1); q.fn(); } }

  // ============================================================ you
  function buildYou(at) {
    const f = folkOf(O.mine.fac), skin = f.skin[0], tun = 0xe4dcc6, ch = CBZ.makeCharacter({ build: "m", skin, hair: f.hair[0], torso: tun, collar: tun, arms: skin, legs: f.legs ? f.legs[0] : skin, shoes: 0x5a3a22 });
    const oval = O.mine.fac === "rome" || TONGUE[O.mine.fac] === "gaul"; K.hang(ch, { shield: COL[0], tunic: tun });
    const m = B.addYou({ x: at.x, z: at.z, shield: oval ? "oval" : "round" }); m.y = F.h(m.x, m.z); m.yaw = 0; m.name = "you"; m._look = CBZ.crowdGPU.look({ build: "m", skin, hair: f.hair[0], shirt: tun, sleeve: skin, pants: f.legs ? f.legs[0] : skin, shoes: 0x5a3a22 }); m.cap = true;
    ch.group.name = "anc-you"; ch.group.userData.dynamic = true; CBZ.scene.add(ch.group);
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, "rgba(0,0,0,.5)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const sm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), sg = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), dark = [new THREE.Mesh(sg, sm), new THREE.Mesh(sg, sm)]; for (const q of dark) { q.renderOrder = -5; CBZ.scene.add(q); }
    Y = { m, ch, yaw: 0, pitch: -0.12, vx: 0, vz: 0, act: null, t: 0, hit: false, combo: 0, guard: false, jolt: 0, view: 1, wantView: 0, buf: 0, flag: { x: m.x, z: m.z, yaw: 0 }, take: null, dark, sm, sg, throwT: 0, show: -1, prompt: null, who: "all", last: "hold", cam: new THREE.Vector3(m.x, 8, m.z - 14), intro: 2.6, gone: false, id: "aEaseS" };
    m.guard = 0; return Y;
  }
  const NOWEAR = {};
  function dressYou(jav) {                              // what is in his hands
    const m = Y.m, k = (m.shield ? 1 : 0) + (jav ? 2 : 0); if (Y.show === k) return; Y.show = k;
    K.show(Y.ch, Object.assign(NOWEAR, { oval: m.shield === "oval", round: m.shield === "round", sword: !jav, javelin: !!jav, spear: false, pike: false, helmet: true, crest: true, plume: false, mail: true, cloak: true, dress: true }));
  }
  function strike(id) {
    const m = Y.m, L = K.T[id] * (1 + 0.35 * m.fat); Y.act = { id, T: L }; Y.t = 0; Y.hit = false; m.act = { id, t: 0, T: L, at: K.at(id), done: 1 }; K.blow(Y.ch, id); m.fat = Math.min(1, m.fat + (id === "aCast" ? 0.05 : 0.032));
  }
  // where the look goes: a man in the way of it, or the ground
  const RAY = { x: 0, y: 0, z: 0, m: null };
  function aim(maxD) {
    const cam = CBZ.camera, cp = Math.cos(Y.pitch), dx = Math.sin(Y.yaw) * cp, dy = Math.sin(Y.pitch) + 0.02, dz = Math.cos(Y.yaw) * cp, x0 = cam.position.x, y0 = cam.position.y, z0 = cam.position.z; RAY.m = null; const P = F.wall;
    for (let s = 3; s < maxD; s += 0.5) { const x = x0 + dx * s, y = y0 + dy * s, z = z0 + dz * s; if (s > 5) for (const q of B.around(x, z, 0.6)) if (q.s !== 0 && B.alive(q) && q.st !== "down" && y - q.y < (q.h ? 2.6 : 1.9) && y > q.y) { RAY.x = q.x; RAY.y = cl(y - q.y, 0.5, 2.3) + q.y - F.h(q.x, q.z); RAY.z = q.z; RAY.m = q; return RAY; } const g = F.h(x, z); if (P && s > 4.5 && P.solid(x, y, z)) { RAY.x = x; RAY.y = y - g; RAY.z = z; return RAY; } if (y < g) { RAY.x = x; RAY.y = 0; RAY.z = z; return RAY; } }
    RAY.x = Y.m.x + Math.sin(Y.yaw) * 34; RAY.z = Y.m.z + Math.cos(Y.yaw) * 34; RAY.y = 0.5; return RAY;
  }
  function release() {                                 // it leaves the hand
    const m = Y.m, r = aim(46); if (m.jav <= 0) return; m.jav--; let tx = r.x, tz = r.z; const d = Math.hypot(tx - m.x, tz - m.z) || 1, v = 20.5, lead = r.m ? d / (v * 0.92) : 0; if (r.m) { tx += r.m.vx * lead; tz += r.m.vz * lead; }
    const k = Math.min(1, 38 / Math.hypot(tx - m.x, tz - m.z)); B.loose(m, m.x + (tx - m.x) * k, m.z + (tz - m.z) * k, r.y, v, 0, 1.85 + (m.lad || m.top ? 0.1 : 0)); CBZ.sfx && CBZ.sfx("whoosh", { volume: 0.6 });
  }
  const SHOVE = { push: "aShove", bar: "aShove", stone: "aHeave" };
  function reachable() {
    const m = Y.m; let best = null, bd = 1.7; if (m.lad || m.air) return null; if (B.siege) { best = B.siege.offer(m); if (best) return best; }
    if (m.jav < 3) for (const p of B.shots) if (p.st === "ground" && !p.stone && Math.abs(p.y - m.y) < 1.3) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < bd) { bd = d; best = { k: "jav", o: p, w: "TAKE JAVELIN", x: p.x, z: p.z }; } }
    if (!m.shield) { const l = B.pick(m.x, m.z, 1.8, (k) => k === "oval" || k === "round", m.top); if (l) best = { k: "shield", o: l, w: "TAKE SHIELD", x: l.x, z: l.z }; }
    if (!best && !O.coarse && B.phase === "after" && B.over > 5) best = LEAVE;
    return best;
  }
  const LEAVE = { k: "leave", w: "LEAVE THE FIELD" };
  let endNow = false;
  function stepYou(dt) {
    const m = Y.m, I = micro.input, TT = micro.touch, st = TT && TT.active ? TT.stick : null, up = B.fights(m);
    const sens = I.sensitivity * (Y.view > 0.5 ? 0.8 : 1); if (Y.intro <= 0 || I.mx || I.mz) { Y.yaw = wrap(Y.yaw - I.mx * sens); Y.pitch = cl(Y.pitch - I.mz * sens, -1.1, 0.55); }
    if (I.pressed("KeyC") || I.pressed("KeyV")) toggleView();
    if (!up) { if (!Y.gone) { Y.gone = true; Y.ch.group.visible = false; for (const q of Y.dark) q.visible = false; m._gk = -1; } Y.prompt = B.phase === "after" && !O.coarse ? LEAVE : null; Y.guard = false; if (Y.prompt && I.pressed("KeyE")) endNow = true; return; }
    let f = I.axis("KeyS", "KeyW") + I.axis("ArrowDown", "ArrowUp"), r = I.axis("KeyA", "KeyD") + I.axis("ArrowLeft", "ArrowRight"); if (st && st.mag > 0.08) { f = -st.y; r = st.x; } if (f || r) Y.intro = Math.min(Y.intro, 0);
    const mag = Math.min(1, Math.hypot(f, r)), foe = nearestFoe(m, 9), sprint = (I.isDown("ShiftLeft") || I.isDown("ShiftRight") || st && st.rim) && f > 0.3 && !Y.guard && !Y.act;
    const fresh = (I.clicked[0] && (I.locked || !O.coarse && I.buttons[0])) || Y.press; Y.press = false; Y.guard = (I.buttons[2] || I.isDown("KeyF") || Y.hold) && !!m.shield && !(Y.act && Y.act.id !== "aOrder"); m.guard = Y.guard ? 1 : 0; if (Y.guard) m.fat = Math.min(1, m.fat + dt * 0.055);
    if (fresh) Y.buf = 0.28; else Y.buf -= dt;
    // ---- what his arm does
    if (Y.act) {
      const a = Y.act, was2 = Y.t; Y.t += dt; if (m.act) m.act.t = Y.t; const at = a.T * K.at(a.id);
      if (a.id === "take") { if (!Y.hit && Y.t > 0.34) { Y.hit = true; const q = Y.take; if (q) { if (q.k === "jav" && q.o.st === "ground") { q.o.st = "gone"; m.jav++; } else if (q.k === "shield" && !q.o.gone) { q.o.gone = 1; m.shield = q.o.k; m.sj = null; } voice("wood", m.x, m.z, 0.4); } } }
      else if (a.id === "siege") { if (!Y.hit && Y.t >= a.T * 0.54) { Y.hit = true; B.siege.use(m, Y.take); voice(Y.take.k === "stone" ? "air" : "wood", m.x, m.z, 0.8); } }
      else if (a.id !== "aOrder") { if (was2 < at * 0.62 && Y.t >= at * 0.62 && a.id !== "aCast" && CBZ.sfx) CBZ.sfx("whoosh", { volume: 0.5, pitch: a.id === "aCut" ? 0.9 : 1.15 }); if (!Y.hit && Y.t >= at) { Y.hit = true; if (a.id === "aCast") release(); else { const q = B.youBlow(a.id, Y.yaw, cl(1.18 + (Y.pitch + 0.16) * 1.5, 0.35, 1.68), a.id === "aThrust" ? 1.55 : 1.45); if (q) { Y.stop = 0.055; shake(0.10); } } } }
      if (Y.t >= a.T || a.id !== "aOrder" && Y.buf > 0 && Y.t > a.T * 0.80 && Y.hit) { Y.act = null; m.act = null; Y.take = null; if (Y.throwing) Y.throwing = false; }
    }
    if (m.air || m.lad && m.hi < 0.7) Y.buf = 0;          // both hands are on the rungs
    else if (!Y.act || Y.act.id === "aOrder") {
      if (Y.buf > 0) { Y.buf = 0; Y.combo = (Y.combo + 1) % 3; const cut = Y.guardWas ? false : sprint || Y.combo === 0 || Y.pitch > 0.12; strike(cut ? "aCut" : "aThrust"); }
      else if ((I.pressed("KeyQ") || Y.pressJ) && m.jav > 0) { strike("aCast"); Y.throwing = true; }
      else if (Y.prompt && !Y.act && (I.pressed("KeyE") || Y.pressE)) { if (Y.prompt.k === "leave") { endNow = true; return; } if (Y.prompt.k === "climb") { B.siege.use(m, Y.prompt); Y.prompt = null; Y.yaw = turn(Y.yaw, F.wall.yawIn, 0.9); return; } if (SHOVE[Y.prompt.k]) { Y.take = Y.prompt; Y.act = { id: "siege", pose: SHOVE[Y.prompt.k], T: Y.prompt.k === "stone" ? 1.15 : 0.95 }; Y.t = 0; Y.hit = false; Y.prompt = null; return; } Y.take = Y.prompt; Y.act = { id: "take", T: 0.75 }; Y.t = 0; Y.hit = false; }
    }
    Y.pressJ = Y.pressE = false; Y.guardWas = Y.guard;
    if (m.lad || m.air) {                               // on a ladder, or on his way down from it
      Y.vx = Y.vz = 0; Y.prompt = null; Y.fighting = false; if (!m.lad) { m.guard = 0; return; }
      const S = B.siege, held = m.hi > 0.76 && S.head(m.lad), v = Y.act ? 0 : f > 0.2 ? (held ? 0 : 1) : f < -0.2 ? -1 : 0; if (m.hi < 0.7) { m.guard = -1; Y.guard = false; } Y.fighting = !!held; const r2 = S.hang(m, dt, v);
      if (r2 === "over") { m.guard = 0; voice("shout", m.x, m.z, 1.2); Snd.roar += 10; for (const u of B.units) if (u.s === 0) u.mor = Math.min(1, u.mor + 0.05); say(mate(m.x, F.wall.zOf(-4), 0, 14), "over", 6, 60); } return;
    }
    // ---- his legs
    const F0 = Math.sin(Y.yaw), F1 = Math.cos(Y.yaw), dx = F0 * f - F1 * r, dz = F1 * f + F0 * r, L = Math.hypot(dx, dz) || 1, rough = F.rough(m.x, m.z), climb = Math.max(0, F.h(m.x + dx / L, m.z + dz / L) - m.y);
    let v = (sprint ? 5.3 * (1 - 0.35 * m.fat) : f < -0.2 && !r ? 1.9 : 2.9) * mag * (1 - 0.4 * rough) * (1 - 0.7 * Math.min(1, climb)) * (Y.guard ? 0.62 : 1); if (Y.act) v *= Y.act.id === "take" || Y.act.id === "siege" ? 0 : Y.act.id === "aOrder" ? 0.85 : 0.5; if (sprint) m.fat = Math.min(1, m.fat + dt * 0.085);
    let ax = dx / L * v, az = dz / L * v; if (Y.act && !Y.hit && foe && (Y.act.id === "aThrust" || Y.act.id === "aCut")) { const d = Math.hypot(foe.x - m.x, foe.z - m.z), a = Math.abs(wrap(Math.atan2(foe.x - m.x, foe.z - m.z) - Y.yaw)); if (d > 1.15 && d < 2.6 && a < 0.6) { ax += F0 * 2.2; az += F1 * 2.2; } }          // a step into it
    const wx = m.x, wz = m.z, k = Math.min(1, (v > 0.1 ? 8 : 12) * dt); Y.vx += (ax - Y.vx) * k; Y.vz += (az - Y.vz) * k; m.x += Y.vx * dt; m.z += Y.vz * dt;
    // shoulders: his own men give way, the others do not
    for (const q of B.around(m.x, m.z, 1.1)) { if (q === m || !B.alive(q) || q.st === "down" || q.lad || Math.abs(q.y - m.y) > 1.3) continue; const ex = m.x - q.x, ez = m.z - q.z, e = Math.hypot(ex, ez), R = q.h ? 1.05 : 0.62; if (e > 1e-3 && e < R) { const w = R - e, own = q.s === m.s; m.x += ex / e * w * (own ? 0.35 : 0.95); m.z += ez / e * w * (own ? 0.35 : 0.95); if (own && !q.h) { q.x -= ex / e * w * 0.6; q.z -= ez / e * w * 0.6; } } }
    for (const e of B.eles) if (e.st !== "gone") { const ex = m.x - e.x, ez = m.z - e.z, d = Math.hypot(ex, ez); if (d < 1.7 && d > 1e-3) { m.x += ex / d * (1.7 - d); m.z += ez / d * (1.7 - d); } }
    const lim = Math.hypot(m.x, m.z); if (lim > F.R + 30) { m.x *= (F.R + 30) / lim; m.z *= (F.R + 30) / lim; }
    if (F.wall) F.wall.keep(m, wx, wz); m.y = B.siege ? B.siege.floor(m) : F.h(m.x, m.z); m.vx = Y.vx; m.vz = Y.vz; m.sp = Math.hypot(Y.vx, Y.vz);
    const fighting = Y.act && Y.act.id !== "take" && Y.act.id !== "siege" || Y.guard || foe && Math.hypot(foe.x - m.x, foe.z - m.z) < 7 && !sprint; const want = fighting ? Y.yaw : m.sp > 0.4 ? Math.atan2(Y.vx, Y.vz) : m.yaw; m.yaw = turn(m.yaw, want, (fighting ? 11 : 7.5) * dt); Y.fighting = !!fighting;
    Y.flag.x = m.x; Y.flag.z = m.z; if (m.sp > 0.5) Y.flag.yaw = turn(Y.flag.yaw, Y.yaw, 0.7 * dt);
    Y.prompt = Y.act ? null : reachable();
  }
  function nearestFoe(m, r) { let b = null, bd = r; for (const q of B.around(m.x, m.z, r)) if (q.s !== m.s && B.fights(q) && (!B.siege || B.siege.meets(m, q))) { const d = Math.hypot(q.x - m.x, q.z - m.z); if (d < bd) { bd = d; b = q; } } return b; }
  function poseYou(dt) {
    if (Y.gone) return; const m = Y.m, ch = Y.ch, g = ch.group; let id, t, snap = 13;
    Y.jolt = Math.max(0, Y.jolt - dt * 3.4);
    if (Y.stop > 0) { Y.stop -= dt; dt = 0.0001; }      // the blade is in something
    g.position.set(m.x, m.y, m.z); g.rotation.y = m.yaw; const down = Y.act && Y.act.id === "take", a = Y.act && !down ? Y.act : null;
    if (a) { id = a.pose || a.id; t = Math.min(1, Y.t / a.T); snap = 34; }
    else if (m.lad && !Y.guard) { id = "aClimb"; t = frac(m.way / 0.6); }
    else if (Y.guard) { id = "aBlock"; t = 0.33 - 0.12 * Y.jolt; snap = 18; }
    else if (Y.fighting) { id = m.sp > 0.3 ? "aGuardGo" : "aGuard"; t = m.sp > 0.3 ? frac((ch.phase || 0) / TAU) : frac(B.t / 2.6); }
    else if (m.sp > 3.3) { id = "aRun"; t = frac((ch.phase || 0) / TAU); }
    else if (m.sp > 0.25) { id = "aMarchS"; t = frac((ch.phase || 0) / TAU); }
    else { id = B.phase === "after" && B.over < 6 && B.winner === 0 ? "aCheer" : "aEaseS"; t = frac(B.t / K.T[id]); }
    K.dress(ch, id); ch.soldier = down ? { carry: "low", stance: "crouch" } : null; if (Y.guard || Y.fighting && !a) { ch.fightStance = true; ch.fightLow = 0.45 + 0.25 * Y.jolt; }
    CBZ.animChar(ch, m.sp, dt); K.pose(ch, id, t, Math.exp(-snap * dt)); dressYou(Y.throwing && !Y.hit);
    if (a && a.pose === "aHeave" && !Y.hit) { const k2 = ease(cl(t / 0.36, 0, 1)); _p3.set(m.x + Math.sin(m.yaw) * (0.42 - 0.34 * k2), m.y + 1.12 + 0.86 * k2, m.z + Math.cos(m.yaw) * (0.42 - 0.34 * k2)); _q.identity(); pools.stone.put(_p3, _q); }
    if (m.sj && m.shield) { const L = ch._anc.lh; L.updateWorldMatrix(true, false); L.matrixWorld.decompose(_p3, _qs, _s); stuckIn(m.sj, _p3, _qs); }
    const s = F.sun; Y.dark[0].position.set(m.x, m.y + 0.04, m.z); Y.dark[0].scale.set(0.95, 1, 0.95); for (const q of Y.dark) q.visible = !m.lad && !m.air; Y.dark[1].position.set(m.x - s.x * 0.95, (m.top ? m.y : F.h(m.x - s.x * 0.95, m.z - s.z * 0.95)) + 0.05, m.z - s.z * 0.95); Y.dark[1].scale.set(0.8, 1, 2.6); Y.dark[1].rotation.y = Math.atan2(s.x, s.z);
  }

  // ============================================================ the eye
  function toggleView() { Y.wantView = Y.wantView ? 0 : 1; Y.intro = 0; }
  function camera(dt) {
    const m = Y.m, cam = CBZ.camera; if (Y.intro > 0) { Y.intro -= dt; if (Y.intro <= 0) Y.wantView = Y.keep || 0; }
    const want = Y.gone ? 1 : Y.intro > 0.9 ? 1 : Y.wantView; Y.view += (want - Y.view) * Math.min(1, 3.2 * dt); const k = ease(cl(Y.view, 0, 1)), pitch = Y.pitch * (1 - k) + (Math.min(Y.pitch, 0.1) - 0.38) * k, cp = Math.cos(pitch), lx = Math.sin(Y.yaw) * cp, ly = Math.sin(pitch), lz = Math.cos(Y.yaw) * cp;
    const D = (O.coarse ? 3.5 : 3.1) * (1 - k) + 25 * k, side = 0.52 * (1 - k), px = m.x - Math.cos(Y.yaw) * side, pz = m.z + Math.sin(Y.yaw) * side, py = m.y + 1.62 + 1.5 * k;
    _p.set(px - lx * D, py - ly * D + 0.12, pz - lz * D); let g = F.h(_p.x, _p.z) + 0.45; const P = F.wall;
    if (P) {                                            // never through the stones: he keeps to the side of them you are on
      const b = P.b(_p.z), mb = P.b(m.z), e = P.half + 0.35; if (Math.abs(b) < e || b < 0 !== mb < 0 && !m.top && _p.y < P.top + 1.2) { if (m.top || m.lad) { if (_p.y < P.top + 0.6 && Math.abs(b) < e) _p.y = P.top + 0.6; } else if (_p.y < P.top + 1.9 && !(P.open && Math.abs(m.x - P.gx) < P.gw)) _p.z = P.zOf(mb < 0 ? -e : e); }
    }
    if (_p.y < g) _p.y = g;
    if (Y.snapped) Y.cam.lerp(_p, 1 - Math.exp(-(k > 0.4 ? 6 : 22) * dt)); else { Y.cam.copy(_p); Y.snapped = true; }
    cam.position.copy(Y.cam); cam.rotation.order = "YXZ"; cam.rotation.set(pitch, Y.yaw + PI, 0); const fov = 60 + (m.sp > 4 && k < 0.5 ? 4 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, 6 * dt); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  // ============================================================ everybody, on the card
  function seatOf(e, i) { const s = Bs.seat("elephant", e._c || "stand", e._ph || 0), z = s.z + (i ? -0.55 : 0.85), c = Math.cos(e.yaw), q = Math.sin(e.yaw); return { x: e.x + q * z + c * s.x, y: e.y + s.y - (K.hip || 0.9) - (i ? 0 : 0.10), z: e.z + c * z - q * s.x }; }
  const gaitOf = (h) => (h.st === "rear" ? "rear" : h.st === "shy" ? "shy" : h.st === "fall" || h.st === "dead" ? "kick" : h.v < 0.3 ? "stand" : h.v < 2.5 ? "walk" : h.v < 4.9 ? "trot" : h.v < 8.6 ? "canter" : "gallop");
  function beast(o, kind, want, dt, v, one) {           // its clip, where it is in it, and what it leaves
    const C = Bs.clip(kind, want) || {}; if (o._c !== want) { o._c0 = o._c; o._p0 = o._ph || 0; o._w = o._c ? 1 : 0; o._c = want; if (C.once || one != null) o._ph = 0; }
    if (o._w > 0) o._w = Math.max(0, o._w - dt / 0.22);
    if (one != null) o._ph = one; else if (C.stride) o._ph = frac((o._ph || 0) + dt * v / C.stride); else o._ph = frac((o._ph || h01(o.i, 8)) + dt / (C.T || 2));
  }
  function draw(dt) {
    T_dt = dt; for (const u of B.units) { u._n = (u._n || 0) - dt; if (u._n <= 0) { u._n = 0.4; let d = 1e9; for (const q of B.units) if (q.s !== u.s && q.men.length && !q.rout) d = Math.min(d, Math.hypot((q.cx || q.x) - (u.cx || u.x), (q.cz || q.z) - (u.cz || u.z))); for (const e of B.eles) if (e.s !== u.s && e.st !== "dead" && e.st !== "gone") d = Math.min(d, Math.hypot(e.x - u.x, e.z - u.z)); u.near = d; } }
    layer.begin(); if (herd) herd.begin(); if (herdE) herdE.begin();
    for (const h of B.horses) {
      if (h.st === "gone") continue; const c = gaitOf(h), lies = h.st === "fall" || h.st === "dead";
      beast(h, "horse", c, dt, h.v, c === "rear" ? Math.min(1, h.t / 1.6) : c === "shy" ? Math.min(1, h.t / 0.5) : c === "kick" ? (h.st === "dead" ? 0.02 : h.t < 0.5 ? 0.02 : frac(h.t * (1.1 - 0.12 * h.t))) : null);
      const k = Math.min(1, Math.abs(h.roll) / 1.5), side = Math.sign(h.roll) || 1, up = lies || h.up > 0 ? 0.30 * k : 0, sx = lies || h.up > 0 ? 0.62 * k * side : 0, x = h.x + Math.sin(h.yaw) * h.v * acc, z = h.z + Math.cos(h.yaw) * h.v * acc;
      h._x = x + Math.cos(h.yaw) * sx; h._z = z - Math.sin(h.yaw) * sx; h._y = h.y + up; if (herd) herd.add(h._x, h._y, h._z, h.yaw, h.pitch, h.roll, h.coat, h._c, h._ph, h._c0, h._p0, h._w, h.tint, up);
    }
    for (const m of B.men) {
      if (m.st === "gone" || m === B.you && !Y.gone) continue; let x = m.x, y = m.y, z = m.z, yaw = m.yaw, vx = 0, vz = 0;
      if (m.h) {
        const h = m.h, a = m.act; if (a) { still(a.id, Math.min(1, a.t / a.T)); S0.rt = 1 / a.T; S0.bare = S0.noArm = false; } else { loop(h.v > 1.2 ? "aRide" : "aRideSit", m, h.v > 1.2 ? cl(h.v / 8, 0.5, 1.2) : 1); S0.bare = S0.noArm = false; }
        const s = Bs.seat("horse", h._c || "stand", h._ph || 0), cr = Math.cos(h.roll), sr = Math.sin(h.roll), x1 = s.x * cr - s.y * sr, y1 = s.x * sr + s.y * cr, cp = Math.cos(h.pitch), sp = Math.sin(h.pitch), y2 = y1 * cp - s.z * sp, z2 = y1 * sp + s.z * cp, c = Math.cos(h.yaw), q = Math.sin(h.yaw);
        x = h._x + x1 * c + z2 * q; z = h._z - x1 * q + z2 * c; y = h._y + y2 - (K.hip || 0.9);
      } else {
        // a man thrown from the saddle comes down from the height of it
        if (m.y0 > 0) { m.y0 -= dt * 3.4; if (m.y0 > 0) y += m.y0; }
        poseOf(m); if (m.sp > 0.05 && m.st !== "dead") { vx = m.vx; vz = m.vz; x += vx * acc; z += vz * acc; if (m.lad && m.hi >= 0 && !m.ov) y += (m.down ? -m.sp : m.sp) * acc * 0.95; }
      }
      layer.add(x, y, z, yaw, lookOf(m), S0.id, S0.ph, S0.rt, m.tall, 0, 0, gearOf(m, S0.bare, S0.noArm), 0, m.i, 0);
      if (m.sj || m.bear || m.act && (m.act.id === "aHeave" || m.act.x && m.act.x.stone)) onMan(m, x, y, z, yaw, S0.id);
    }
    for (const u of B.units) if (u.std) flagAt(u.std.x, (u.std.y != null ? u.std.y : F.h(u.std.x, u.std.z)) + 0.04, u.std.z, u.std.yaw + 0.8, 1.5 * Math.pow(Math.min(1, u.std.t / 0.75), 2), u.s);
    for (const e of B.eles) {
      if (e.st === "gone" || !herdE) continue; const a = e.act, c = e.st === "fall" || e.st === "dead" ? "stand" : a ? a.id : e.st === "panic" ? "flee" : e.v > 3.2 ? "charge" : e.v > 0.35 ? "walk" : "stand"; beast(e, "elephant", c, dt, e.v, a && a.id !== "trumpet" ? Math.min(1, a.t / a.T) : null);
      const k = Math.abs(e.roll) / 1.42, up = 0.95 * k * k, sx = 1.25 * k * (e.side || 1), x = e.x + Math.sin(e.yaw) * e.v * acc + Math.cos(e.yaw) * sx, z = e.z + Math.cos(e.yaw) * e.v * acc - Math.sin(e.yaw) * sx; herdE.add(x, e.y + up, z, e.yaw, 0, e.roll, 0, e._c, e._ph, e._c0, e._p0, e._w, e.tint, up);
      if (e.st !== "fall" && e.st !== "dead") for (let i = 0; i < e.crew; i++) { const s = seatOf(e, i), m = e["_m" + i] || (e["_m" + i] = { i: 900 + e.i * 2 + i, s: e.s, k: i ? "skirm" : "nomad", helm: false, cap: false, mail: false, shield: null, w: i ? "javelin" : null }); if (i) { if (e.cast < 0.5 && e.jav > 0) e._ct = 0.5 - e.cast; else if (e._ct != null) e._ct = e._ct < 0.9 ? e._ct + dt : null; } const th = i && e._ct != null && e._ct < 0.9; if (th) { still("aRideCast", e._ct / 0.9); S0.rt = 1 / 0.9; } else loop("aRideSit", m); layer.add(s.x, s.y, s.z, e.yaw, lookOf(m), S0.id, S0.ph, S0.rt, 1, 0, 0, gearOf(m, false, false), 0, B.men.length + e.i * 2 + i, 0); }
    }
    for (const q of extra) { q.t += dt; const g = F.h(q.x, q.z); if (q.y > g) { q.y = Math.max(g, q.y - 5.5 * Math.min(0.9, q.t) * dt * 2); q.x += Math.cos(q.yaw) * 1.6 * dt; q.z -= Math.sin(q.yaw) * 1.6 * dt; } const m = q.m || (q.m = { i: 950 + q.i, s: q.s, k: "skirm", helm: false, cap: false, mail: false, shield: null, w: null }); still("thrownBack", Math.min(1, q.t / 1.35)); layer.add(q.x, q.y, q.z, q.yaw, lookOf(m), S0.id, S0.ph, 0, 1, 0, 0, gearOf(m, true), 0, B.men.length + 24 + q.i, 0); }
    layer.commit(CBZ.camera); if (herd) herd.commit(); if (herdE) herdE.commit();
    litter(); if (B.siege) { gearOfWar(); F.step(dt, B.siege.gate); } poseYou(dt); for (const k in pools) pools[k].end();
  }

  // ============================================================ the rail
  const RAIL = [["advance", "ADVANCE"], ["hold", "HOLD"], ["charge", "CHARGE"], ["flank", "FLANK"], ["back", "FALL BACK"], ["follow", "ON ME"]], WHO = [["all", "ALL"], ["foot", "FOOT"], ["horse", "HORSE"]];
  function order(k) {
    const m = Y.m; if (!B.fights(m) || B.phase !== "fight") return;
    Y.last = k; if (!Y.act) { Y.act = { id: "aOrder", T: K.T.aOrder }; Y.t = 0; m.act = { id: "aOrder", t: 0, T: K.T.aOrder }; }
    say.n = ""; saidAt[0] = 0; say(m, WORDS[k].concat(), 0, 99); voice("shout", m.x, m.z, 1.2); if (k === "follow") { Y.flag.x = m.x; Y.flag.z = m.z; Y.flag.yaw = Y.yaw; }
    B.order(0, k, Y.who, { x: m.x, z: m.z, m }, k === "follow" ? Y.flag : null); if (k !== "back") B.halt(m); paint(); wake();
  }
  const CSS = "#anc{position:fixed;inset:0;z-index:45;pointer-events:none;font:600 13px/1.3 ui-sans-serif,system-ui,sans-serif;color:#f4ecd8}" +
    "#anc .rail{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 10px);transform:translateX(-50%);display:flex;gap:7px;flex-wrap:wrap;justify-content:center;align-items:center;width:max-content;max-width:96vw;pointer-events:auto;opacity:.45;transition:opacity .4s}" +
    "#anc.act .rail,#anc .rail:hover{opacity:1;transition:opacity .12s}#anc button{appearance:none;border:1px solid rgba(255,255,255,.2);background:rgba(18,13,8,.68);color:inherit;border-radius:6px;padding:11px 13px;font:800 12px/1 inherit;letter-spacing:.1em;cursor:pointer;touch-action:manipulation}" +
    "#anc button.on{background:rgba(176,127,56,.42);border-color:#c9974a}#anc .who{display:flex;gap:0;margin-right:6px}#anc .who button{border-radius:0;padding:11px 9px;font-size:11px}#anc .who button:first-child{border-radius:6px 0 0 6px}#anc .who button:last-child{border-radius:0 6px 6px 0}" +
    "#anc .end{position:absolute;right:calc(env(safe-area-inset-right,0px) + 14px);top:calc(env(safe-area-inset-top,0px) + 14px);pointer-events:auto}#anc .end button{border-color:#8a5a3a}" +
    "#anc .pick{position:absolute;left:50%;top:calc(50% + 46px);transform:translateX(-50%);display:none;align-items:center;gap:9px;padding:7px 13px;border-radius:6px;background:rgba(18,13,8,.68);border:1px solid rgba(255,255,255,.16);font-size:12px;font-weight:800;letter-spacing:.12em;white-space:nowrap}#anc .pick.on{display:flex}#anc .pick b{min-width:20px;height:20px;line-height:20px;text-align:center;border-radius:4px;background:rgba(176,127,56,.4);border:1px solid #c9974a;font-size:11px}" +
    "#anc .dot{position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px;border-radius:50%;background:rgba(255,248,230,.75);box-shadow:0 0 2px #000}" +
    "body.coarse #anc .rail{bottom:calc(env(safe-area-inset-bottom,0px) + 6px);gap:5px;max-width:99vw}body.coarse #anc button{padding:11px 8px;font-size:11px;letter-spacing:.05em}";
  function buildHud() {
    const st = document.createElement("style"); st.id = "ancCss"; st.textContent = CSS; document.head.appendChild(st);
    const d = document.createElement("div"); d.id = "anc"; d.innerHTML = '<div class="dot"></div><div class="pick"></div><div class="end"><button data-end="1">RETREAT</button></div><div class="rail"><span class="who"' + (B.units.some((u) => u.s === 0 && u.K.horse) ? "" : ' style="display:none"') + ">" + WHO.map((w) => '<button data-who="' + w[0] + '">' + w[1] + "</button>").join("") + "</span>" + RAIL.map((o) => '<button data-o="' + o[0] + '">' + o[1] + "</button>").join("") + "</div>"; document.body.appendChild(d);
    d.addEventListener("click", function (e) { const b = e.target.closest("button"); if (!b) return; e.stopPropagation(); b.blur(); if (b.dataset.o) order(b.dataset.o); else if (b.dataset.who) { Y.who = b.dataset.who; paint(); wake(); } else if (b.dataset.end) leave(); });
    d.addEventListener("mousedown", (e) => e.stopPropagation());
    hud = { d, st, rail: d.querySelector(".rail"), pick: d.querySelector(".pick"), end: d.querySelector("[data-end]"), dot: d.querySelector(".dot"), w: 6, btn: [] };
    hud.key = function (e) { if (!live || e.repeat || micro.paused) return; const n = /^Digit([1-6])$/.exec(e.code); if (n) order(RAIL[+n[1] - 1][0]); else if (e.code === "KeyX") { Y.who = WHO[(WHO.findIndex((w) => w[0] === Y.who) + 1) % 3][0]; paint(); wake(); } };
    window.addEventListener("keydown", hud.key); hud.click = function (e) { if (live && !O.coarse && !micro.input.locked && e.button === 0) micro.lock(); }; CBZ.renderer.domElement.addEventListener("mousedown", hud.click);
    if (O.coarse && micro.touch) {
      hud.hadRoot = !!micro.touch.root; micro.touch.init({ force: true }); hud.rootWas = micro.touch.root && micro.touch.root.style.display; if (micro.touch.root) micro.touch.root.style.display = "";
      const add = (o) => { const h = micro.touch.addButton(o); hud.btn.push(h); return h; };
      add({ id: "ancHit", glyph: "\u2694", size: 82, right: 18, bottom: 128, onDown: () => { Y.press = true; } }); hud.bG = add({ id: "ancBlock", glyph: "\u26E8", size: 62, right: 112, bottom: 118, onDown: () => { Y.hold = true; }, onUp: () => { Y.hold = false; } });
      hud.bJ = add({ id: "ancCast", glyph: "\u2197", size: 58, right: 112, bottom: 192, onDown: () => { Y.pressJ = true; } }); add({ id: "ancView", glyph: "\u25A3", size: 48, right: 22, top: 74, onDown: toggleView }); hud.bE = add({ id: "ancTake", word: true, glyph: "TAKE", size: 44, right: 18, bottom: 226, onDown: () => { Y.pressE = true; } });
    }
    paint();
  }
  function wake() { if (hud) { hud.w = 4; hud.d.classList.add("act"); } }
  function paint() {
    if (!hud) return; const cmd = B.phase === "fight" && Y && B.fights(Y.m); hud.rail.style.display = cmd ? "" : "none"; hud.end.textContent = B.phase === "after" || Y && Y.quit ? "LEAVE THE FIELD" : "RETREAT";
    hud.d.querySelectorAll("[data-o]").forEach((b) => b.classList.toggle("on", !!Y && b.dataset.o === Y.last)); hud.d.querySelectorAll("[data-who]").forEach((b) => b.classList.toggle("on", !!Y && b.dataset.who === Y.who));
  }
  function stepHud(dt) {
    if (hud.w > 0 && (hud.w -= dt) <= 0) hud.d.classList.remove("act");
    const p = Y.prompt, w = p ? p.w : ""; if (hud.pw !== w) { hud.pw = w; if (O.coarse) { if (hud.bE) hud.bE.set(!!w, null, w || "TAKE"); } else { hud.pick.innerHTML = w ? "<b>E</b>" + w : ""; hud.pick.classList.toggle("on", !!w); } }
    const up = B.fights(Y.m), dot = up && Y.view < 0.4; if (hud.dv !== dot) { hud.dv = dot; hud.dot.style.display = dot ? "" : "none"; }
    if (hud.bJ) { const j = Y.m.jav > 0 && up; if (hud.jv !== j) { hud.jv = j; hud.bJ.set(j); } const g = !!Y.m.shield && up; if (hud.gv !== g) { hud.gv = g; hud.bG.set(g); if (!g) Y.hold = false; } }
    if (CBZ.eyes && CBZ.eyes.hurt) { const f = Y.m.hp / Y.m.hpMax; CBZ.eyes.hurt(up ? cl((0.5 - f) / 0.45, 0, 1) : 0, "body"); }
  }

  // ============================================================ out of it
  function leave() {
    if (B.phase === "after" || Y.quit) { finish(); return; }
    // the word nobody wants to say. The horn says it too, and then it is every man for himself
    Y.quit = true; if (B.fights(Y.m)) { order("back"); } B.quit(0); B.sides[1].ai = true; paint();
  }
  function finish() {
    if (!live) return; const t = B.tally(), won = B.winner === 0 && !Y.quit, out2 = won ? "won" : Y.quit ? "retreat" : "lost", you = B.fights(Y.m) ? 0 : 1;
    // the dead are dead. Of the hurt the side that holds the field keeps most, the other leaves most lying there; who knelt is gone
    const loss = (s, holds) => Math.max(0, Math.round(s.dead + s.hurt * (holds ? 0.35 : 0.8) + (holds ? 0 : s.taken))) , mine = Math.max(0, loss(t[0], won) - you), theirs = loss(t[1], !won);
    const rep = { outcome: out2, yourDead: new Array(Math.min(mine, O.mine.figs)).fill(0), theirDead: new Array(Math.min(theirs, O.theirs.figs)).fill(0), tally: t, seconds: Math.round(B.t), youFell: !!you }, cb = done; teardown(); if (cb) cb(rep);
  }
  function teardown() {
    if (!live) return; live = false; A.on = false; micro.offFrame(frame); silence(); FS.ear(null); if (CBZ.speech && CBZ.speech.clear) CBZ.speech.clear();
    if (layer) layer.dispose(); if (herd) herd.dispose(); if (herdE) herdE.dispose(); for (const k in pools || {}) pools[k].off(); layer = herd = herdE = pools = null;
    if (dust) { CBZ.scene.remove(dust.pts); dust.g.dispose(); dust.mat.dispose(); dust = null; } if (stains) { CBZ.scene.remove(stains.m); stains.geo.dispose(); stains.mat.map.dispose(); stains.mat.dispose(); stains.m.dispose(); stains = null; }
    if (Y) { CBZ.scene.remove(Y.ch.group); for (const q of Y.dark) CBZ.scene.remove(q); Y.sm.map.dispose(); Y.sm.dispose(); Y.sg.dispose(); }
    if (hud) { window.removeEventListener("keydown", hud.key); CBZ.renderer.domElement.removeEventListener("mousedown", hud.click); hud.d.remove(); hud.st.remove(); for (const b of hud.btn) { if (b.el && b.el.parentNode) b.el.parentNode.removeChild(b.el); const i = micro.touch.buttons.indexOf(b); if (i >= 0) micro.touch.buttons.splice(i, 1); } if (O.coarse && micro.touch && micro.touch.root) { if (hud.hadRoot) micro.touch.root.style.display = hud.rootWas || ""; else { micro.touch.root.remove(); micro.touch.root = null; } } hud = null; }
    if (F) F.dispose(); if (CBZ.eyes && CBZ.eyes.hurt) CBZ.eyes.hurt(0, "body"); micro.unlock && micro.unlock(); micro.input.clear();
    if (was) { CBZ.floorAt = was.floor; if (CBZ.player && was.pos) CBZ.player.pos = was.pos; const c = CBZ.camera; c.fov = was.fov; c.near = was.near; c.far = was.far; c.rotation.order = was.ord; c.updateProjectionMatrix(); } was = null; F = B = Y = null; wait = []; extra = []; done = null;
  }

  // ============================================================ a frame
  function advance(sec) { acc += sec; let n = 0; while (acc >= STEP) { if (n++ > 4000) { acc = 0; break; } B.step(STEP); events(); acc -= STEP; } }
  function frame(dt) {
    if (!live) return; dt = Math.min(0.1, dt || 0); F.light(); T += dt; if (!frozen) { stepYou(dt); if (endNow) { endNow = false; finish(); return; } acc += dt; let n = 0; while (acc >= STEP) { if (n++ > 4) { acc = 0; break; } B.step(STEP); events(); if (!live) return; acc -= STEP; } }
    if (B.phase === "after" && B.over > 9 && Math.random() < dt * 0.10) { const q = mate(B.you.x, B.you.z, B.winner, 14); if (q) say(q, "quiet", 16, 16); }
    const P = CBZ.player; P.pos.x = Y.m.x; P.pos.y = Y.m.y; P.pos.z = Y.m.z; P.speed = Y.m.sp; P.dead = false;
    camera(dt); feet(frozen ? 0 : dt); draw(frozen ? 0 : dt); stepDust(dt); stepStains(dt); stepHud(dt); bed(dt);
  }

  A.live = () => live;
  /* make sure there is something to fight with before anybody is shown anything:
     the horse and the elephant come in as files, the crowd is baked once more
     with this kit in its hands */
  A.ready = function () { return WAR.ancBeasts.ready(); };
  let cover = null;
  function shut(on) {                                   // the dark between the map and the field
    if (on) { cover = document.createElement("div"); cover.style.cssText = "position:fixed;inset:0;z-index:60;background:#0d0a07;opacity:0;transition:opacity .28s;pointer-events:auto"; document.body.appendChild(cover); void cover.offsetWidth; cover.style.opacity = "1"; return new Promise((res) => setTimeout(res, 320)); }
    const c = cover; cover = null; if (c) { c.style.transition = "opacity .9s"; c.style.pointerEvents = "none"; c.style.opacity = "0"; setTimeout(() => c.remove(), 1000); }
  }
  A.start = function (o) {
    if (live || cover) return Promise.resolve(false);
    K = WAR.ancKit; Bs = WAR.ancBeasts; micro = CBZ.micro; endNow = false;
    return stand(o).then(function (v) { requestAnimationFrame(() => requestAnimationFrame(() => shut(false))); return v; }, function (e) { shut(false); throw e; });
  };
  function stand(o) {
    return shut(true).then(A.ready).then(function () {
      const CG = CBZ.crowdGPU; if (!CG || !CBZ.makeCharacter || !K || !WAR.ancSim || !K.register() || !CG.ok()) throw new Error("no crowd to fight with");
      const ctx = CBZ.warlordCtx || {}; O = Object.assign({ biome: "gravel", seed: 1, defender: "theirs", high: 0 }, o); O.coarse = !!ctx.coarse; done = o.onEnd || null; COL[0] = O.mine.colour != null ? O.mine.colour : 0x9a2a20; COL[1] = O.theirs.colour != null ? O.theirs.colour : 0x3a4a8a;
      if (o.onStage) o.onStage(); const cam = CBZ.camera; was = { floor: CBZ.floorAt, pos: CBZ.player && CBZ.player.pos, fov: cam.fov, near: cam.near, far: cam.far, ord: cam.rotation.order };
      if (!CBZ.player) CBZ.player = { pos: null, dead: false, driving: false, speed: 0, grounded: true, crouch: false, prone: false, stun: 0 }; CBZ.player.pos = { x: 0, y: 0, z: 0 };
      const wall = O.siege && WAR.ancSiege && WAR.ancWalls ? WAR.ancSiege.plan({ seed: O.seed, dir: O.defender === "mine" ? -1 : 1 }) : null;
      F = WAR.ancField.build({ seed: O.seed, biome: O.biome, river: !!O.river && !wall, high: wall ? 0 : O.high | 0, wall }); CBZ.floorAt = F.h; cam.near = 0.1; cam.far = 1600; cam.updateProjectionMatrix();
      const def = O.defender === "mine" ? 0 : 1; B = WAR.ancSim.create({ seed: O.seed, ground: F, siege: !!wall, attacker: 1 - def, sides: [{ fac: O.mine.fac, figs: O.mine.figs, heart: O.mine.heart || 0 }, { fac: O.theirs.fac, figs: O.theirs.figs, ai: true, heart: O.theirs.heart || 0, plan: def === 1 ? "hold" : "attack" }] });
      layer = CG.layer({ name: "ancient", cap: B.men.length + 60, parent: CBZ.scene, maxDraw: 330, kit: true });
      if (B.horses.length) herd = Bs.herd("horse", CBZ.scene, B.horses.length + 2); if (B.eles.length) herdE = Bs.herd("elephant", CBZ.scene, B.eles.length + 1);
      pools = {}; for (const [n, c] of [["oval", 170], ["ovalFace", 170], ["round", 170], ["roundFace", 170], ["sword", 150], ["spear", 110], ["javelin", PHONE ? 260 : 620], ["pike", 80], ["standard", 16], ["banner", 16], ["horn", 3]].concat(wall ? [["ladder", 12], ["ram", 1], ["stone", 160]] : [])) pools[n] = pool(n, c);
      buildDust(); buildStains(); const g = B.sides[0].guard, L = B.sides[0].line; buildYou({ x: 0, z: (L[0] ? L[0].z : -40) + 2.2 }); void g; live = A.on = true; acc = 0; T = 0; frozen = false; wait = []; extra = []; saidAt[0] = saidAt[1] = 0; for (const k in saidK) delete saidK[k];
      FS.ear(() => B && B.you); buildHud(); wake(); micro.onFrame(frame, { order: 30, id: "ancient-battle" }); if (!O.coarse && micro.lock) micro.lock(); return true;
    });
  }

  A.state = () => ({ B, F, Y, layer, herd, K });
})();
