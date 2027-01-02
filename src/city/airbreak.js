/* ============================================================
   city/airbreak.js — HOW AN AIRCRAFT IS HURT, COMES APART AND LIES THERE.

   One owner for every flying machine: the player's, the airliners, the light
   planes, the helicopters, theirs. Whoever deals the damage or finds the
   ground calls in here; nothing here knows who shot or with what.

     hurt     holes and soot where it was hit, an engine that smokes, burns and
              stops, fuel out of a wing, small parts that come off; and what all
              that does to the flying (effects(), read by playeraircraft.js)
     cut      the airframe is cut at its own seams (wing roots, tail, nose,
              engines, rotors) out of its OWN triangles; the torn rim shows the
              dark inside. Prepared a slice a frame from the first hit on, so
              the moment it breaks costs an index buffer
     fall     what comes off is a body: it tumbles, bounces, slides, throws
              sparks, runs into buildings (CBZ.structure.ram), floats and sinks
     lie      the wreck, its furrow, scraps, fire and column stay. The oldest
              one out of sight goes when there are too many; none goes in view

   PUBLIC  CBZ.airBreak = {
     prep(grp, yaw)            begin cutting (nothing shows)
     hit(grp, o)               o { frac, x,y,z | fromX,fromZ, part, yaw }
     wound(craft, frac, fx,fz) the player's machine: which part, and what follows
     effects(craft, dt)        -> { thrust, yaw, roll, auth, shake, spin, ... }
     shed(grp, what, vel, yaw) "wingL|wingR|tail|engineL|engineR|rotor|trotor"
     crash(grp, o)             o { x,y,z, vx,vy,vz, kind, yaw, nx,nz, byPlayer }
                               kind belly|flat|steep|water|ditch|burst|parked|wall,
                               chosen from speed, angle and ground when left out
     owns(grp), take(grp, ...) is it a wreck of ours; make it one if it is not
     reset(), stats() }
   Frame inside: nose +Z, port +X, up +Y ("flight frame"); yaw is the model's
   own turn against it (playeraircraft.js modelYawOffset).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.airBreak) return;
  const PHONE = !!CBZ.isMobileDevice || CBZ.deviceClass === "phone";
  const CAP = { pieces: PHONE ? 26 : 56, sites: PHONE ? 3 : 6, scraps: PHONE ? 34 : 110, holes: 12, ms: PHONE ? 1.5 : 2, tris: PHONE ? 260 : 520, segs: 280 };
  const MID = 0, NOSE = 1, TAIL = 2, WL = 3, WR = 4, ROT = 5, TROT = 6, EL = 7, ER = 8, NSEC = 9;
  const NAMES = { wingL: WL, wingR: WR, tail: TAIL, engineL: EL, engineR: ER, rotor: ROT, trotor: TROT, nose: NOSE };
  let seed = 7331; function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function sr() { return rnd() * 2 - 1; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { if (CBZ.airBreak && CBZ.airBreak.debug) console.warn("[airbreak]", e); return d; } }
  function root() { return CBZ.vehicleRoot ? CBZ.vehicleRoot() : CBZ.city && CBZ.city.arena && CBZ.city.arena.root || CBZ.scene || null; }
  function cam() { return CBZ.camera && CBZ.camera.position || CBZ.player && CBZ.player.pos || { x: 0, y: 0, z: 0 }; }
  function floor(x, z) { const f = CBZ.floorAt ? +CBZ.floorAt(x, z) : 0; return isFinite(f) ? f : 0; }
  function ground(x, z, fromY) { let g = floor(x, z); if (CBZ.surfaceTopAt) { const s = safe(function () { return CBZ.surfaceTopAt(x, z, fromY == null ? 1e6 : fromY, 0); }, g); if (s > g) g = s; } return g; }
  function wet(x, z) { return !!(CBZ.cityWaterAt && safe(function () { return CBZ.cityWaterAt(x, z); }, false)); }
  // open water there, and nothing built over it (a pier, a ship's deck)
  function open(x, z, y) { return wet(x, z) && ground(x, z, y) <= Math.max(floor(x, z), sea(x, z)) + 0.3; }
  function sea(x, z) { const y = CBZ.citySeaHeightAt ? +safe(function () { return CBZ.citySeaHeightAt(x, z); }, NaN) : NaN; return isFinite(y) ? y : -0.48; }
  const V = function (x, y, z) { return new THREE.Vector3(x || 0, y || 0, z || 0); };
  const _v = V(), _u = V(), _w = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), UP = V(0, 1, 0);

  // ---------------------------------------------------------------- materials
  // two of its own (declared in fxwarm's sets); everything else is the machine's own paint made darker: a clone with
  // another colour is the same program, a clone without its map is not
  let CUT = null, MARK = null;
  function mats() {
    if (CUT) return;
    CUT = new THREE.MeshLambertMaterial({ vertexColors: true }); CUT._shared = true; CUT.name = "airbreak-cut";
    MARK = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); MARK._shared = true; MARK.name = "airbreak-mark";
  }
  function flat(pos, nor, col, cs) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, cs)); return g; }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "airbreak", order: 46, make: function () {
    mats(); const a = new Float32Array(9), b = new Float32Array(12), w = new THREE.BufferGeometry(); w.setAttribute("position", new THREE.BufferAttribute(a.slice(), 3)); w.setAttribute("normal", new THREE.BufferAttribute(a.slice(), 3)); w.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2)); return [new THREE.Mesh(flat(a, a.slice(), a.slice(), 3), CUT), new THREE.Mesh(flat(a.slice(), a.slice(), b, 4), MARK), new THREE.Mesh(w, wound0())];
  } });
  const SOOT = new Map();
  function sooty(m, k) {                                   // k 0 clean .. 1 burnt out, in quarters
    k = Math.round(clamp(k, 0, 1) * 4); if (!k || !m || !m.clone || m === CUT || m === MARK) return m;
    let row = SOOT.get(m); if (!row) SOOT.set(m, row = []); if (row[k]) return row[k];
    const c = m.clone(), f = [1, 0.62, 0.36, 0.2, 0.1][k]; if (m.defines) c.defines = Object.assign({}, m.defines); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c._shared = true; c._abSoot = k;
    if (c.color) { const g = 0.05 * (k / 4); c.color.setRGB(c.color.r * f + g, c.color.g * f + g * 0.9, c.color.b * f + g * 0.8); }
    if (c.emissive) c.emissive.multiplyScalar(0); if (c.specular) c.specular.multiplyScalar(f); if (c.roughness != null) c.roughness = Math.max(c.roughness, 0.5 + 0.11 * k); return row[k] = c;
  }
  function soot(m, k) { return Array.isArray(m) ? m.map(function (q) { return sooty(q, k); }) : sooty(m, k); }

  // ---------------------------------------------------------------- the airframe, read once
  const REC = new WeakMap(), work = [];
  const isFx = function (o) { const u = o.userData || {}, n = o.name || ""; if (u.mk === "glass") return false; const m = Array.isArray(o.material) ? o.material[0] : o.material; return u.mk === "blur" || u.mk === "strobe" || u.mk === "beacon" || u.mk === "land" || u.burn || u.plume || u.navLight || /blur|flame|disc$|plume|afterburner/i.test(n) || o.isSprite || !m || m.blending === THREE.AdditiveBlending || m.depthWrite === false || m.transparent && m.opacity < 0.3; };
  function read(grp, yaw) {
    let R = REC.get(grp); if (R) return R; if (!grp || !grp.traverse) return null;
    const AF = CBZ.airframes, rig = AF && AF.rig ? AF.rig(grp) : null, ud = grp.userData || {}, d = ud.aircraftDims || {};
    if (rig) yaw = rig.noseX ? -Math.PI / 2 : 0; else if (yaw == null) yaw = ud.craft && ud.craft.modelYawOffset || 0;
    R = { grp: grp, rig: rig, yaw: yaw, list: [], fx: [], off: [], eng: [], box: [], segs: [[], [], [], []], cut: null, ready: false, gone: 0, going: 0, hurt: 0, nh: 0, wait: [], site: null, tris: 0, own: [] };
    R.F = new THREE.Matrix4().makeRotationY(yaw); R.Fi = R.F.clone().invert(); REC.set(grp, R);
    const men = new Set(); (CBZ.cityPeds || []).forEach(function (p) { if (p && p._npcAttached && p.group) men.add(p.group); });
    if (ud.pilot) men.add(ud.pilot); if (ud.pilotRig && ud.pilotRig.group) men.add(ud.pilotRig.group); if (ud.pilotBox) men.add(ud.pilotBox); if (ud._crewNode) men.add(ud._crewNode); if (CBZ.playerChar && CBZ.playerChar.group) men.add(CBZ.playerChar.group);
    // (a hull that leans inside its group, the B-2's, is measured straight: what it is banked by now is not its shape)
    const lean = ud.rig && ud.rig.lean && ud.rig.lean.isObject3D ? ud.rig.lean : null, lz = lean ? lean.rotation.z : 0; if (lean) lean.rotation.z = 0; R.lean = lean;
    grp.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(grp.matrixWorld).invert(), heli = /heli|AH-|UH-/i.test((rig && rig.id || "") + (d.family || "")) || !!ud.rotorcraft || ud.craft && ud.craft.kind === "heli";
    R.heli = heli; const eng = [];
    (function walk(o, sec, vis) {
      if (men.has(o) || o.isSkinnedMesh || /crew|gunner|pilot/i.test(o.name || "") && o !== grp) { R.off.push(o); return; }
      const n = o.name || ""; if (o !== grp) { vis = vis && o.visible !== false; if (heli && sec < 0) { if (/trotor|tail(Spin|Cant|Rotor)|ah64-tail$/i.test(n)) sec = TROT; else if (/(^|[-:])rotor/i.test(n) || o.userData.rotor === true) sec = ROT; else if (o.userData.tailRotor) sec = TROT; } }
      if (/[:-](fan|prop):?\d*$/.test(n) && !o.isMesh) { const p = V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv).applyMatrix4(R.F); let r = 0; o.traverse(function (c) { if (c.isMesh && c.geometry) { if (!c.geometry.boundingSphere) c.geometry.computeBoundingSphere(); r = Math.max(r, c.geometry.boundingSphere.radius); } }); eng.push({ x: p.x, y: p.y, z: p.z, r: r, prop: /prop/.test(n), node: o }); }
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        if (isFx(o)) R.fx.push(o); else if (!vis) R.off.push(o);
        else { const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const FM = new THREE.Matrix4().multiplyMatrices(R.F, M), b = g.boundingBox.clone().applyMatrix4(FM); if (isFinite(b.min.x + b.max.x)) { const cnt = (g.index || g.attributes.position).count / 3; R.tris += cnt; R.list.push({ o: o, g: g, FM: FM, b: b, sec: sec, tris: cnt, parts: null, ext: null, solo: false }); } }
      }
      for (let i = 0; i < o.children.length; i++) walk(o.children[i], sec, vis);
    })(grp, -1, true);
    if (lean) { lean.rotation.z = lz; grp.updateMatrixWorld(true); }
    let x1 = 0.5, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of R.list) { if (q.sec >= 0) continue; x1 = Math.max(x1, q.b.max.x, -q.b.min.x); y0 = Math.min(y0, q.b.min.y); y1 = Math.max(y1, q.b.max.y); z0 = Math.min(z0, q.b.min.z); z1 = Math.max(z1, q.b.max.z); }
    if (z0 > z1) { z0 = -4; z1 = 4; y0 = 0; y1 = 2; }
    const L = z1 - z0, S = x1 * 2, f = clamp(d.fuselage || d.bodyW || S * 0.16, 1.1, heli ? 2.8 : 12), wing = !heli && f > 0.35 * L;
    R.L = L; R.S = S; R.f = f; R.z0 = z0; R.z1 = z1; R.y0 = y0; R.y1 = y1; R.flying = wing; R.jag = clamp(f * 0.09, 0.08, 0.4);
    R.zt = wing ? -1e9 : z0 + (heli ? 0.38 : 0.27) * L; R.zt2 = z0 + 0.16 * L; R.tx = heli ? 1e9 : 0.33 * S; R.zn = wing || heli ? 1e9 : z1 - 0.24 * L; R.xc = heli ? 1e9 : wing ? S * 0.21 : f / 2 + 0.34 * (S - f) / 2;
    // the engines: pairs of fans in one pod are one; one on each side comes off by itself
    for (const e of eng) { const p = R.eng.find(function (q) { return Math.hypot(q.x - e.x, q.y - e.y) < 2.6; }); if (p) { p.x = (p.x + e.x) / 2; p.nodes.push(e.node); } else R.eng.push({ x: e.x, y: e.y, z: e.z, r: e.prop ? f * 0.24 : e.r * 1.35, prop: e.prop, nodes: [e.node] }); }
    if (!R.eng.length && ud.exhausts) for (const e of ud.exhausts) { const p = V(e.x, e.y, e.z).applyMatrix4(R.F); R.eng.push({ x: p.x, y: p.y, z: p.z, r: e.r, nodes: [], slot: true }); }
    if (!R.eng.length) { if (heli) R.eng.push({ x: 0.5, y: y1 * 0.72 + y0 * 0.28, z: -0.6, r: 0.4, nodes: [] }, { x: -0.5, y: y1 * 0.72 + y0 * 0.28, z: -0.6, r: 0.4, nodes: [] }); else R.eng.push({ x: 0, y: (y0 + y1) * 0.42, z: z0 + 0.12 * L, r: f * 0.3, nodes: [] }); }
    R.eng.sort(function (a, b) { return b.x - a.x; });
    R.pods = !heli && !wing && R.eng.length === 2 && R.eng[0].x > f * 0.5 && R.eng[1].x < -f * 0.5 ? R.eng.map(function (e) { return { x: e.x, y: e.y, r: e.r * (e.prop ? 1.5 : 1.12), z1: e.z + e.r * 1.6, z0: e.z - e.r * (e.prop ? 6 : 4.6) }; }) : [];
    return R;
  }
  function jag(R, a, b) { return R.jag * (0.62 * Math.sin(a * 7.3 / R.f + b * 5.1) + 0.38 * Math.sin(a * 21 / R.f - b * 13.7)); }

  // ---------------------------------------------------------------- the cutting, a slice at a time
  function grow(b, x, y, z) { if (x < b[0]) b[0] = x; if (x > b[3]) b[3] = x; if (y < b[1]) b[1] = y; if (y > b[4]) b[4] = y; if (z < b[2]) b[2] = z; if (z > b[5]) b[5] = z; }
  function boxOf(R, s) { return R.box[s] || (R.box[s] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]); }
  function secAt(R, x, y, z) {
    for (let i = 0; i < R.pods.length; i++) { const p = R.pods[i]; if (z < p.z1 && z > p.z0 && y < p.y + p.r && Math.abs(x - p.x) < p.r) return i ? ER : EL; }
    if (z < R.zt && (Math.abs(x) < R.tx || z < R.zt2)) return TAIL; if (x > R.xc) return WL; if (x < -R.xc) return WR; return z > R.zn ? NOSE : MID;
  }
  function whole(R, q, s) { q.solo = true; q.sec = s; const b = boxOf(R, s); grow(b, q.b.min.x, q.b.min.y, q.b.min.z); grow(b, q.b.max.x, q.b.max.y, q.b.max.z); }
  function* cutMesh(R, q) {
    const c = q.b.getCenter(V()), g = q.g, A = g.attributes.position; if (q.sec >= 0) return whole(R, q, q.sec);
    const s0 = secAt(R, c.x, c.y, c.z), sz = q.b.getSize(V());
    let same = true; for (let i = 0; i < 8 && same; i++) same = secAt(R, i & 1 ? q.b.min.x : q.b.max.x, i & 2 ? q.b.min.y : q.b.max.y, i & 4 ? q.b.min.z : q.b.max.z) === s0;
    if (same || q.o.isInstancedMesh || Math.max(sz.x, sz.y, sz.z) < 1.1 || g.morphAttributes && g.morphAttributes.position || Array.isArray(q.o.material) || !A.array || !A.array.length || g.index && !(g.index.array && g.index.array.length)) return whole(R, q, s0);
    for (const k in g.attributes) { const a = g.attributes[k]; if (a.isInterleavedBufferAttribute || !a.array || !a.array.length) return whole(R, q, s0); }
    const nv = A.count, I = g.index ? g.index.array : null, n = I ? I.length : nv, from = g.drawRange && g.drawRange.start || 0, to = Math.min(n, g.drawRange && isFinite(g.drawRange.count) ? from + g.drawRange.count : n);
    // which side of each seam a point is on: far from a seam its ragged line need not be asked
    const xyz = new Float32Array(nv * 3), on = new Uint8Array(nv), parts = [], e = q.FM.elements, zt = R.zt, xc = R.xc, zn = R.zn, J = R.jag;
    for (let i = 0; i < nv; i++) {
      _v.fromBufferAttribute(A, i); const vx = _v.x, vy = _v.y, vz = _v.z, x = e[0] * vx + e[4] * vy + e[8] * vz + e[12], y = e[1] * vx + e[5] * vy + e[9] * vz + e[13], z = e[2] * vx + e[6] * vy + e[10] * vz + e[14]; xyz[i * 3] = x; xyz[i * 3 + 1] = y; xyz[i * 3 + 2] = z;
      const a = zt - z, b = x - xc, c = -x - xc, d = z - zn; let k = 0; if (a > J || a > -J && a + jag(R, x, y) > 0) k |= 1; if (b > J || b > -J && b - jag(R, z, y) > 0) k |= 2; if (c > J || c > -J && c - jag(R, z, y) > 0) k |= 4; if (d > J || d > -J && d - jag(R, x, y) > 0) k |= 8; on[i] = k; if (i % 1200 === 1199) yield;
    }
    yield;
    // points made on the seams: [a, b, t] of older ones, their flight coordinates in EX
    const mk = [], EX = [];
    const X = function (i) { return i < nv ? xyz[i * 3] : EX[(i - nv) * 3]; }, Y = function (i) { return i < nv ? xyz[i * 3 + 1] : EX[(i - nv) * 3 + 1]; }, Z = function (i) { return i < nv ? xyz[i * 3 + 2] : EX[(i - nv) * 3 + 2]; };
    const side = function (k, i) { const x = X(i), y = Y(i), z = Z(i); return k === 0 ? R.zt + jag(R, x, y) - z : k === 1 ? x - R.xc - jag(R, z, y) : k === 2 ? -x - R.xc - jag(R, z, y) : z - R.zn - jag(R, x, y); };
    const put = function (s, a, b, c) { const P = parts[s] || (parts[s] = []); P.push(a, b, c); const B = boxOf(R, s); grow(B, X(a), Y(a), Z(a)); grow(B, X(b), Y(b), Z(b)); grow(B, X(c), Y(c), Z(c)); };
    const mid = function (a, b, fa, fb) { const t = fa / (fa - fb); mk.push(a, b, t); EX.push(X(a) + (X(b) - X(a)) * t, Y(a) + (Y(b) - Y(a)) * t, Z(a) + (Z(b) - Z(a)) * t); return nv + mk.length / 3 - 1; };
    const clip = function (a, b, c, k, bits) {
      if (k === 4) { const x = (X(a) + X(b) + X(c)) / 3, z = (Z(a) + Z(b) + Z(c)) / 3; put(bits & 1 && (Math.abs(x) < R.tx || z < R.zt2) ? TAIL : bits & 2 ? WL : bits & 4 ? WR : bits & 8 ? NOSE : MID, a, b, c); return; }
      const fa = side(k, a), fb = side(k, b), fc = side(k, c), pa = fa > 0, pb = fb > 0, pc = fc > 0;
      if (pa === pb && pb === pc) { clip(a, b, c, k + 1, pa ? bits | 1 << k : bits); return; }
      let p = a, q1 = b, r = c, fp = fa, fq = fb, fr = fc, lone = pa; if (pb !== pa && pb !== pc) { p = b; q1 = c; r = a; fp = fb; fq = fc; fr = fa; lone = pb; } else if (pc !== pa && pc !== pb) { p = c; q1 = a; r = b; fp = fc; fq = fa; fr = fb; lone = pc; }
      const u = mid(p, q1, fp, fq), v = mid(p, r, fp, fr), b1 = bits | 1 << k, S = R.segs[k];
      if (S.length < CAP.segs * 6 && (k !== 0 || Math.abs(X(u)) < R.tx)) S.push(X(u), Y(u), Z(u), X(v), Y(v), Z(v));
      clip(p, u, v, k + 1, lone ? b1 : bits); clip(u, q1, r, k + 1, lone ? bits : b1); clip(u, r, v, k + 1, lone ? bits : b1);
    };
    const pods = R.pods, pod0 = pods.length ? Math.min.apply(null, pods.map(function (p) { return p.z0; })) : 1e9, pod1 = pods.length ? Math.max.apply(null, pods.map(function (p) { return p.z1; })) : -1e9;
    for (let i = from, j = 0; i + 2 < to; i += 3, j++) {
      const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2; let pod = -1; const za = xyz[a * 3 + 2];
      if (za > pod0 && za < pod1) for (let k = 0; k < R.pods.length; k++) { const p = R.pods[k]; if (Z(a) < p.z1 && Z(a) > p.z0 && Z(b) > p.z0 && Z(c) > p.z0 && Y(a) < p.y + p.r && Y(b) < p.y + p.r && Y(c) < p.y + p.r && Math.abs(X(a) - p.x) < p.r && Math.abs(X(b) - p.x) < p.r && Math.abs(X(c) - p.x) < p.r) pod = k; }
      if (pod >= 0) put(pod ? ER : EL, a, b, c); else if (on[a] === on[b] && on[b] === on[c]) clip(a, b, c, 4, on[a]); else clip(a, b, c, 0, 0);
      if (j % CAP.tris === CAP.tris - 1) yield;
    }
    yield;
    const live = parts.filter(Boolean); if (live.length < 2) { const s = parts.findIndex(Boolean); if (s < 0) return whole(R, q, s0); q.solo = true; q.sec = s; return; }
    const add = mk.length / 3, Ix = nv + add > 65535 ? Uint32Array : Uint16Array; for (let i = 0; i < parts.length; i++) if (parts[i]) { const L = parts[i], a = new Ix(L.length); for (let k = 0; k < L.length; k++) { a[k] = L[k]; if (k % 12000 === 11999) yield; } parts[i] = a; yield; } q.parts = parts; const lists = parts.filter(Boolean);
    if (add) {
      // the seam's points join the machine's own; it goes on flying in this geometry (uploaded now, not when it breaks)
      const ext = new THREE.BufferGeometry();
      for (const name in g.attributes) {
        const a = g.attributes[name], z = a.itemSize, src = a.array, arr = new src.constructor((nv + add) * z); arr.set(src.subarray(0, nv * z)); yield; const whole = !(arr instanceof Float32Array);
        for (let i = 0; i < add; i++) { const p = mk[i * 3] * z, r = mk[i * 3 + 1] * z, t = mk[i * 3 + 2]; for (let k = 0; k < z; k++) { const v = arr[p + k] + (arr[r + k] - arr[p + k]) * t; arr[(nv + i) * z + k] = whole ? Math.round(v) : v; } if (i % 900 === 899) yield; }
        const b = new THREE.BufferAttribute(arr, z, a.normalized); if (a.gpuType) b.gpuType = a.gpuType; ext.setAttribute(name, b); yield;
      }
      let m = 0; for (const P of lists) m += P.length; ext.setIndex(new THREE.BufferAttribute(index(lists, nv + add, m), 1)); ext.boundingBox = g.boundingBox.clone(); if (!g.boundingSphere) g.computeBoundingSphere(); ext.boundingSphere = g.boundingSphere.clone();
      q.ext = ext; R.own.push(ext); if (q.o.geometry === g) q.o.geometry = ext; yield "frame";
    }
  }
  function index(lists, nv, m) { const a = nv > 65535 ? new Uint32Array(m) : new Uint16Array(m); let k = 0; for (const P of lists) { a.set(P, k); k += P.length; } return a; }
  function* cutAll(R) { for (const q of R.list) yield* cutMesh(R, q); R.ready = true; }
  function prep(grp, yaw) { const R = read(grp, yaw); if (R && !R.cut) { R.cut = cutAll(R); work.push({ g: R.cut, R: R }); } return R; }
  function when(R, f) { if (R.ready) safe(f); else { prep(R.grp, R.yaw); R.wait.push(f); } }
  // everything long is a generator in here: the cutting, and the pieces while the whole one still falls
  function job(g) { work.push({ g: g, R: null }); }
  function stepWork(limit) {
    if (!work.length) return; const t0 = performance.now();
    for (;;) {
      const J = work.find(function (j) { return !j.R || j.R.wait.length; }) || work[0]; if (!J) return; let n;
      try { n = J.g.next(); } catch (e) { if (CBZ.airBreak.debug) console.warn("[airbreak] work", e); n = { done: true }; const R = J.R; if (R) { for (const q of R.list) if (!q.solo && !q.parts) { const c = q.b.getCenter(_v); whole(R, q, secAt(R, c.x, c.y, c.z)); } R.ready = true; } }
      if (n.done) { work.splice(work.indexOf(J), 1); const R = J.R; if (R) { stats.cuts++; const w = R.wait; R.wait = []; w.forEach(function (f) { safe(f); }); } return; }
      if (n.value === "frame" || performance.now() - t0 > limit) return;
    }
  }

  // ---------------------------------------------------------------- pieces
  const pieces = [], sites = [], stats = { cuts: 0, made: 0, freed: 0, crashes: 0, kinds: {} };
  function geo(q, mask) {                                   // the triangles of one mesh that belong to these sections
    if (q.solo || !q.parts) return mask >> Math.max(0, q.sec) & 1 ? q.o.geometry : null;
    const L = []; let m = 0; for (let s = 0; s < NSEC; s++) if (mask >> s & 1 && q.parts[s]) { L.push(q.parts[s]); m += q.parts[s].length; } if (!m) return null;
    const src = q.ext || q.g, g = new THREE.BufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
    g.setIndex(new THREE.BufferAttribute(index(L, src.attributes.position.count, m), 1)); if (!src.boundingSphere) src.computeBoundingSphere(); g.boundingSphere = src.boundingSphere.clone(); g.boundingBox = src.boundingBox && src.boundingBox.clone(); g._abIndex = true; return g;
  }
  // (only the index is its own; the points belong to the machine and go with the last of it)
  function drop(g) { if (!g || !g._abIndex) return; for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.dispose(); }
  const SEAM = [[TAIL, -1, 2], [WL, 1, 0], [WR, -1, 0], [NOSE, 1, 2]];
  /* WHAT ONE SEES IN A HULL THAT IS TORN ACROSS: the wool between the ribs, the floor with its broken edge, rows of seats (some
     of them pulled out of their rails), the hold under it, wires and pipes that hang out into the wind. It goes dark within one
     hull's width. In the machine's own frame: x across, y up, z along; d: the way in. */
  function cabin(pos, col, b0, b1, d, z0, ox, oy, oz, R, thin) {
    // (the fin's root stands on the seam as well: the hull is as high as it is wide. thin: the end that runs to a point, and upward)
    const X = (b0[0] + b1[0]) / 2, w0 = Math.min((b1[0] - b0[0]) / 2, R.f * 0.56), h0 = Math.min((b1[1] - b0[1]) / 2, w0 * 1.06), Y = b0[1] + h0, rx = w0 * 0.93, ry = h0 * 0.93, D = clamp(R.f * (thin ? 0.8 : 1.5), 1.6, 6.5), tp = thin ? 0.42 : 0, lift = thin ? ry * 0.3 : 0, N = 16, lo = R.f < 3 ? -0.62 : -0.14;
    const q = function (a, b, c, e, A, B) { for (const t of [[a, b, c, A, A, B], [a, c, e, A, B, B], [a, c, b, A, B, A], [a, e, c, A, B, B]]) for (let i = 0; i < 3; i++) { const p = t[i], k = t[i + 3]; pos.push(p[0] - ox, p[1] - oy, p[2] - oz); col.push(k[0], k[1], k[2]); } };
    const at = function (a, k, z) { const f = 1 - tp * Math.max(0, z) / D; return [X + Math.cos(a) * rx * k * f, Y + lift * Math.max(0, z) / D + Math.sin(a) * ry * k * f, z0 + d * z]; }, dim = function (c, z) { const f = Math.pow(clamp(1 - z / D, 0, 1), 1.5) * 0.92 + 0.03; return [c[0] * f, c[1] * f, c[2] * f]; };
    const WOOL = [0.40, 0.34, 0.21], RIB = [0.30, 0.34, 0.22], DECK = [0.30, 0.30, 0.31], SEAT = [0.07, 0.11, 0.23], fy = Y + ry * lo, half = rx * Math.sqrt(1 - lo * lo) * 0.98 * (1 - tp), stain = function (c, i) { const f = 0.55 + ((i * 11) % 7) / 9; return [c[0] * f, c[1] * f, c[2] * f]; };
    for (let i = 0; i < N; i++) { const a = i / N * 6.28319, b = (i + 1) / N * 6.28319, w = stain(WOOL, i), K = [0.008, 0.008, 0.008], m = [X, Y + lift, z0 + d * D]; q(at(a, 1, 0), at(b, 1, 0), at(b, 1, D * 0.4), at(a, 1, D * 0.4), w, dim(w, D * 0.4)); q(at(a, 1, D * 0.4), at(b, 1, D * 0.4), at(b, 1, D), at(a, 1, D), dim(w, D * 0.4), K); q(at(a, 1, D), at(b, 1, D), m, m, K, K); for (const z of [0.1, 0.27, 0.46]) { const g = dim(RIB, z * D); q(at(a, 0.995, z * D), at(b, 0.995, z * D), at(b, 0.9, z * D), at(a, 0.9, z * D), g, g); } }
    // the deck: it ends in tatters, some of it past the skin
    for (let i = 0; i < 7; i++) { const x = X - half + i * half * 2 / 7, x1 = x + half * 2 / 7, o = -0.35 + ((i * 5) % 7) * 0.16, s = stain(DECK, i); q([x, fy, z0 + d * o], [x1, fy, z0 + d * (o + 0.12)], [x1, fy, z0 + d * D], [x, fy, z0 + d * D], s, dim(DECK, D * 0.8)); q([x, fy, z0 + d * o], [x1, fy, z0 + d * (o + 0.12)], [x1, fy - 0.16, z0 + d * (o + 0.2)], [x, fy - 0.16, z0 + d * (o + 0.05)], [0.42, 0.42, 0.43], [0.2, 0.2, 0.2]); }
    if (R.f > 3) for (const z of thin ? [0.5] : [0.55, 1.4, 2.3]) for (let i = 0; i < 6; i++) { if (thin && (i === 0 || i === 5)) continue;
      const h = (i * 7 + z * 10 | 0) % 5, x = X + (i < 3 ? (i - 3) * 0.52 - 0.05 : (i - 2) * 0.52 + 0.05), off = z < 1 ? [0, 0.5, 0, -0.35, 0, 0.3][i] : 0, t = z < 1 && h === 2 ? 0.5 : 0, w = 0.22; if (z < 1 && h === 4) continue; const s = dim(SEAT, z), s2 = dim([0.11, 0.16, 0.31], z), g = dim([0.4, 0.4, 0.4], z), Z = z0 + d * (z + off * 0.4);
      q([x - w, fy + 0.4, Z], [x + w, fy + 0.4, Z], [x + w, fy + 1.12 - t * 0.3, Z - 0.12 - t], [x - w, fy + 1.12 - t * 0.2, Z - 0.12 - t], s, s2); q([x - w, fy + 0.42, Z], [x + w, fy + 0.42, Z], [x + w, fy + 0.45, Z + 0.44], [x - w, fy + 0.45, Z + 0.44], s2, s); q([x - w * 0.8, fy, Z + 0.1], [x - w * 0.6, fy, Z + 0.1], [x - w * 0.6, fy + 0.42, Z + 0.1], [x - w * 0.8, fy + 0.42, Z + 0.1], g, g);
    }
    // wires and pipes out of the ceiling, the walls and from under the deck
    for (let i = 0; i < 13; i++) { const a = i * 2.39996 + 0.4, p = at(a, 0.93, 0.25), l = 0.35 + ((i * 5) % 6) * 0.17, w = i % 4 === 0 ? 0.035 : 0.014, c = [[0.03, 0.03, 0.03], [0.4, 0.13, 0.03], [0.32, 0.32, 0.33], [0.05, 0.08, 0.05]][i % 4], m = [p[0] - Math.cos(a) * 0.12, p[1] - l * 0.35, p[2] - d * l * 0.6], e = [m[0] + 0.08 * Math.sin(i), m[1] - l * 0.75, m[2] - d * l * 0.25]; for (const g of [[p, m], [m, e]]) { const u = g[0], v = g[1]; q([u[0] - w, u[1], u[2]], [u[0] + w, u[1], u[2]], [v[0] + w, v[1], v[2]], [v[0] - w, v[1], v[2]], c, c); q([u[0], u[1] - w, u[2]], [u[0], u[1] + w, u[2]], [v[0], v[1] + w, v[2]], [v[0], v[1] - w, v[2]], c, c); } }
  }
  function* rim(R, k, into, cx, cy, cz) {                    // the torn end: bare metal at the edge, black further in, teeth bent outward
    const S = R.segs[k], n = S.length / 6; if (n < 3) return null; const ax = SEAM[k][2], pos = [], col = [], c = [0, 0, 0]; let b0 = [1e9, 1e9, 1e9], b1 = [-1e9, -1e9, -1e9];
    for (let i = 0; i < S.length; i += 3) for (let j = 0; j < 3; j++) { b0[j] = Math.min(b0[j], S[i + j]); b1[j] = Math.max(b1[j], S[i + j]); } for (let j = 0; j < 3; j++) c[j] = (b0[j] + b1[j]) / 2; const deep = clamp(R.f * 0.4, 0.3, 1.8) * into; c[ax] += deep;
    const tri = function (a, b, d, ca, cb) { pos.push(a[0] - cx, a[1] - cy, a[2] - cz, b[0] - cx, b[1] - cy, b[2] - cz, d[0] - cx, d[1] - cy, d[2] - cz, a[0] - cx, a[1] - cy, a[2] - cz, d[0] - cx, d[1] - cy, d[2] - cz, b[0] - cx, b[1] - cy, b[2] - cz); for (let i = 0; i < 2; i++) { col.push(ca, ca, ca * 1.03); if (i) col.push(cb, cb, cb, ca, ca, ca * 1.03); else col.push(ca, ca, ca * 1.03, cb, cb, cb); } };
    const hull = ax === 2 && !R.heli && R.f > 1.9; if (hull) { cabin(pos, col, b0, b1, into, S[ax], cx, cy, cz, R, into === SEAM[k][1]); yield; }
    for (let i = 0; i < n; i++) {
      if (i % 16 === 15) yield;
      const o = i * 6, a = [S[o], S[o + 1], S[o + 2]], b = [S[o + 3], S[o + 4], S[o + 5]], m = 0.12 + 0.12 * ((i * 7) % 5) / 5, w0 = hull ? 0.055 : 0.22;
      const e = [a[0] + (c[0] - a[0]) * w0, a[1] + (c[1] - a[1]) * w0, a[2] + (c[2] - a[2]) * w0], h = [b[0] + (c[0] - b[0]) * w0, b[1] + (c[1] - b[1]) * w0, b[2] + (c[2] - b[2]) * w0]; tri(a, b, e, m, 0.06); tri(b, h, e, m, 0.05); if (!hull) tri(e, h, c, 0.045, 0.012);
      if (i % 3 === 0) { const t = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], l = clamp(R.f * 0.12, 0.1, 0.55) * Math.pow(((i * 13) % 7 + 1) / 7, 2); t[ax] -= into * l; const j = (ax + 1) % 3, w = (ax + 2) % 3; t[j] += (t[j] - c[j]) * 0.08; t[w] += (t[w] - c[w]) * 0.08; tri(a, b, t, 0.3, 0.42); }
    }
    yield; mats(); const p = new Float32Array(pos), nr = new Float32Array(pos.length); for (let i = 0; i < p.length; i += 9) { if (i % 2700 === 2691) yield; _v.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]); _u.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]); _v.cross(_u).normalize(); for (let j = 0; j < 9; j += 3) { nr[i + j] = _v.x; nr[i + j + 1] = _v.y; nr[i + j + 2] = _v.z; } }
    yield; const g = flat(p, nr, new Float32Array(col), 3), M = new THREE.Mesh(g, CUT); M.name = "torn"; M.castShadow = false; return M;
  }
  function union(R, mask) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let s = 0; s < NSEC; s++) if (mask >> s & 1 && R.box[s]) { const q = R.box[s]; grow(b, q[0], q[1], q[2]); grow(b, q[3], q[4], q[5]); } return b[0] > b[3] ? null : b; }
  // a body made of some of the sections: formed out of sight, a mesh at a time, then put where the machine is now
  function* form(R, mask, dark) {
    const b = union(R, mask); if (!b) return null; const c = V((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2), P = new THREE.Group(); P.name = "aircraft-piece"; P.userData.dynamic = true; P.userData.noHit = true;
    const small = clamp(R.L * 0.012, 0.12, 0.45), F = { P: P, b: b, c: c, C: new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z), mask: mask, dark: dark || 0, own: [], solo: [], bin: [] };
    for (const q of R.list) {
      if (q.used) continue; if (q.solo) { if (mask >> Math.max(0, q.sec) & 1) (Math.max(q.b.max.x - q.b.min.x, q.b.max.y - q.b.min.y, q.b.max.z - q.b.min.z) < small ? F.bin : F.solo).push(q); continue; }
      const g = geo(q, mask); if (!g) continue; const M = new THREE.Mesh(g, dark ? soot(q.o.material, dark) : q.o.material); if (g._abIndex) F.own.push(g); M.matrixAutoUpdate = false; M.matrix.multiplyMatrices(F.C, q.FM); M.castShadow = q.tris > 60; M._abOf = q; P.add(M); yield;
    }
    for (let k = 0; k < 4; k++) { const s = SEAM[k], out = mask >> s[0] & 1, inn = mask & 1; if (out === inn || !R.box[s[0]]) continue; const M = yield* rim(R, k, out ? s[1] : -s[1], c.x, c.y, c.z); if (M) P.add(M); yield; } return F;
  }
  function unform(F) { if (!F) return; F.own.forEach(drop); F.P.children.forEach(function (m) { if (m.name === "torn") m.geometry.dispose(); }); }
  function mount(R, F, W) {
    const P = F.P, b = F.b, A = root(); for (const q of F.bin) { if (q.used) continue; q.used = true; if (q.o.parent) q.o.parent.remove(q.o); }
    for (const q of F.solo) { if (q.used) continue; const M = q.o; q.used = true; if (M.parent) M.parent.remove(M); if (F.dark) M.material = soot(M.material, F.dark); M.visible = true; M.matrixAutoUpdate = false; M.matrix.multiplyMatrices(F.C, q.FM); M.matrixWorldNeedsUpdate = true; M.castShadow = q.tris > 60; P.add(M); }
    // (the marks on what is cut go with their side of the cut)
    for (const M of P.children.slice()) { const q = M._abOf; if (!q || !q.mk) continue; const g = marks(split(R, q, F.mask, false)); if (g) { (R.peel || (R.peel = [])).push(g); hang(R, g, M); } }
    if (!A || !P.children.length) { unform(F); return null; } _m2.multiplyMatrices(W, _m.makeTranslation(F.c.x, F.c.y, F.c.z)).decompose(P.position, P.quaternion, P.scale); A.add(P);
    return body({ g: P, R: R, mask: F.mask, own: F.own, h: V((b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2).multiply(P.scale), c: F.c, dark: F.dark });
  }
  function body(p) {
    p.v = V(); p.w = V(); p.t = 0; p.still = 0; p.rest = false; p.down = false; p.smoke = 0; p.site = null; p.air = true; pieces.push(p); stats.made++;
    while (pieces.length > CAP.pieces) { let best = -1, bd = -1; for (let i = 0; i < pieces.length; i++) { const q = pieces[i], d = far(q.g.position) + (seen(q.g.position, 6) ? 0 : 1e5) - q.h.length() * 6; if (q !== p && d > bd) { bd = d; best = i; } } if (best < 0 || bd < 5e4 && pieces.length <= CAP.pieces * 1.5) break; free(pieces[best]); }       // (one in the picture stays, up to half again as many)
    return p;
  }
  function far(q) { const c = cam(); return Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z); }
  const _fr = new THREE.Frustum(), _sp = new THREE.Sphere();
  function seen(q, r) { const c = CBZ.camera; if (!c || !c.projectionMatrix) return true; _fr.setFromProjectionMatrix(_m2.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); _sp.center.set(q.x, q.y, q.z); _sp.radius = r; return _fr.intersectsSphere(_sp); }
  function free(p) {
    const i = pieces.indexOf(p); if (i >= 0) pieces.splice(i, 1); if (p.g.parent) p.g.parent.remove(p.g); solid(p, false); if (p.tr) safe(function () { CBZ.airWound.close(p.tr); }); p.own.forEach(drop); p.g.children.forEach(function (m) { if (m.name === "torn" || m.isInstancedMesh && m.geometry && !m.geometry._shared) m.geometry.dispose(); });
    p.dead = true; stats.freed++; const R = p.R; if (p.site) { const k = p.site.pieces.indexOf(p); if (k >= 0) p.site.pieces.splice(k, 1); } if (R && !p.loose) { R.refs--; release(R); }
  }
  function release(R) { if (R.refs > 0 || !R.over) return; if (R.idx) { R.idx.forEach(drop); R.idx = null; } R.own.forEach(function (g) { g.dispose(); }); R.own = []; for (const q of R.list) { const g = q.g; if (g && !g._shared && !q.ext) g.dispose(); q.parts = null; } for (const q of R.list) if (q.mk && q.mk.m) q.mk.m.geometry.dispose(); if (R.peel) { R.peel.forEach(function (g) { g.dispose(); }); R.peel = null; } }

  // walls to walk into: boxes along the longest side that lies down
  function solid(p, on) {
    if (p.cols) { p.cols.forEach(function (c) { if (CBZ.colliderRemove) CBZ.colliderRemove(c); }); p.cols = null; } if (!on || !CBZ.colliderAdd || Math.max(p.h.x, p.h.y, p.h.z) < 0.9) return;
    const a = p.h.z >= p.h.x ? "z" : "x", L = p.h[a], n = clamp(Math.ceil(L / 1.6), 1, 6), q = p.g.quaternion, ax = _u.set(a === "x" ? 1 : 0, 0, a === "z" ? 1 : 0).applyQuaternion(q).clone(), o = a === "z" ? p.h.x : p.h.z, cw = Math.min(o, a === "z" ? (p.R ? p.R.f * 0.55 : o) : 1.4), hy = Math.min(p.h.y, p.R ? p.R.f * 0.6 : p.h.y); p.cols = [];
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * 2 - 1, x = p.g.position.x + ax.x * L * s, y = p.g.position.y + ax.y * L * s, z = p.g.position.z + ax.z * L * s, r = Math.max(cw, L / n * Math.max(Math.abs(ax.x), Math.abs(ax.z)) * 0.8); const c = { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, y0: y - hy, y1: y + hy * 0.8, _city: true, ref: p.g }; CBZ.colliderAdd(c); p.cols.push(c); }
  }
  function lowest(p) { const e = _m.makeRotationFromQuaternion(p.g.quaternion).elements; return (Math.abs(e[1]) * p.h.x + Math.abs(e[5]) * p.h.y + Math.abs(e[9]) * p.h.z) * 0.86; }
  function sparks(x, y, z, n) { if (CBZ.volfx && CBZ.volfx.sparks) safe(function () { CBZ.volfx.sparks(x, y, z, PHONE ? Math.ceil(n / 2) : n, { speed: 9, life: 0.5, floorY: y - 0.2 }); }); }
  function noise(name, p, o) { if (CBZ.sfxAt) safe(function () { const d = far(p); CBZ.sfxAt(name, p.x, p.z, Object.assign({ y: p.y }, d > 60 ? { delay: Math.min(5, d / 343) } : null, o || {})); }); }
  const _a = { x: 0, y: 0, z: 0 }, _b = { x: 0, y: 0, z: 0 };
  function wall(p, x, y, z, sp) {                           // did it run into a building on the way
    const AS = CBZ.airspace; if (!AS || !AS.sweep || sp < 5 || p.h.length() < 0.8) return false; const P = p.g.position; _a.x = x; _a.y = y + 0.4; _a.z = z; _b.x = P.x; _b.y = P.y + 0.4; _b.z = P.z;
    const h = safe(function () { return AS.sweep(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, Math.min(1.6, p.h.x)); }, null); if (!h || h.collider && h.collider.ref && h.collider.ref.name === "aircraft-piece") return false; const l = Math.hypot(p.v.x, p.v.z) || 1, dx = p.v.x / l, dz = p.v.z / l;
    if (CBZ.structure && CBZ.structure.ram && !p.rammed) { p.rammed = true; const m = 260 * p.h.x * p.h.y * p.h.z; safe(function () { CBZ.structure.ram(h.x, Math.max(h.y - 1, 0), h.z, dx, dz, { mass: clamp(m, 300, 60000), v: sp, w: Math.min(6, p.h.x * 2), h: Math.min(5, p.h.y * 2), push: 0 }); }); }
    P.set(x, P.y, z); const n = h.nx || h.nz ? h : { nx: -dx, nz: -dz }, k = p.v.x * n.nx + p.v.z * n.nz; if (k < 0) { p.v.x -= 1.18 * k * n.nx; p.v.z -= 1.18 * k * n.nz; } p.v.x *= 0.35; p.v.z *= 0.35; p.w.multiplyScalar(0.5); noise("crash", P); if (CBZ.cityDustKick) safe(function () { CBZ.cityDustKick(h.x, h.y, h.z, 0.8); }); return true;
  }
  // trees and posts in its way go over (the lists are whoever's trees they are: frontier/trees.js, city/props.js)
  CBZ.treesStruck = function (o) { const L = CBZ.treeBreakers; let n = 0; if (L) for (let i = 0; i < L.length; i++) n += safe(function () { return L[i](o); }, 0); return n; };
  function trees(p, dt, sp) {
    if (sp < 5 || p.h.length() < 0.9 || !CBZ.treeBreakers || (p.trT = (p.trT || 0) - dt) > 0) return; const P = p.g.position, l = Math.hypot(p.v.x, p.v.z) || 1; p.trT = clamp(3 / sp, 0.03, 0.12);
    const n = CBZ.treesStruck({ x: P.x, z: P.z, r: clamp(Math.max(p.h.x, p.h.z) * 0.75, 0.8, 11), low: P.y - p.h.y, top: P.y + p.h.y + 2, dx: p.v.x / l, dz: p.v.z / l, v: sp, most: 4 }); if (n) { const k = Math.max(0.5, 1 - n * 1.1 / (1 + p.h.x * p.h.y * p.h.z)); p.v.x *= k; p.v.z *= k; p.w.y += sr() * n * 0.4; }
  }
  function people(p, dt, sp) {                              // a wing does not go through somebody
    if ((p.manT = (p.manT || 0) - dt) > 0 || sp < 4) return; p.manT = 0.12; const P = p.g.position, r = Math.min(4.5, Math.max(p.h.x, p.h.z)), low = P.y - p.h.y - 1.5; if (P.y - ground(P.x, P.z, P.y) > p.h.y + 3) return;
    const L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a || a.dead || !a.pos || a._npcAttached || Math.abs(a.pos.x - P.x) > r || Math.abs(a.pos.z - P.z) > r || a.pos.y < low || a.pos.y > P.y + p.h.y) continue; if (CBZ.cityKillPed) safe(function () { CBZ.cityKillPed(a, { fromX: P.x - p.v.x, fromZ: P.z - p.v.z, force: 8, fling: 3, byPlayer: !!(p.site && p.site.byPlayer) }, "crushed by falling debris"); }); }
    if (p.site && p.site.byPlayer && p.site.t < 4) return;      // (he has just been thrown out of it)
    const U = CBZ.player; if (U && !U.dead && !U._aircraft && U.pos && CBZ.cityHurtPlayer && Math.abs(U.pos.x - P.x) < r * 0.8 && Math.abs(U.pos.z - P.z) < r * 0.8 && U.pos.y > low && U.pos.y < P.y + p.h.y) safe(function () { CBZ.cityHurtPlayer(Math.min(90, sp * 5), P.x, P.z, "crushed by falling debris", false, null, false); });
  }
  // it lies on its flattest side: the short axis goes to the ground's normal
  function settle(p, nx, ny, nz, k) {
    const h = p.h, q = p.g.quaternion, m = Math.max(h.x, h.y, h.z); let best = null, bs = -1; for (let i = 0; i < 3; i++) { _v.set(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(q); const d = _v.x * nx + _v.y * ny + _v.z * nz, s = Math.abs(d) * Math.pow(m / Math.max(0.2, i ? i === 1 ? h.y : h.z : h.x), 0.7); if (s > bs) { bs = s; best = best || V(); best.copy(_v).multiplyScalar(d < 0 ? -1 : 1); } }
    _q.setFromUnitVectors(best, _u.set(nx, ny, nz)); _q2.identity().slerp(_q, clamp(k, 0, 1)); q.premultiply(_q2).normalize(); return best.x * nx + best.y * ny + best.z * nz;
  }
  const R0 = function (p) { return p.R && p.R.heli; };
  /* INTO A BUILDING. It is not thrown back: it goes in, whole, at its own speed, slowed by what it breaks (NIST: a hull is
     inside in a fifth of a second). The front hides what is through it. Each part ends when it is well inside; what has not
     got in when the way is spent drops down the front; an engine may come out at the back. */
  function into(p, dt) {
    const S = p.site, E = S.enter, P = p.g.position; if (E.step !== S.t) { E.step = S.t; const d = Math.exp(-E.v * dt / E.lam); E.v *= d; E.s += E.v * dt; if (E.v < E.stop) E.v = 0; } P.x += E.dx * E.v * dt; P.z += E.dz * E.v * dt; P.y += E.dy * E.v * dt; if (p.mask & 1 && E.v < E.v0 * 0.9) { p.w.set(0, 0, 0); }
    // how far this part's own middle is behind the front
    const deep = (P.x - E.x) * E.dx + (P.z - E.z) * E.dz, half = Math.abs(p.h.z * 0.7) + 1.2; if (p === S.whole) { if (E.v === 0) p.enter = false; else if (E.s > E.through * 0.9) p.g.visible = false; return; }
    if (deep > half) { if (p.exits) { p.exits = false; const g = p; p.enter = false; p.rest = true; p.g.visible = false; p.back = clamp(E.through / (E.v0 * 0.55) - S.t, 0.04, 0.4); p.vback = Math.max(14, E.v0 * 0.26); return; } p.gone = true; free(p); return; }
    if (E.v === 0) { p.enter = false; p.t = 0; p.v.set(-E.dx * (0.6 + rnd() * 2.2) + sr(), -0.5, -E.dz * (0.6 + rnd() * 2.2) + sr()); const k = clamp(5 / p.h.length(), 0.2, 1); p.w.set(sr() * k, sr() * k * 0.6, sr() * k); p.burn = 0.7; }
  }
  // the engine that went through: out of the dust at the back, falling and burning, for blocks
  function outAtBack(p, dt) { if ((p.back -= dt) > 0) return; const E = p.site.enter, P = p.g.position, lat = (P.x - E.x) * -E.dz + (P.z - E.z) * E.dx; P.set(E.x + E.dx * (E.through + 1.5) - E.dz * lat, P.y - 1, E.z + E.dz * (E.through + 1.5) + E.dx * lat); p.back = 0; p.rest = false; p.t = 0; p.g.visible = true; p.burn = 0.9; p.v.set(E.dx * p.vback + sr() * 4, 1 + rnd() * 3, E.dz * p.vback + sr() * 4); p.w.set(sr() * 5, sr() * 3, sr() * 5); }
  function stepPiece(p, dt) {
    p.t += dt; if (p.back > 0) { outAtBack(p, dt); return; } if (p.rest) return; const P = p.g.position, x = P.x, y = P.y, z = P.z;
    if (p.sink != null) { floatOn(p, dt); return; }
    const thin = p.mask & (1 << WL | 1 << WR | 1 << ROT); if (p.enter) { into(p, dt); return; }
    // the air: each has the speed it falls at in the end (an engine 110 m/s, a wing 34, a door 16), and what is faster than that is stopped as hard as that says
    if (!p.vt) p.vt = !p.mask ? 13 + 7 * rnd() : p.mask & 1 ? (R0(p) ? 62 : 95) : p.mask & (1 << EL | 1 << ER) ? 110 : p.mask & 1 << ROT ? 26 : p.mask & 1 << NOSE ? 85 : thin ? 34 : 48; const sp0 = p.v.length(), dr = p.down ? 1 : 1 / (1 + 9.81 * sp0 / (p.vt * p.vt) * dt); p.v.multiplyScalar(dr); p.v.y -= 9.81 * dt; P.addScaledVector(p.v, dt);
    const s = p.w.length(); if (s > 1e-3) { _q.setFromAxisAngle(_v.copy(p.w).multiplyScalar(1 / s), s * dt); p.g.quaternion.premultiply(_q).normalize(); }
    let sp = Math.hypot(p.v.x, p.v.z); if (wall(p, x, y, z, Math.hypot(sp, p.v.y))) sp = Math.hypot(p.v.x, p.v.z);
    const e = lowest(p), g = ground(P.x, P.z, Math.max(y, P.y) - e * 0.5 + 1), W = wet(P.x, P.z) && g <= Math.max(floor(P.x, P.z), sea(P.x, P.z)) + 0.3;
    if (W && P.y - e < Math.max(sea(P.x, P.z), g) + 0.03) { p.sink = 0; if (CBZ.waterHit) safe(function () { CBZ.waterHit(P.x, sea(P.x, P.z), P.z, { kind: "vehicle", mass: 500 * p.h.x * p.h.y * p.h.z, speed: p.v.length(), vx: p.v.x, vz: p.v.z, src: p.g }); }); return; }
    trail(p, dt); people(p, dt, p.v.length()); trees(p, dt, p.v.length());
    if (P.y - e <= g + 0.02) {
      const hit = -p.v.y; P.y = g + e; if (hit > 3.5) { p.v.y = hit * (thin ? 0.12 : 0.2); p.w.x = p.w.x * 0.5 + sr() * Math.min(2, hit * 0.06); p.w.z = p.w.z * 0.5 + sr() * Math.min(2, hit * 0.06); p.w.y *= 0.6; noise(p.h.length() > 3 ? "crash" : "metal_hit", P); if (CBZ.cityDustKick) safe(function () { CBZ.cityDustKick(P.x, g, P.z, Math.min(1.6, hit * 0.05)); }); sparks(P.x, g + 0.2, P.z, 10); } else p.v.y = 0;
      p.down = true; const mu = p.belly ? 7 : 10, k = Math.max(0, sp - mu * dt) / (sp || 1); p.v.x *= k; p.v.z *= k; const wk = Math.exp(-3.2 * dt); p.w.multiplyScalar(wk);
      // the ground's own slope under it
      const d = clamp(Math.min(p.h.x, p.h.z), 0.5, 3), gx = ground(P.x + d, P.z, P.y + 0.5) - ground(P.x - d, P.z, P.y + 0.5), gz = ground(P.x, P.z + d, P.y + 0.5) - ground(P.x, P.z - d, P.y + 0.5), sl = Math.abs(gx) < d && Math.abs(gz) < d; _w.set(sl ? -gx / (2 * d) : 0, 1, sl ? -gz / (2 * d) : 0).normalize(); const nx = _w.x, ny = _w.y, nz = _w.z;
      const al = settle(p, nx, ny, nz, dt * (p.belly ? 5 : 2.6)); if (sp > 3) { grind(p, dt, sp, g); }
      if (sp < 0.4 && al > 0.997 && p.v.y === 0 || p.t > 25 && sp < 1) { settle(p, nx, ny, nz, 1); P.y = ground(P.x, P.z, P.y) + lowest(p) - (p.sunk || 0); p.rest = true; p.v.set(0, 0, 0); p.w.set(0, 0, 0); if (p.tr) safe(function () { CBZ.airWound.close(p.tr); }); p.g.updateMatrixWorld(true); solid(p, true); }
    } else if (p.t > 60) { p.rest = true; }
  }
  function grind(p, dt, sp, g) {
    const P = p.g.position; p.gr = (p.gr || 0) - dt; if (p.gr <= 0) { p.gr = PHONE ? 0.09 : 0.055; _v.set(sr() * p.h.x * 0.5, 0, sr() * p.h.z * 0.7).applyQuaternion(p.g.quaternion); sparks(P.x + _v.x, g + 0.1, P.z + _v.z, sp > 20 ? 9 : 5); }
    p.gs = (p.gs || 0) - dt; if (p.gs <= 0) { p.gs = 0.3; noise(p.h.length() > 3 ? "crash" : "metal_hit", P, { volume: clamp(sp / 50, 0.15, 0.7), pitch: 0.6 + rnd() * 0.2, ghost: true }); if (CBZ.cityDustKick) safe(function () { CBZ.cityDustKick(P.x, g, P.z, clamp(sp / 45, 0.3, 1.1)); }); }
    if (p.site && (p.mask & 1)) furrow(p.site, P.x, P.z, clamp(p.R.f * 0.5, 0.6, 2.6), g);
  }
  function floatOn(p, dt) {                                 // it swims while there is air in it, then goes down by the heavy end
    const P = p.g.position, S = sea(P.x, P.z); p.sink += dt; const k = Math.exp(-1.6 * dt); p.v.x *= k; p.v.z *= k; p.w.multiplyScalar(Math.exp(-1.2 * dt)); const life = p.swim || (p.swim = clamp(5 + p.h.length() * 1.6, 5, 28) * (p.belly ? 1.5 : 1)), e = p.h.y;
    const s = p.w.length(); if (s > 1e-3) { _q.setFromAxisAngle(_v.copy(p.w).multiplyScalar(1 / s), s * dt); p.g.quaternion.premultiply(_q).normalize(); }
    if (p.sink < life) { const t = p.sink / life, want = S + e * (0.35 - 1.15 * t) + Math.sin(p.sink * 1.7) * 0.08; p.v.y += ((want - P.y) * 3 - p.v.y) * Math.min(1, dt * 3); settle(p, 0, 1, 0, dt * 0.8); } else { p.v.y += (-1.5 - p.v.y) * Math.min(1, dt * 0.7); if (p.sink < life + 5) p.w.x += 0.09 * dt * (p.mask & 2 ? 1 : -1); }
    P.addScaledVector(p.v, dt); const bed = floor(P.x, P.z), low = CBZ.citySeaBedY ? +safe(function () { return CBZ.citySeaBedY(P.x, P.z); }, NaN) : bed; const g = isFinite(low) && low < S - 1 ? low : S - 26; if (P.y - lowest(p) < g) { P.y = g + lowest(p); p.rest = true; } if (P.y < S - 45) p.rest = true;
    if (p.sink > life && p.sink < life + 6 && (p.gs = (p.gs || 0) - dt) <= 0) { p.gs = 0.7; if (CBZ.waterHit) safe(function () { CBZ.waterHit(P.x, S, P.z, { kind: "body", mass: 90, speed: 2.5 }); }); }
  }
  function trail(p, dt) { if (!p.burn || !p.air || p.down) { if (p.tr && p.down) { safe(function () { CBZ.airWound.close(p.tr); }); p.tr = null; } return; } const A = CBZ.airWound; if (!A || !A.trail) return; const P = p.g.position; A.trail(p.tr || (p.tr = {}), P.x, P.y, P.z, p.burn, dt); }

  // ---------------------------------------------------------------- something comes off in the air
  function worldOf(R) { R.grp.updateMatrixWorld(true); return new THREE.Matrix4().multiplyMatrices(R.grp.matrixWorld, R.Fi); }
  function freeze(R) { if (R.still) return; R.still = true; if (R.rig && CBZ.airframes.freeze) CBZ.airframes.freeze(R.grp); for (const o of R.off) if (o.isMesh && o.parent && !o.isSkinnedMesh) o.parent.remove(o); for (const q of R.list) if (!q.used) q.o.visible = true; }
  function thrown(R, p, sec, vel) {
    const v = vel || { x: 0, y: 0, z: 0 }; _q.copy(p.g.quaternion); const s = sec === WL || sec === EL ? 1 : sec === WR || sec === ER ? -1 : 0; _v.set(s * (3 + rnd() * 5), sec === ROT ? 9 + rnd() * 6 : 2 + rnd() * 3, sec === TAIL || sec === TROT ? -5 : 0).applyQuaternion(_q);
    p.v.set((v.x || 0) * 0.9 + _v.x, (v.y || 0) + _v.y, (v.z || 0) * 0.9 + _v.z); const big = clamp(6 / p.h.length(), 0.25, 1.6); _v.set((1.2 + rnd() * 1.6) * big, sec === ROT || sec === TROT ? 11 : sr() * 1.2 * big, (s || (rnd() < 0.5 ? 1 : -1)) * (2.2 + rnd() * 2) * big).applyQuaternion(_q); p.w.copy(_v);
  }
  function shed(grp, what, vel, yaw) {
    const R = read(grp, yaw), sec = NAMES[what]; if (!R || R.site || sec == null || (R.gone | R.going) >> sec & 1) return false; R.going |= 1 << sec; if (sec === TAIL && R.heli) R.going |= 1 << TROT; when(R, function () { job(sheds(R, sec, vel)); }); return true;
  }
  function* sheds(R, sec, vel) {
    if (R.site || !R.box[sec]) return; let mask = 1 << sec; if (sec === TAIL && R.heli) mask |= 1 << TROT; if (sec === WL && R.box[EL] && R.pods[0].x > R.xc) mask |= 1 << EL; if (sec === WR && R.box[ER] && -R.pods[1].x > R.xc) mask |= 1 << ER; mask &= ~R.gone;
    // the wing, and what is left without it: both ready before either is seen
    const F = yield* form(R, mask, 0.25), left = 511 & ~R.gone & ~mask, swap = [], T = new THREE.Group(); for (const q of R.list) { if (q.solo || !q.parts) continue; let hit = false; for (let s = 0; s < NSEC; s++) if (mask >> s & 1 && q.parts[s]) hit = true; if (hit) { swap.push([q, geo(q, left)]); yield; } }
    for (let k = 0; k < 4; k++) if (mask >> SEAM[k][0] & 1) { const M = yield* rim(R, k, -SEAM[k][1], 0, 0, 0); if (M) T.add(M); }
    if (R.site || !F || R.gone & mask) { unform(F); swap.forEach(function (w) { drop(w[1]); }); T.children.forEach(function (m) { m.geometry.dispose(); }); return; }
    // (panes go with their wall. The lamps at the tips hung in the air where a tail had been: there is no current any more)
    R.fx.forEach(function (o) { const u = o.userData || {}; if (u.mk === "strobe" || u.mk === "beacon" || u.navLight) o.visible = false; });
    freeze(R); R.gone |= mask; const p = mount(R, F, worldOf(R)), I = R.idx || (R.idx = []); if (p) { R.refs = (R.refs || 0) + 1; thrown(R, p, sec, vel); if (sec !== ROT && sec !== TROT) p.burn = 0.8; }
    for (const w of swap) { const q = w[0], old = q.o.geometry; if (old && old._abIndex) { const i = I.indexOf(old); if (i >= 0) I.splice(i, 1); } if (w[1]) { q.o.geometry = w[1]; I.push(w[1]); } else if (q.o.parent) q.o.parent.remove(q.o); drop(old); }
    T.matrixAutoUpdate = false; T.matrix.copy(R.Fi); R.grp.add(T); (R.stubs || (R.stubs = [])).push(T); for (const q of R.list) if (q.mk && !q.used && !q.solo) { q.mk.L = split(R, q, mask, true); redo(R, q); }
    if (p) { const P = p.g.position; sparks(P.x, P.y, P.z, 26); noise("crash", P); if (CBZ.cityCrashSmoke) safe(function () { CBZ.cityCrashSmoke(P.x, P.y, P.z, { count: 3, scale: 1.4, flame: true }); }); }
  }
  function crumb(R, near, vel) {                            // a flap, a door, a panel: a small part of its own
    if (R.site) return; let best = null, bd = 1e9; for (const q of R.list) { if (q.used || q.tris > 700 || q.sec === ROT || q.sec === TROT || q.o.isInstancedMesh || !q.o.parent) continue; const s = Math.max(q.b.max.x - q.b.min.x, q.b.max.y - q.b.min.y, q.b.max.z - q.b.min.z); if (s < 0.4 || s > Math.min(4.5, R.S * 0.32)) continue; q.b.getCenter(_v); const d = Math.hypot(_v.x - near.x, _v.y - near.y, _v.z - near.z) + rnd() * 2; if (d < bd) { bd = d; best = q; } }
    if (!best || bd > R.f * 2.5 + 3) return; const W = worldOf(R); best.used = true; best.solo = true; const o = best.o, c = best.b.getCenter(V()), h = best.b.getSize(V()).multiplyScalar(0.5), P = new THREE.Group(), A = root(); if (!A) return; P.name = "aircraft-piece"; P.userData.dynamic = true; if (o.parent) o.parent.remove(o);
    o.matrixAutoUpdate = false; o.matrix.multiplyMatrices(_m.makeTranslation(-c.x, -c.y, -c.z), best.FM); o.matrixWorldNeedsUpdate = true; o.visible = true; P.add(o); _m2.multiplyMatrices(W, _m.makeTranslation(c.x, c.y, c.z)).decompose(P.position, P.quaternion, P.scale); A.add(P); const p = body({ g: P, R: R, mask: 0, own: [], h: h.multiply(P.scale), c: c }); R.refs = (R.refs || 0) + 1; thrown(R, p, -1, vel); p.w.multiplyScalar(2);
  }

  // ---------------------------------------------------------------- holes and soot on the skin
  /* A MARK IS PAINT, AND PAINT IS ON SOMETHING. It was a flat star of its own hung on the machine: at the edge of a wing half
     of it stood out into the air, and a B-2 that banked (its hull leans inside the group) turned away from under all of them.
     Now it is the skin itself a second time: the triangles round the hit, cut to the picture's square, with the picture laid
     over them. It ends where the metal ends, goes round what is round, and hangs on the very part it is on: a flap that
     moves takes its hole along, and so does a wing that goes. */
  const MT = PHONE ? 130 : 280, FORE = 2, AFT = 4, HALF = 3;      // triangles in one; the square, in hole radii: ahead, behind, to each side
  let WOUND = null, painted = false;
  function wound0() {
    if (WOUND) return WOUND; const c = document.createElement("canvas"); c.width = c.height = 4; const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    WOUND = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); WOUND._shared = true; WOUND.name = "airbreak-wound"; return WOUND;
  }
  // four of them, painted at the first hit there is. Aft is to the right
  function paint() {
    if (painted) return; painted = true; wound0(); let k = 90210; const r = function () { k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff; return k / 0x7fffffff; }, N = PHONE ? 256 : 512, c = document.createElement("canvas"), g = c.getContext("2d"); c.width = c.height = N * 2;
    for (let cell = 0; cell < 4; cell++) {
      const u = N / (FORE + AFT) * 0.985, X = (cell & 1) * N + N * FORE / (FORE + AFT), Y = (cell >> 1) * N + N / 2; g.save(); g.beginPath(); g.rect((cell & 1) * N + 2, (cell >> 1) * N + 2, N - 4, N - 4); g.clip(); g.translate(X, Y); g.scale(u, u); g.lineJoin = "round";
      const smear = function (x, y, l, w, a, v) { g.save(); g.translate(x, y); g.scale(l, w); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, "rgba(" + v + "," + a + ")"); q.addColorStop(0.45, "rgba(" + v + "," + a * 0.55 + ")"); q.addColorStop(1, "rgba(" + v + ",0)"); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.restore(); };
      const poly = function (P, f) { g.beginPath(); P.forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); g.fillStyle = f; g.fill(); };
      // the hole: torn, not cut. A rough round with bites out of it and two or three long rips
      const n = 34, ph = r() * 6, H = [], rip = [r() * n | 0, r() * n | 0, r() * n | 0]; for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + (r() - 0.5) * 0.1, near = Math.min.apply(null, rip.map(function (k) { const d = Math.abs(k - i); return Math.min(d, n - d); })), q = (0.62 + r() * 0.2 + (near === 0 ? 0.52 : near === 1 ? 0.16 : 0)) * (1 + 0.14 * Math.sin(a * 2 + ph) + 0.09 * Math.sin(a * 5 + ph * 2)); H.push([Math.cos(a) * q, Math.sin(a) * q, a, q]); }
      const line = function () { g.beginPath(); H.forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); };
      // the paint is off round it: dull metal and the green under the paint
      for (let i = 0; i < 40; i++) { const a = r() * 6.2832, d = 0.85 + r() * r() * 1.15, z = 0.03 + r() * 0.1, x = Math.cos(a) * d, y = Math.sin(a) * d, P = []; for (let j = 0; j < 6; j++) { const b = a + j / 6 * 6.2832, q = z * (0.5 + r() * 0.8) * (j % 3 ? 0.6 : 1.7); P.push([x + Math.cos(b) * q, y + Math.sin(b) * q]); } const v = 84 + r() * 50 | 0; poly(P, r() < 0.7 ? "rgba(" + v + "," + (v + 2) + "," + (v + 5) + ",0.85)" : "rgba(82,86,54,0.8)"); }
      // soot: burnt in black round the hole, then dragged aft by the air, a broad smear with threads in it
      smear(0.05, 0, 1.55, 1.45, 0.95, "9,8,8"); smear(0.2, 0, 1.95, 1.8, 0.8, "14,13,12"); smear(1.1, 0.05, 2.7, 1.15, 0.78, "13,12,11"); smear(1.7, -0.05, 2.2, 0.7, 0.55, "13,12,11");
      for (let i = 0; i < 46; i++) { const y = (r() + r() - 1) * 1.2, l = 0.8 + r() * 1.05 * (1 - Math.abs(y) * 0.3), x0 = 0.2 + r() * 0.35; smear(x0 + l, y * (1.02 + r() * 0.25), l, 0.04 + r() * 0.12, 0.3 + r() * 0.45, r() < 0.8 ? "8,8,7" : "44,40,36"); }
      for (let i = 0; i < 60; i++) { const a = r() * 6.2832, d = 1.1 + r() * 0.8; smear(Math.cos(a) * d + 0.15, Math.sin(a) * d, 0.12 + r() * 0.3, 0.08 + r() * 0.2, 0.25 + r() * 0.3, "11,10,10"); }
      // cracks, and what the warhead's splinters did
      g.strokeStyle = "rgba(4,4,5,0.9)"; for (let i = 0; i < 7; i++) { const a = r() * 6.2832; let x = Math.cos(a) * 0.75, y = Math.sin(a) * 0.75, b = a; g.lineWidth = 0.018 + r() * 0.024; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) { b = a + (r() - 0.5) * 1.3; x += Math.cos(b) * (0.1 + r() * 0.16); y += Math.sin(b) * (0.1 + r() * 0.16); g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 24; i++) { const a = r() * 6.2832, d = 1.15 + r() * 1.5, x = Math.max(-1.75, Math.min(3.2, Math.cos(a) * d)), y = Math.sin(a) * d, z = 0.022 + r() * r() * r() * 0.12; smear(x + z * 3, y, z * 6, z * 1.8, 0.7, "10,9,9"); smear(x, y, z * 2.6, z * 2.4, 0.6, "12,11,10"); g.beginPath(); g.ellipse(x, y, z * 1.3, z * 1.12, a, 0, 6.2832); g.fillStyle = "rgba(122,124,130,0.75)"; g.fill(); g.beginPath(); g.ellipse(x, y, z, z * 0.85, a, 0, 6.2832); g.fillStyle = "rgb(4,4,5)"; g.fill(); }
      // the rim: tongues of the skin bent up and over, scorched, a dull light on the ones that face it
      for (let i = 0; i < n; i++) { if (r() < 0.3) continue; const w = r() < 0.4 ? 2 : 1, p = H[i], q = H[(i + w) % n], a = Math.atan2(p[1] + q[1], p[0] + q[0]), d = Math.max(p[3], q[3]) * (1.04 + r() * r() * 0.42), k = a + (r() - 0.5) * 0.35, t = [Math.cos(k) * d, Math.sin(k) * d], l = Math.max(0, -Math.sin(a) * 0.8 - Math.cos(a) * 0.6), v = 38 + 104 * l + r() * 18 | 0; poly([[p[0] * 0.98, p[1] * 0.98], [q[0] * 0.98, q[1] * 0.98], t], "rgb(" + v + "," + v + "," + (v + 3) + ")"); g.strokeStyle = "rgba(168,170,176," + (0.12 + 0.6 * l) + ")"; g.lineWidth = 0.02; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(t[0], t[1]); g.lineTo(q[0], q[1]); g.stroke(); }
      // through it: dark, a rib and two stringers in there, hardly lit
      line(); g.fillStyle = "rgb(4,4,5)"; g.fill(); g.save(); line(); g.clip(); g.rotate((r() - 0.5) * 0.35); for (const q of [[-0.4 + r() * 0.25, 0.08, 1], [0.1 + r() * 0.25, 0.055, 0], [-0.3 - r() * 0.2, 0.055, 0]]) { g.fillStyle = "rgb(27,28,29)"; if (q[2]) g.fillRect(q[0], -1.5, q[1], 3); else g.fillRect(-1.5, q[0], 3, q[1]); } smear(0.2, 0.2, 1.1, 1.0, 0.75, "3,3,3"); g.restore();
      g.strokeStyle = "rgba(2,2,3,0.8)"; g.lineWidth = 0.07; line(); g.stroke();
      for (let i = 0; i < 16; i++) { const a = r() * 6.2832, d = 0.75 + r() * 0.6; smear(Math.cos(a) * d + 0.1, Math.sin(a) * d, 0.2 + r() * 0.3, 0.12 + r() * 0.2, 0.35 + r() * 0.25, "9,8,8"); }      // (and some of the soot is on the rim)
      g.restore();
    }
    const t = WOUND.map; t.dispose(); t.image = c; t.needsUpdate = true;
  }
  const skinOf = function (q) { const A = q.g.attributes; return q.o.parent && !q.used && q.tris > 40 && !q.o.isInstancedMesh && q.sec !== ROT && q.sec !== TROT && A.normal && A.position.array && A.position.array.length && !(q.g.index && !(q.g.index.array && q.g.index.array.length)); };
  const corner = function (q, i) { return q.g.index ? q.g.index.array[i] : i; };
  // is there more of the machine close over this point (a bomb in its bay, a seat): a mark there is never seen
  function buried(R, p, n) {
    const a = V().copy(p).addScaledVector(n, 0.07), b = V().copy(p).addScaledVector(n, 1.7), box = new THREE.Box3().setFromPoints([a, b]).expandByScalar(0.02), I = new THREE.Matrix4(), ray = new THREE.Ray(), A = V(), B = V(), C = V(), H = V();
    for (const q of R.list) {
      if (!skinOf(q) && !(q.o.parent && q.tris <= 40 && q.g.attributes.position.array && q.g.attributes.position.array.length) || !q.b.intersectsBox(box)) continue; I.copy(q.FM).invert(); const l = V().copy(a).applyMatrix4(I), m = V().copy(b).applyMatrix4(I), len = l.distanceTo(m), P = q.g.attributes.position, N = q.g.index ? q.g.index.count : P.count; if (!(len > 0)) continue; ray.origin.copy(l); ray.direction.copy(m).sub(l).divideScalar(len);
      const x0 = Math.min(l.x, m.x), x1 = Math.max(l.x, m.x), y0 = Math.min(l.y, m.y), y1 = Math.max(l.y, m.y), z0 = Math.min(l.z, m.z), z1 = Math.max(l.z, m.z);
      for (let i = 0; i + 2 < N; i += 3) { const j = corner(q, i), k = corner(q, i + 1), w = corner(q, i + 2), ax = P.getX(j), bx = P.getX(k), cx = P.getX(w); if (Math.min(ax, bx, cx) > x1 || Math.max(ax, bx, cx) < x0) continue; const az = P.getZ(j), bz = P.getZ(k), cz = P.getZ(w); if (Math.min(az, bz, cz) > z1 || Math.max(az, bz, cz) < z0) continue; const ay = P.getY(j), by = P.getY(k), cy = P.getY(w); if (Math.min(ay, by, cy) > y1 || Math.max(ay, by, cy) < y0) continue; A.set(ax, ay, az); B.set(bx, by, bz); C.set(cx, cy, cz); if (ray.intersectTriangle(A, B, C, false, H) && H.distanceTo(l) < len) return true; }
    }
    return false;
  }
  // thirteen points in and round the hole: how much of it would be on metal
  const SPOT = [[0, 0]]; for (let i = 0; i < 12; i++) SPOT.push([Math.cos(i * 1.0472 + (i > 5 ? 0.52 : 0)) * (i > 5 ? 1.3 : 0.75), Math.sin(i * 1.0472 + (i > 5 ? 0.52 : 0)) * (i > 5 ? 1.3 : 0.75)]);
  // the skin under a mark at p (n: out of the metal there), cut to its square: [{ q, pos, nor, uv }], and how many of the thirteen it holds
  function lay(R, p, n, size) {
    const aft = V(0, 0, -1).addScaledVector(n, n.z); if (aft.lengthSq() < 0.05) aft.set(0, 1, 0).addScaledVector(n, -n.y); aft.normalize(); const side = V().crossVectors(n, aft), rad = size * 5.05, I = new THREE.Matrix4(), NM = new THREE.Matrix3(), box = new THREE.Box3(V(p.x - rad, p.y - rad, p.z - rad), V(p.x + rad, p.y + rad, p.z + rad)), parts = [], on = new Uint8Array(13), cell = rnd() * 4 | 0, flip = rnd() < 0.5 ? -1 : 1, lo = -Math.max(0.4, size * 1.9), hi = Math.max(0.25, size * 0.6), c = V(); let tris = 0;
    for (const q of R.list) {
      if (!skinOf(q) || !q.b.intersectsBox(box)) continue; const e = q.FM.elements, k = Math.cbrt(Math.abs(q.FM.determinant())) || 1, r = rad / k, A = q.g.attributes, P = A.position, Q = A.normal, D = q.g.drawRange, all = q.g.index ? q.g.index.count : P.count, from = D && D.start || 0, to = Math.min(all, D && isFinite(D.count) ? from + D.count : all), pos = [], nor = [], uv = []; I.copy(q.FM).invert(); NM.getNormalMatrix(q.FM); c.copy(p).applyMatrix4(I); const lift = 0.006 / k;
      for (let i = from; i + 2 < to && tris < MT; i += 3) {
        const v = [corner(q, i), corner(q, i + 1), corner(q, i + 2)], x0 = P.getX(v[0]), x1 = P.getX(v[1]), x2 = P.getX(v[2]); if (Math.min(x0, x1, x2) > c.x + r || Math.max(x0, x1, x2) < c.x - r) continue; const z0 = P.getZ(v[0]), z1 = P.getZ(v[1]), z2 = P.getZ(v[2]); if (Math.min(z0, z1, z2) > c.z + r || Math.max(z0, z1, z2) < c.z - r) continue; const y0 = P.getY(v[0]), y1 = P.getY(v[1]), y2 = P.getY(v[2]); if (Math.min(y0, y1, y2) > c.y + r || Math.max(y0, y1, y2) < c.y - r) continue;
        let face = 0, L = []; for (let j = 0; j < 3; j++) { const x = P.getX(v[j]), y = P.getY(v[j]), z = P.getZ(v[j]), nx = Q.getX(v[j]), ny = Q.getY(v[j]), nz = Q.getZ(v[j]); _u.set(nx, ny, nz).applyMatrix3(NM).normalize(); face += _u.dot(n) / 3; _v.set(e[0] * x + e[4] * y + e[8] * z + e[12] - p.x, e[1] * x + e[5] * y + e[9] * z + e[13] - p.y, e[2] * x + e[6] * y + e[10] * z + e[14] - p.z); L.push([_v.dot(aft) / size, _v.dot(side) / size, _v.dot(n), x, y, z, nx, ny, nz]); }
        if (face < 0.22) continue; const F = L; for (let j = 0; j < 13; j++) if (!on[j]) { const s = SPOT[j]; let a = 0; for (let t = 0; t < 3; t++) { const g = F[t], h = F[(t + 1) % 3]; a += (h[0] - g[0]) * (s[1] - g[1]) - (h[1] - g[1]) * (s[0] - g[0]) >= 0 ? 1 : -1; } if (Math.abs(a) === 3 && (F[0][2] + F[1][2] + F[2][2]) / 3 > lo) on[j] = 1; }
        for (let w = 0; w < 4 && L.length; w++) { const ax = w >> 1, lim = w === 0 ? -FORE : w === 1 ? AFT : HALF, sg = w === 0 ? 1 : w === 1 ? -1 : w === 2 ? 1 : -1, d = function (g) { return w === 0 ? g[0] - lim : w === 1 ? lim - g[0] : lim + sg * g[ax]; }, O = []; for (let j = 0; j < L.length; j++) { const g = L[j], h = L[(j + 1) % L.length], dg = d(g), dh = d(h); if (dg >= 0) O.push(g); if (dg >= 0 !== dh >= 0) { const t = dg / (dg - dh); O.push(g.map(function (y, m) { return y + (h[m] - y) * t; })); } } L = O; }
        if (L.length < 3) continue; let z = 0; for (const g of L) z += g[2] / L.length; if (z < lo || z > hi) continue;
        for (let j = 1; j + 1 < L.length && tris < MT; j++) { tris++; for (const g of [L[0], L[j], L[j + 1]]) { const m = Math.hypot(g[6], g[7], g[8]) || 1; pos.push(g[3] + g[6] / m * lift, g[4] + g[7] / m * lift, g[5] + g[8] / m * lift); nor.push(g[6] / m, g[7] / m, g[8] / m); uv.push(((cell & 1) + 0.004 + (g[0] + FORE) / (FORE + AFT) * 0.992) / 2, 1 - ((cell >> 1) + 0.004 + (g[1] * flip + HALF) / (HALF * 2) * 0.992) / 2); } }
      }
      if (pos.length) parts.push({ q: q, pos: pos, nor: nor, uv: uv });
    }
    let cover = 0; for (let j = 0; j < 13; j++) cover += on[j]; return { parts: parts, cover: cover, p: p };
  }
  // all the marks on one mesh are one mesh, its child
  function marks(L) { let n = 0, o = 0; for (const m of L) n += m.pos.length; if (!n) return null; const g = new THREE.BufferGeometry(), P = new Float32Array(n), N = new Float32Array(n), U = new Float32Array(n / 3 * 2); for (const m of L) { P.set(m.pos, o); N.set(m.nor, o); U.set(m.uv, o / 3 * 2); o += m.pos.length; } g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.BufferAttribute(U, 2)); g.computeBoundingSphere(); return g; }
  function hang(R, g, on) { const M = new THREE.Mesh(g, WOUND); M.name = "aircraft-mark"; M.userData.noHit = true; M.raycast = CBZ.noRay; M.renderOrder = 2; M.castShadow = false; M.matrixAutoUpdate = false; M.matrixWorld.copy(on.matrixWorld); M.matrixWorldNeedsUpdate = true; on.add(M); return M; }
  function redo(R, q) { const K = q.mk; if (K.m) { if (K.m.parent) K.m.parent.remove(K.m); K.m.geometry.dispose(); K.m = null; } const g = marks(K.L); if (g) K.m = hang(R, g, q.o); }
  function wipe(R) { for (const q of R.list) if (q.mk) { q.mk.L.length = 0; redo(R, q); q.mk = null; } R.nh = 0; }
  // which triangles of a mesh's marks lie wholly on these sections (or, all the others: wholly off them)
  function split(R, q, mask, off) {
    const e = q.FM.elements, sec = function (x, y, z) { const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14], s = secAt(R, X, Y, Z); if (s === EL || s === ER) return s; if (R.zt + jag(R, X, Y) - Z > 0 && (Math.abs(X) < R.tx || Z < R.zt2)) return TAIL; if (X - R.xc - jag(R, Z, Y) > 0) return WL; if (-X - R.xc - jag(R, Z, Y) > 0) return WR; return Z - R.zn - jag(R, X, Y) > 0 ? NOSE : MID; };
    return q.mk.L.map(function (m) { const o = { id: m.id, pos: [], nor: [], uv: [] }; for (let i = 0; i < m.pos.length; i += 9) { let n = 0; for (let j = 0; j < 9; j += 3) n += mask >> sec(m.pos[i + j], m.pos[i + j + 1], m.pos[i + j + 2]) & 1; if (n !== (off ? 0 : 3)) continue; for (let j = 0; j < 9; j++) { o.pos.push(m.pos[i + j]); o.nor.push(m.nor[i + j]); } for (let j = 0; j < 6; j++) o.uv.push(m.uv[i / 3 * 2 + j]); } return o; }).filter(function (m) { return m.pos.length; });
  }
  function hole(R, at, dir, size, exact) {                  // at: about there (flight frame); dir: from where it came
    const big = R.list.filter(skinOf); if (!big.length) return null; const NM = new THREE.Matrix3(), L = [], w = R.f * (exact ? 0.1 : 0.4); let tot = 0; for (const q of big) tot += Math.sqrt(q.tris);
    for (const q of big) { NM.getNormalMatrix(q.FM); const A = q.g.attributes, n = Math.max(4, Math.round(190 * Math.sqrt(q.tris) / tot)); for (let i = 0; i < n; i++) {
      const k = (rnd() * q.tris | 0) * 3; let a = 0.2 + rnd() * 0.6, b = (1 - a) * (0.2 + rnd() * 0.6); const c = 1 - a - b, p = V(), m = V(); for (const j of [[corner(q, k), a], [corner(q, k + 1), b], [corner(q, k + 2), c]]) { p.addScaledVector(_v.fromBufferAttribute(A.position, j[0]), j[1]); m.addScaledVector(_u.fromBufferAttribute(A.normal, j[0]), j[1]); } p.applyMatrix4(q.FM); m.applyMatrix3(NM).normalize(); if (!isFinite(p.x + m.x) || R.gone >> secAt(R, p.x, p.y, p.z) & 1) continue;
      // (from the side is from the side: a sharp edge that faces the shot squarely is no better a place than the flank)
      L.push({ p: p, n: m, s: Math.min(0.35, m.dot(dir)) * w - p.distanceTo(at) }); } }
    if (!L.length) return null; L.sort(function (a, b) { return b.s - a.s; }); let best = null, bs = -1; const tried = [];
    for (let i = 0; i < L.length && tried.length < 9; i++) { const c = L[i]; if (tried.some(function (t) { return t.distanceTo(c.p) < size * 0.7; })) continue; tried.push(c.p); const m = lay(R, c.p, c.n, size); if (!m.parts.length) continue; const s = buried(R, c.p, c.n) ? 0 : m.cover; if (s > bs) { bs = s; best = m; } if (s >= 12) break; }
    if (!best) return null; paint(); let id = R.nh; if (R.nh < CAP.holes) R.nh++; else { id = rnd() * CAP.holes | 0; for (const q of R.list) if (q.mk && q.mk.L.some(function (m) { return m.id === id; })) { q.mk.L = q.mk.L.filter(function (m) { return m.id !== id; }); redo(R, q); } }
    for (const m of best.parts) { m.id = id; const q = m.q; delete m.q; (q.mk || (q.mk = { L: [], m: null })).L.push(m); redo(R, q); } return best.p.clone();
  }
  function hit(grp, o) {
    const R = prep(grp, o.yaw); if (!R || R.site) return null; const frac = o.frac || 0.05; R.hurt += frac; R.grp.updateMatrixWorld(); const inv = _m2.copy(R.grp.matrixWorld).invert(), at = V(), dir = V(0, -0.3, -1);
    if (o.fromX != null) { dir.set(o.fromX, R.grp.position.y - 4, o.fromZ).applyMatrix4(inv).applyMatrix4(R.F).normalize(); } if (o.x != null) at.set(o.x, o.y, o.z).applyMatrix4(inv).applyMatrix4(R.F); else at.set(dir.x * R.f * 0.6 + sr() * R.f, (R.y0 + R.y1) * 0.45, R.z0 + R.L * (0.2 + 0.6 * rnd()));
    if (o.part) { const e = o.part === "engineL" ? R.eng[0] : o.part === "engineR" ? R.eng[R.eng.length - 1] : null; if (e) at.set(e.x, e.y, e.z - e.r); else if (o.part === "wingL" || o.part === "wingR") at.set((o.part === "wingL" ? 1 : -1) * R.S * (0.16 + 0.22 * rnd()), (R.y0 + R.y1) * 0.45, (R.z0 + R.z1) / 2 + sr() * R.L * 0.08); else if (o.part === "tail" || o.part === "trotor") at.set(sr() * 0.5, R.y1 * 0.7, R.z0 + R.L * 0.1); }
    if (o.x != null && o.fromX == null) dir.copy(at).setZ(0).normalize(); const size = clamp((0.09 + frac * 1.5) * Math.sqrt(R.f / 2), 0.1, 0.95), p = hole(R, at, dir, size, o.x != null); if (frac > 0.16) { hole(R, at, dir, size * 0.5, o.x != null); if (rnd() < 0.4 + frac) crumb(R, p || at, o.vel); } if (p) { R.last = p.clone(); onto(R, p); sparks(p.x, p.y, p.z, frac > 0.16 ? 16 : 6); } return p;
  }

  // ---------------------------------------------------------------- the machine you sit in: what the damage does to it
  function wound(craft, frac, fx, fz) {
    const R = prep(craft.group, craft.modelYawOffset); if (!R || R.site) return null; const W = craft.wnd || (craft.wnd = { eng: R.eng.map(function () { return 1; }), wing: [1, 1], tail: 1, tr: 1, fuel: 0, fire: 0, idle: 0, tubes: [], jolt: 0 });
    let side = rnd() < 0.5 ? 0 : 1, aft = 0.3; if (fx != null) { const h = craft.heading || 0, dx = fx - craft.pos.x, dz = fz - craft.pos.z, l = Math.hypot(dx, dz) || 1, lat = (dx * Math.cos(h) - dz * Math.sin(h)) / l; if (Math.abs(lat) > 0.25) side = lat > 0 ? 0 : 1; aft = clamp(0.5 - (dx * Math.sin(h) + dz * Math.cos(h)) / l * 0.4, 0.1, 0.9); }
    const r = rnd(), k = frac * 2.3; let part; if (R.heli) part = r < 0.34 ? "engine" : r < 0.34 + 0.34 * aft + 0.08 ? "trotor" : "body"; else part = r < 0.42 ? "engine" : r < 0.74 ? "wing" : r < 0.74 + aft * 0.2 ? "tail" : "body";
    if (part === "engine") { const i = W.eng.length > 1 ? side ? W.eng.length - 1 : 0 : 0; W.eng[i] = Math.max(0, W.eng[i] - k); if (W.eng[i] < 0.4 && W.eng[i] > 0 && !W.fire) W.fire = i + 1; part = i ? "engineR" : "engineL"; } else if (part === "wing") { W.wing[side] = Math.max(0, W.wing[side] - k); if (frac > 0.05) W.fuel = Math.max(W.fuel, side + 1); part = side ? "wingR" : "wingL"; } else if (part === "tail") W.tail = Math.max(0, W.tail - k); else if (part === "trotor") W.tr = Math.max(0, W.tr - k * 1.1);
    { const low = craft.hp / craft.maxHp; if (low < 0.5) { let b = 0; for (let i = 1; i < W.eng.length; i++) if (W.eng[i] < W.eng[b]) b = i; if (W.eng[b] > low + 0.2) W.eng[b] = low + 0.2; } }      // (hurt all over is an engine hurt too)
    W.jolt = Math.min(1, W.jolt + frac * 3); const p = hit(craft.group, { frac: frac, fromX: fx, fromZ: fz, part: part, yaw: craft.modelYawOffset, vel: { x: craft.vx, y: craft.vy, z: craft.vz } }); if (p && (part === "wingL" || part === "wingR")) (W.leak || (W.leak = []))[part === "wingL" ? 0 : 1] = R.last; const vel = { x: craft.vx || 0, y: craft.vy || 0, z: craft.vz || 0 };
    // heavy: something goes for good
    if (!craft.onGround && !craft.lost) { if (R.heli) { if (W.tr <= 0 && !W.noTail) { W.noTail = true; if (frac > 0.3 || craft.hp <= 0) { shed(craft.group, "tail", vel, craft.modelYawOffset); craft.lost = { kind: "boom", s: 1, t: 0 }; } else shed(craft.group, "trotor", vel, craft.modelYawOffset); } } else for (let i = 0; i < 2; i++) { if (W.wing[i] <= 0 && (frac > 0.3 || craft.hp <= 0)) { shed(craft.group, i ? "wingR" : "wingL", vel, craft.modelYawOffset); craft.lost = { kind: "wing", s: i ? 1 : -1, t: 0 }; break; } } }
    return { part: part, at: p };
  }
  // it comes apart: he was at the end of it and was hit again
  function breakUp(craft) { const R = prep(craft.group, craft.modelYawOffset); if (!R || craft.lost || craft.onGround) return false; const v = { x: craft.vx || 0, y: craft.vy || 0, z: craft.vz || 0 }, W = craft.wnd; if (R.heli) { shed(craft.group, "tail", v, craft.modelYawOffset); craft.lost = { kind: "boom", s: 1, t: 0 }; } else { const i = W && W.wing[1] < W.wing[0] ? 1 : 0; if (!R.flying && rnd() < 0.3) { shed(craft.group, "tail", v, craft.modelYawOffset); craft.lost = { kind: "tail", s: i ? 1 : -1, t: 0 }; } else { shed(craft.group, i ? "wingR" : "wingL", v, craft.modelYawOffset); craft.lost = { kind: "wing", s: i ? 1 : -1, t: 0 }; } } return true; }
  const OK = { thrust: 1, yaw: 0, roll: 0, auth: 1, shake: 0, spin: 0, alarm: 0, word: "" }, EF = Object.assign({}, OK);
  function enginePos(R, i, out) { const e = R.eng[i]; return onto(R, e.slot ? out.set(e.x, e.y, e.z) : out.set(e.x, e.y + e.r * 0.4, e.z - e.r * 1.5)); }
  // from the flight frame to the world, on the hull as it is banked now
  function onto(R, v) { return v.applyMatrix4(R.Fi).applyMatrix4(R.lean ? R.lean.matrixWorld : R.grp.matrixWorld); }
  function effects(craft, dt) {
    const W = craft.wnd; if (!W) return OK; if (craft.hp <= 0 && !W.over) { W.over = true; W.fire = W.fire || 1; for (let i = 0; i < W.eng.length; i++) W.eng[i] = 0; } const R = REC.get(craft.group), n = W.eng.length, thr = craft.kind === "heli" ? 1 : craft.thr || 0; if (!R) return OK; if (craft.hp >= craft.maxHp) { heal(craft); return OK; }
    let sum = 0, asym = 0; for (let i = 0; i < n; i++) { const p = W.eng[i] <= 0 ? 0 : 0.35 + 0.65 * Math.min(1, W.eng[i] / 0.75); sum += p; asym += (1 - p) * (R.eng[i].x > 0.3 ? 1 : R.eng[i].x < -0.3 ? -1 : 0); }
    // an engine on fire: throttle shut for a few seconds puts it out, and it is dead; else it eats itself and the hull
    if (W.fire) { const i = W.fire - 1; W.idle = thr < 0.12 && craft.kind !== "heli" ? W.idle + dt : 0; W.eng[i] = Math.max(0, W.eng[i] - dt * 0.012); if (W.idle > 4) { W.fire = 0; W.eng[i] = 0; } else if (craft.hp > craft.maxHp * 0.08) craft.hp -= craft.maxHp * 0.0045 * dt; }
    W.jolt *= Math.exp(-1.2 * dt); const w = (1 - W.wing[0]) - (1 - W.wing[1]), hurt = Math.max(1 - W.tail, 1 - Math.min(W.wing[0], W.wing[1])), E = EF;
    E.thrust = sum / n; E.yaw = asym / Math.max(1, n / 2) * (0.03 + 0.09 * thr); E.roll = -asym / Math.max(1, n / 2) * 0.22 * (0.4 + 0.6 * thr) - w * 0.3; E.auth = 1 - 0.5 * hurt; E.shake = clamp(hurt * 0.5 + W.jolt + (W.fire ? 0.2 : 0), 0, 1); E.spin = craft.kind === "heli" ? W.noTail ? 2.6 : W.tr < 0.6 ? (0.6 - W.tr) * 1.1 : 0 : 0;
    E.word = W.word = W.noTail ? "TAIL ROTOR" : W.fire ? "FIRE" : sum < n && Math.min.apply(null, W.eng) <= 0 ? "ENGINE" : W.fuel ? "FUEL" : ""; E.alarm = W.fire || W.noTail || craft.lost ? 2 : E.word ? 1 : 0;
    if (E.alarm && !craft.onGround && (W.al = (W.al || 0) - dt) <= 0) { W.bell = !W.bell; W.al = E.alarm > 1 ? 0.34 : W.bell ? 0.22 : 1.9; if (CBZ.sfx) safe(function () { CBZ.sfx("key", { pitch: W.bell ? 1.25 : 0.95, volume: E.alarm > 1 ? 0.34 : 0.22 }); }); }
    if (E.shake > 0.12 && CBZ.shake && (W.sh = (W.sh || 0) - dt) <= 0 && !craft.onGround) { W.sh = 0.14; safe(function () { CBZ.shake(0.05 + E.shake * 0.12); }); }
    // smoke where the engine is, a white thread of fuel off the wing
    const A = CBZ.airWound, sp = Math.hypot(craft.vx || 0, craft.vy || 0, craft.vz || 0); for (let i = 0; i < n; i++) { const T = W.tubes[i] || (W.tubes[i] = {}); if (W.eng[i] > 0.72 || craft.onGround && !W.fire) { if (T.tube) A.close(T); continue; } const k = W.fire === i + 1 ? 1 : W.eng[i] < 0.4 ? 0.6 : 0.2; enginePos(R, i, _v); if (A && A.trail && sp > 24) A.trail(T, _v.x, _v.y, _v.z, k, dt); else if (CBZ.cityCrashSmoke && (T.pf = (T.pf || 0) - dt) <= 0) { if (T.tube) A.close(T); T.pf = 0.3 - 0.14 * k; safe(function () { CBZ.cityCrashSmoke(_v.x, _v.y, _v.z, { count: 1, scale: 0.5 + k * 0.6, shade: 0.4 - k * 0.32, flame: k === 1 }); }); } }
    if (W.fuel && sp > 24 && A && A.fuel) { { const l = W.leak && W.leak[W.fuel - 1]; if (l) _v.copy(l); else _v.set((W.fuel === 1 ? 1 : -1) * R.S * 0.3, (R.y0 + R.y1) * 0.45, (R.z0 + R.z1) / 2 - R.L * 0.08); onto(R, _v); } A.fuel(W.ft || (W.ft = {}), _v.x, _v.y, _v.z); W.spill = (W.spill || 0) + dt; if (W.spill > 70) { W.fuel = 0; A.close(W.ft); } }
    return E;
  }
  // a dead propeller runs down and stands (after whoever turns them has turned them)
  function stopped(craft, dt) { const W = craft.wnd, R = W && REC.get(craft.group); if (!R || R.heli) return; for (let i = 0; i < W.eng.length && i < R.eng.length; i++) if (W.eng[i] <= 0) { const e = R.eng[i]; e.run = e.run == null ? 1 : Math.max(0, e.run - dt * 0.35); for (const q of e.nodes) { if (q._abq == null) q._abq = q.rotation.z; q._abq += 14 * e.run * dt; q.rotation.z = q._abq; } if (R.rig && R.rig.blur) for (const b of R.rig.blur) if (b.name === "af:blur:" + i) b.visible = false; } else for (const q of R.eng[i].nodes) q._abq = null; }
  function heal(craft) { const W = craft.wnd; if (!W) return; const A = CBZ.airWound; if (A && A.close) { W.tubes.forEach(A.close); if (W.ft) A.close(W.ft); } craft.wnd = null; const R = REC.get(craft.group); if (R) wipe(R); }
  // a wing, the tail, the boom is off and he still sits in it
  function lostStep(craft, dt) {
    const L = craft.lost; L.t += dt; const k = Math.exp(-(L.kind === "boom" ? 0.35 : 0.14) * dt); craft.vx *= k; craft.vz *= k; craft.vy = Math.max(L.kind === "boom" ? -26 : -130, (craft.vy || 0) * k - (L.kind === "boom" ? 7.5 : 9.8) * dt); const h = Math.hypot(craft.vx, craft.vz);
    if (L.kind === "boom") { L.w = (L.w || 0) + (4.6 - (L.w || 0)) * Math.min(1, dt * 0.9); craft.heading += L.w * dt; craft.pitch += (-0.28 + Math.sin(L.t * 2.3) * 0.16 - craft.pitch) * Math.min(1, dt * 2); craft.roll += (Math.sin(L.t * 1.9) * 0.34 - craft.roll) * Math.min(1, dt * 2); }
    else { const want = clamp(Math.atan2(craft.vy, Math.max(4, h)) - (L.kind === "tail" ? 0.25 : 0), -1.35, 1.2); craft.pitch += (want - craft.pitch) * Math.min(1, dt * 0.9); L.w = (L.w || 0) + ((L.kind === "tail" ? 0.7 : 2.7) - (L.w || 0)) * Math.min(1, dt * 1.3); craft.roll += L.s * L.w * dt; if (h > 4) craft.heading = Math.atan2(craft.vx, craft.vz); }
    craft.speed = craft.airspeed = Math.hypot(craft.vx, craft.vy, craft.vz); craft.thr = 0; craft.onGround = false;
  }

  // ---------------------------------------------------------------- the crash
  function judge(o, R) {
    const h = Math.hypot(o.vx || 0, o.vz || 0), s = Math.max(0, -(o.vy || 0)), v = Math.hypot(h, s), a = Math.atan2(s, h || 0.01); if (open(o.x, o.z, (o.y || 0) + 1) && (o.y || 0) < sea(o.x, o.z) + 6) return "water"; if (o.nx || o.nz) return "wall"; if ((o.y || 0) - ground(o.x, o.z, (o.y || 0) + 1) > 14) return "burst";
    if (R.heli) return s > 24 ? "steep" : "flat"; return v < 32 && a < 0.35 && s < 8 ? "belly" : a > 0.6 && v > 38 || v > 190 && a > 0.35 ? "steep" : "flat";
  }
  function crash(grp, o) {
    const R = read(grp, o.yaw); if (!R) return null; if (R.site) return R.site; const A = root(); if (!A || !R.list.length) return null; const kind = o.kind || judge(o, R); freeze(R); const W = worldOf(R);
    const S = R.site = { R: R, kind: kind, x: o.x, y: o.y, z: o.z, t: 0, pieces: [], byPlayer: !!o.byPlayer, fires: 0, scraps: null, fur: null, scorch: null, group: new THREE.Group(), smoke: kind === "ditch" ? 0 : kind === "belly" ? 45 : kind === "water" ? 4 : PHONE ? 200 : 420, sm: 0, v: Math.hypot(o.vx || 0, o.vy || 0, o.vz || 0) }; R.over = true; R.refs = R.refs || 0;
    S.group.name = "aircraft-crash"; S.group.userData.dynamic = true; A.add(S.group); sites.push(S); stats.crashes++; stats.kinds[kind] = (stats.kinds[kind] || 0) + 1; prune();
    // all of it in one body of ours now: whoever flew it may let go of the group in this very step
    for (const q of R.fx) if (q.parent) q.parent.remove(q); const G = new THREE.Group(), cy = (R.y0 + R.y1) / 2, cz = (R.z0 + R.z1) / 2, C = new THREE.Matrix4().makeTranslation(0, -cy, -cz); G.name = "aircraft-piece"; G.userData.dynamic = true;
    const dark = { belly: 0, ditch: 0, water: 0.25, parked: 0.5, burst: 0.5, flat: 0.25, wall: 0.6, steep: 0.75 }[kind] || 0; for (const q of R.list) { if (q.used || !q.o.parent) { q.used = true; continue; } const m = q.o; m.parent.remove(m); m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(C, q.FM); m.matrixWorldNeedsUpdate = true; m.visible = true; G.add(m); }
    if (R.stubs) for (const T of R.stubs) { if (T.parent) T.parent.remove(T); T.children.slice().forEach(function (m) { m.matrixAutoUpdate = false; m.matrix.copy(C); G.add(m); }); }
    new THREE.Matrix4().multiplyMatrices(W, _m.makeTranslation(0, cy, cz)).decompose(G.position, G.quaternion, G.scale); A.add(G); const p = S.whole = body({ g: G, R: R, mask: 511 & ~R.gone, own: [], h: V(Math.min(R.f, R.S * 0.3), Math.max(0.5, (R.y1 - R.y0) / 2 * 0.62), R.L / 2).multiply(G.scale), c: V(0, cy, cz), dark: 0 }); R.refs++; p.site = S; S.pieces.push(p); p.belly = kind === "belly" || kind === "ditch"; if (p.belly) p.h.x = Math.max(p.h.x, R.S * 0.22);
    if (kind === "wall") { const h = Math.hypot(o.vx || 0, o.vz || 0) || 1, small = R.heli || R.L < 13, thr = o.through > 4 ? o.through : 26; S.enter = { x: o.x, z: o.z, dx: (o.vx || -(o.nx || 0)) / (o.vx || o.vz ? h : 1), dz: (o.vz || -(o.nz || 0)) / (o.vx || o.vz ? h : 1), dy: clamp((o.vy || 0) / Math.max(20, S.v), -0.6, 0.3), v0: S.v, v: S.v, s: 0, step: -1, stop: small ? 6 : 12, lam: small ? R.L * (R.heli ? 0.16 : 0.24) : (R.L + thr) * 0.95, through: thr, shut: !!o.shut, house: !!o.house }; p.enter = S.v > 12; }
    const keep = { belly: 1, ditch: 0.8, water: 0.3, parked: 0, burst: 0.9, flat: 0.62, wall: 0, steep: 0.12 }[kind]; p.v.set((o.vx || 0) * keep, kind === "burst" ? o.vy || 0 : kind === "flat" ? Math.min(5, -(o.vy || 0) * 0.12) : 0, (o.vz || 0) * keep); if (kind === "flat") p.w.set(sr() * 0.5, sr() * 0.9, sr() * 0.5); if (kind === "belly") p.w.set(0, sr() * 0.25, 0); if (o.tear) { _v.set(0, -o.tear * 0.9, -o.tear * 1.5).applyQuaternion(G.quaternion); p.w.copy(_v); p.v.y += 2.5; }
    const gy = ground(o.x, o.z, (o.y || 0) + 3); S.gy = gy; if (kind === "water" || kind === "ditch") { p.sink = 0; S.gy = sea(o.x, o.z); if (kind === "water" && !o.splashed && CBZ.waterHit) safe(function () { CBZ.waterHit(o.x, S.gy, o.z, { kind: "vehicle", mass: R.L * R.f * R.f * 55, speed: Math.max(20, S.v), vx: o.vx, vz: o.vz, src: G }); }); }
    if (kind === "steep") { const r = clamp(1.6 + R.L * 0.09 + S.v * 0.014, 2.4, 8.5); if (CBZ.groundCrater && gy - floor(o.x, o.z) < 0.5) S.crater = safe(function () { return CBZ.groundCrater(o.x, o.z, { r: r, power: 3 }); }, null); }
    if (kind !== "water" && kind !== "ditch" && kind !== "burst" && kind !== "wall" && kind !== "belly") scorch(S, o.x, o.z, clamp(R.L * (kind === "steep" ? 0.55 : 0.4), 3, 17), gy);
    if (kind !== "belly" && kind !== "ditch") scraps(S, o, kind === "steep" || kind === "wall" ? 1 : kind === "parked" ? 0.35 : 0.75); S.o = o;
    when(R, function () { if (!p.dead) job(breaks(S, p, dark, o)); }); return S;
  }
  const at0 = function (p, c) { return new THREE.Matrix4().compose(p.g.position, p.g.quaternion, p.g.scale).multiply(_m.makeTranslation(-c.x, -c.y, -c.z)); };
  function* breaks(S, p, dark, o) {
    const R = S.R, k = S.kind, v = S.v, have = p.mask; let left = have; const out = [], take = function (m) { m &= left; if (!m) return; let any = 0; for (let s = 0; s < NSEC; s++) if (m >> s & 1 && R.box[s]) any = 1; if (!any) return; left &= ~m; out.push(m); };
    const fall = k === "steep" || k === "wall" || k === "burst", b = function (s) { return 1 << s; }; if (o.tear) take(b(o.tear > 0 ? WL : WR));
    if (k !== "ditch") { take(b(ROT)); if (k !== "belly" || R.heli) take(b(TROT)); } if (k === "belly" && !R.heli || k === "ditch") { if (v > 48 && R.pods.length && k === "belly") take(b(rnd() < 0.5 ? EL : ER)); if (!out.length) { p.settled = true; return; } }
    else { if (fall || v > 40) { take(b(EL)); take(b(ER)); } if (fall || rnd() < 0.45 + v / 160) take(b(WL)); if (fall || rnd() < 0.45 + v / 160) take(b(WR)); if (k !== "belly" && !R.flying && (fall || k === "parked" || k === "water" || R.L > 13 || v > 34 || R.heli && v > 14)) take(b(TAIL)); if (fall || R.L > 13 && v > 42 && k !== "parked") take(b(NOSE)); }
    take(left); const forms = []; for (const m of out) { const main = m & 1, d = k === "flat" ? main ? 0.5 : m & b(TAIL) ? 0 : 0.25 : k === "steep" ? m & (b(TAIL) | b(WL) | b(WR)) ? 0.5 : 1 : dark; forms.push(yield* form(R, m, d)); }
    if (p.dead || S.freed) { forms.forEach(unform); return; } yield "frame"; if (p.dead || S.freed) { forms.forEach(unform); return; }
    p.g.updateMatrix(); const W = at0(p, p.c), pv = p.v.clone(), pw = p.w.clone(), q = p.g.quaternion.clone(), G = p.g, sunk = p.sink;
    // (the meshes leave the whole one as the pieces ask for them)
    out.forEach(function (m, i) {
      if (!forms[i]) return;
      const main = m & 1, c = mount(R, forms[i], W); if (!c) return; R.refs++; c.site = S; S.pieces.push(c); c.v.copy(pv); c.belly = p.belly && !!main; if (sunk != null) c.sink = 0; if (main) { S.main = c; if (k === "belly") c.w.copy(pw); }
      if (k === "belly" && main || k === "ditch") return; const s = m & (b(WL) | b(EL)) ? 1 : m & (b(WR) | b(ER)) ? -1 : 0, e = clamp(v * 0.07, 1, 9);
      _v.set(s * e * (0.6 + rnd()), 0, m & b(NOSE) ? e * 0.9 : m & b(TAIL) ? -e * 0.9 : 0).applyQuaternion(q); c.v.add(_v); if (m & (b(EL) | b(ER))) { c.v.x *= 1.3; c.v.z *= 1.3; } c.v.y += k === "parked" ? 0 : k === "steep" ? main ? 0 : 5 + rnd() * 7 : (main ? 0.5 : 1.5 + rnd() * 3) * (R.heli ? 0.7 : 1); const sp = clamp(9 / c.h.length(), 0.3, 2.4) * (k === "parked" ? 0.15 : main ? 0.4 : 1); c.w.set(sr() * sp, sr() * sp * 1.4, sr() * sp); if (m & b(ROT)) { c.v.y += 7; c.v.x += sr() * 9; c.v.z += sr() * 9; c.w.set(sr(), 13, sr()); }
      if (k === "burst") { c.burn = 0.8; c.v.x += sr() * 14; c.v.y += sr() * 10; c.v.z += sr() * 14; } else if (rnd() < 0.5) c.burn = 0.6;
      if (k === "wall") { c.burn = 0; c.w.set(0, 0, 0); if (S.enter.v > 0) { c.enter = true; c.exits = !!(m & (b(EL) | b(ER))) && S.enter.v0 > 70 && !S.enter.shut && S.enter.through < 72 && (rnd() < 0.6 || !!(m & b(EL))); } else { c.v.set(-S.enter.dx * (0.6 + rnd() * 2) + sr(), -0.5, -S.enter.dz * (0.6 + rnd() * 2) + sr()); c.burn = 0.6; } }
      if (k === "steep" && m & (1 | b(NOSE))) { c.g.scale.z *= 0.52; c.g.scale.x *= 1.12; c.h.z *= 0.52; c.sunk = c.h.y * 0.35; }
    });
    G.children.slice().forEach(function (m) { if (m.name === "torn") m.geometry.dispose(); }); free(p); S.whole = null;
    if (!S.main || S.main.dead) S.main = S.pieces[0] || null; if (k === "wall") S.main = null; if (R.idx) { R.idx.forEach(drop); R.idx = null; }
  }

  // ---------------------------------------------------------------- what lies round it
  function scraps(S, o, k) {
    mats(); const n = Math.round(CAP.scraps * k), R = S.R, pal = []; for (const q of R.list) { const c = q.o.material && q.o.material.color; if (c && pal.length < 6 && q.tris > 100) pal.push([c.r, c.g, c.b]); } if (!pal.length) pal.push([0.5, 0.5, 0.52]); const pos = new Float32Array(n * 36), nor = new Float32Array(n * 36), col = new Float32Array(n * 36), L = [], h = Math.hypot(o.vx || 0, o.vz || 0) || 1, dx = (o.vx || 0) / h, dz = (o.vz || 0) / h, sz = clamp(R.L * 0.03, 0.22, 0.85);
    const E = S.enter; if (E) pal.push([0.78, 0.8, 0.82], [0.6, 0.62, 0.64], [0.8, 0.84, 0.86]);      // (out of a tower: its panels and sheets of glass, seen from streets away)
    for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, e = 4 + rnd() * 12, f = E ? 0 : h * (0.1 + rnd() * 0.5); L.push({ x: o.x + sr() * R.f, y: Math.max(o.y || 0, S.gy) + 0.6, z: o.z + sr() * R.f, vx: dx * f + Math.cos(a) * e * 0.6 + (S.kind === "wall" ? (o.nx || 0) * 8 : 0), vy: 3 + rnd() * 11, vz: dz * f + Math.sin(a) * e * 0.6 + (S.kind === "wall" ? (o.nz || 0) * 8 : 0), a: rnd() * 6, b: rnd() * 6, wa: sr() * 11, wb: sr() * 9, w: sz * (0.35 + rnd()), l: sz * (0.5 + rnd() * 1.3), k: sr() * 0.35, vt: 7 + rnd() * rnd() * 30, gt: 0, g: S.gy, on: false }); const c = pal[rnd() * pal.length | 0], d = rnd() < 0.45 ? 0.12 : 0.35 + rnd() * 0.5; for (let j = 0; j < 12; j++) { col[i * 36 + j * 3] = c[0] * d + 0.02; col[i * 36 + j * 3 + 1] = c[1] * d + 0.02; col[i * 36 + j * 3 + 2] = c[2] * d + 0.02; } }
    if (E) for (let i = 0; i < n; i++) {
      const s = L[i], back = i % 5 < 2 && E.v0 > 60 && !E.shut && E.through < 72, lat = sr() * R.S * (back ? 0.3 : 0.46), t = back ? E.through + 1 : -1, w = back ? 1 : -1; s.x = E.x + E.dx * t - E.dz * lat; s.z = E.z + E.dz * t + E.dx * lat; s.y = (o.y || 0) + sr() * 5; s.vx = E.dx * w * (4 + rnd() * (back ? 26 : 14)) + sr() * 5; s.vz = E.dz * w * (4 + rnd() * (back ? 26 : 14)) + sr() * 5; s.vy = sr() * 5 + 2; s.wait = (back ? E.through / (E.v0 * 0.6) : 0.12) + rnd() * rnd() * 2.6; const big = R.L > 13 ? 1.5 : 0.7; s.w *= big; s.l *= big; s.g = S.gy; }
    const g = flat(pos, nor, col, 3), M = new THREE.Mesh(g, CUT); M.frustumCulled = false; M.name = "aircraft-scraps"; S.group.add(M); S.scraps = { m: M, L: L, live: n }; stepScraps(S, 0);
  }
  const TRI = [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2], _c = [V(), V(), V(), V()], _e = new THREE.Euler();
  function stepScraps(S, dt) {
    const Q = S.scraps; if (!Q || !Q.live) return; const P = Q.m.geometry.attributes.position.array, N = Q.m.geometry.attributes.normal.array;
    for (let i = 0; i < Q.L.length; i++) { const s = Q.L[i]; if (s.on) continue; if (s.wait > 0) { s.wait -= dt; continue; } if (dt) { const q0 = Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz), d = 1 / (1 + 9.8 * q0 / (s.vt * s.vt) * dt); s.vy = (s.vy - 9.8 * dt) * d; s.vx = s.vx * d + (s.vt < 14 ? Math.sin(s.a * 1.7 + i) * 3.2 * dt : 0); s.vz = s.vz * d + (s.vt < 14 ? Math.cos(s.b * 1.3 + i) * 3.2 * dt : 0); s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.a += s.wa * dt; s.b += s.wb * dt; if ((s.gt -= dt) <= 0) { s.gt = s.y - s.g > 14 ? 0.35 : 0.05; s.g = wet(s.x, s.z) ? -1e9 : ground(s.x, s.z, s.y + 1); } const g = s.g; if (s.y < g + 0.06 && s.vy < 0) { s.y = g + 0.06; if (s.vy < -4) { s.vy *= -0.25; s.wa *= 0.5; s.vx *= 0.5; s.vz *= 0.5; } else { s.on = true; s.a = sr() * 0.25; Q.live--; } } else if (g === -1e9 && s.y < sea(s.x, s.z) - 0.3) { s.on = true; s.w = 0; s.l = 0; Q.live--; } }
      _e.set(s.a, s.b, 0, "YXZ"); _q.setFromEuler(_e); _c[0].set(-s.w, s.k * s.w, -s.l); _c[1].set(s.w, 0, -s.l * 0.7); _c[2].set(s.w * 0.8, s.k * s.w, s.l); _c[3].set(-s.w * 0.6, 0, s.l * 0.8); for (let j = 0; j < 4; j++) { _c[j].applyQuaternion(_q); _c[j].x += s.x; _c[j].y += s.y; _c[j].z += s.z; }
      for (let t = 0; t < 4; t++) { const a = _c[TRI[t * 3]], b = _c[TRI[t * 3 + 1]], c = _c[TRI[t * 3 + 2]]; _v.subVectors(b, a).cross(_u.subVectors(c, a)).normalize(); for (let j = 0; j < 3; j++) { const p = _c[TRI[t * 3 + j]], o = i * 36 + t * 9 + j * 3; P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.z; N[o] = _v.x; N[o + 1] = _v.y; N[o + 2] = _v.z; } } }
    Q.m.geometry.attributes.position.needsUpdate = true; Q.m.geometry.attributes.normal.needsUpdate = true;
  }
  function scorch(S, x, z, r, gy) {                         // burnt ground under it, following the land
    mats(); const n = 22, ring = 4, pos = [], col = [], P = [], h = function (a, q) { const w = q * r * (1 + 0.16 * Math.sin(a * 3 + x) + 0.11 * Math.sin(a * 7 + z)), X = x + Math.cos(a) * w, Z = z + Math.sin(a) * w, g = ground(X, Z, gy + 1.5); return [X, (Math.abs(g - gy) < 3 ? g : gy) + 0.045, Z, q >= 1 ? 0 : 0.86 * (1 - q * q * 0.55)]; };
    for (let j = 0; j <= ring; j++) { P[j] = []; for (let i = 0; i <= n; i++) P[j].push(h((i % n) / n * 6.2832, j / ring)); } const put = function (p) { pos.push(p[0], p[1], p[2]); col.push(0.022, 0.019, 0.017, p[3]); }; for (let j = 0; j < ring; j++) for (let i = 0; i < n; i++) { put(P[j][i]); put(P[j + 1][i + 1]); put(P[j + 1][i]); if (j) { put(P[j][i]); put(P[j][i + 1]); put(P[j + 1][i + 1]); } }
    const nr = new Float32Array(pos.length); for (let i = 1; i < nr.length; i += 3) nr[i] = 1; S.scorch = new THREE.Mesh(flat(new Float32Array(pos), nr, new Float32Array(col), 4), MARK); S.scorch.name = "aircraft-scorch"; S.group.add(S.scorch);
  }
  const FN = 44;
  function furrow(S, x, z, w, gy) {                         // the way it slid, torn open behind it
    let F = S.fur; if (!F) { mats(); const g = flat(new Float32Array(FN * 18), new Float32Array(FN * 18).fill(0), new Float32Array(FN * 24), 4); for (let i = 1; i < FN * 18; i += 3) g.attributes.normal.array[i] = 1; F = S.fur = { m: new THREE.Mesh(g, MARK), n: 0, x: x, z: z, l: null, step: 2.2 }; F.m.frustumCulled = false; F.m.name = "aircraft-furrow"; g.setDrawRange(0, 0); S.group.add(F.m); }
    const dx = x - F.x, dz = z - F.z, d = Math.hypot(dx, dz); if (d < F.step || F.n >= FN) return; const nx = -dz / d * w, nz = dx / d * w, y = function (X, Z) { const g = ground(X, Z, gy + 1); return (Math.abs(g - gy) < 2 ? g : gy) + 0.05; }, r = 0.75 + 0.25 * rnd(), c = [[x - nx * r, 0, z - nz * r], [x + nx * r, 0, z + nz * r]]; c[0][1] = y(c[0][0], c[0][2]); c[1][1] = y(c[1][0], c[1][2]);
    const l = F.l || [[F.x - nx, y(F.x - nx, F.z - nz), F.z - nz], [F.x + nx, y(F.x + nx, F.z + nz), F.z + nz]], P = F.m.geometry.attributes.position.array, C = F.m.geometry.attributes.color.array; [l[0], c[1], l[1], l[0], c[0], c[1]].forEach(function (p, i) { const o = F.n * 18 + i * 3, q = F.n * 24 + i * 4; P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2]; C[q] = 0.075; C[q + 1] = 0.055; C[q + 2] = 0.04; C[q + 3] = 0.82; }); F.l = c; F.x = x; F.z = z; F.n++; if (F.n > 20) F.step = 4.5; F.m.geometry.setDrawRange(0, F.n * 6); F.m.geometry.attributes.position.needsUpdate = true; F.m.geometry.attributes.color.needsUpdate = true;
  }
  /* WHAT LIES STILL IS A FEW MESHES (as city/parkpack.js does for what stands): all its pieces out of one buffer a
     material, a spoonful a frame, one material's own meshes going in the very frame its buffer comes. What is burnt
     black, and what is only a bracket or a rim, has its colour in its corners and is one mesh together; the same corners
     in the same places, so nothing is seen of it. The pieces keep their boxes to walk into; the machine's own points go. */
  const PK = PHONE ? 260 : 520;
  function* pack(S) {
    const all = [], sum = new Map(), O = new THREE.Vector3(S.x, S.gy || 0, S.z), inv = new THREE.Matrix4().makeTranslation(-O.x, -O.y, -O.z); let far = 1, left = false;
    for (const p of S.pieces) { p.g.updateMatrixWorld(true); const b = p.g.position; far = Math.max(far, Math.hypot(b.x - O.x, b.y - O.y, b.z - O.z) + p.h.length() * 1.6 + 3); p.g.traverse(function (m) { if (!m.isMesh) return; const a = m.geometry && m.geometry.attributes; if (Array.isArray(m.material) || m.material === MARK || !a || !a.position || !a.position.array || !a.position.array.length || !a.normal) { left = true; return; } const n = (m.geometry.index ? m.geometry.index.count : a.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); all.push(m); sum.set(m.material, (sum.get(m.material) || 0) + n); }); yield; }
    const sets = new Map(); mats(); for (const m of all) { const t = m.material, flat = t !== CUT && !t.map && !t.transparent && !t.alphaTest && t.color && !(t.emissive && t.emissive.r + t.emissive.g + t.emissive.b > 0.02) && (t._abSoot >= 3 || sum.get(t) < 420), key = flat ? CUT : t; let q = sets.get(key); if (!q) sets.set(key, q = { mat: key, L: [], n: 0, v: 0, cast: false, order: m.renderOrder }); const c = m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count, k = m.isInstancedMesh ? m.count : 1; q.L.push({ m: m, c: c, k: k, col: flat ? t.color : null }); q.n += c * k; q.v += Math.min(c, m.geometry.attributes.position.count) * k; q.cast = q.cast || m.castShadow; }
    yield; const X = new THREE.Matrix4(), I = new THREE.Matrix4(), N = new THREE.Matrix3(), q = V(), size = far;
    for (const T of sets.values()) {
      const P = new Int16Array(T.v * 4), Q = new Int8Array(T.v * 4), hue = T.mat === CUT || T.mat.vertexColors, K = hue ? new Uint16Array(T.v * 4) : null, U = T.mat.map ? new Float32Array(T.v * 2) : null, ix = T.v > 65535 ? new Uint32Array(T.n) : new Uint16Array(T.n), box = new THREE.Box3(); let v = 0, o = 0, since = 0; yield;
      for (const J of T.L) for (let w = 0; w < J.k; w++) {
        const g = J.m.geometry, A = g.attributes, src = g.index ? g.index.array : null, map = new Int32Array(A.position.count), p = A.position, r = A.normal, c = A.color, u = A.uv, C = J.col; X.copy(J.m.matrixWorld); if (J.m.isInstancedMesh) { J.m.getMatrixAt(w, I); X.multiply(I); } X.premultiply(inv); const det = X.determinant(); if (Math.abs(det) < 1e-9) continue; N.getNormalMatrix(X); if (A.position.count > 9000) yield;
        for (let i = 0; i < J.c; i++) {
          const j = det < 0 ? i - i % 3 + 2 - i % 3 : i, a = src ? src[j] : j; let k = map[a] - 1;
          if (k < 0) { k = v++; map[a] = v; q.fromBufferAttribute(p, a).applyMatrix4(X); box.expandByPoint(q); P[k * 4] = Math.round(q.x / size * 32767); P[k * 4 + 1] = Math.round(q.y / size * 32767); P[k * 4 + 2] = Math.round(q.z / size * 32767); q.fromBufferAttribute(r, a).applyMatrix3(N).normalize(); Q[k * 4] = Math.round(q.x * 127); Q[k * 4 + 1] = Math.round(q.y * 127); Q[k * 4 + 2] = Math.round(q.z * 127); if (K) { K[k * 4] = Math.min(65535, (C ? C.r : 1) * (c ? c.getX(a) : 1) * 65535); K[k * 4 + 1] = Math.min(65535, (C ? C.g : 1) * (c ? c.getY(a) : 1) * 65535); K[k * 4 + 2] = Math.min(65535, (C ? C.b : 1) * (c ? c.getZ(a) : 1) * 65535); } if (U && u) { U[k * 2] = u.getX(a); U[k * 2 + 1] = u.getY(a); } since += 3; }
          ix[o++] = k; if (++since >= PK * 4) { since = 0; yield; if (S.freed) return; }
        }
      }
      if (S.freed) return; if (!o) continue; const G = new THREE.BufferGeometry(), cut = function (a, z) { return a.length > v * z * 1.15 ? a.slice(0, v * z) : a.subarray(0, v * z); }; G.setAttribute("position", new THREE.BufferAttribute(cut(P, 4), 4, true)); G.setAttribute("normal", new THREE.BufferAttribute(cut(Q, 4), 4, true)); if (K) G.setAttribute("color", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(cut(K, 4), 4), 3, 0, true)); if (U) G.setAttribute("uv", new THREE.BufferAttribute(cut(U, 2), 2));
      G.setIndex(new THREE.BufferAttribute(o < T.n ? ix.slice(0, o) : ix, 1)); box.min.divideScalar(size); box.max.divideScalar(size); G.boundingBox = box; G.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); yield; if (S.freed) { G.dispose(); return; }
      const M = new THREE.Mesh(G, T.mat); M.name = "aircraft-wreck"; M.position.copy(O); M.scale.setScalar(size); M.castShadow = T.cast && !T.mat.transparent; M.receiveShadow = true; M.renderOrder = T.order; S.group.add(M); for (const J of T.L) { if (J.m.parent) J.m.parent.remove(J.m); if (J.m.name === "torn" || J.m.name === "aircraft-mark") J.m.geometry.dispose(); } yield "frame"; if (S.freed) return;
    }
    S.packed = sets.size; if (left) return; for (const p of S.pieces) { p.own.forEach(drop); p.own = []; if (!p.loose) { p.loose = true; S.R.refs--; } } release(S.R);
  }
  function stepSite(S, dt) {
    S.t += dt; stepScraps(S, dt); const M = S.whole || S.main; if (S.carry && M && !M.dead && !S.still && S.carry.parent) { _m2.multiplyMatrices(at0(M, M.c), S.R.F).decompose(S.carry.position, S.carry.quaternion, S.carry.scale); } S.still = !!(M && (M.rest || M.dead)) || !M; if (!S.packing && S.t > 5 && S.still && (S.kind !== "belly" || S.t > 12) && !work.length && S.pieces.length && S.pieces.every(function (p) { return p.rest; })) { S.packing = true; job(pack(S)); } if (!M || S.t > S.smoke + 6) return; const p = M.g.position, wetp = M.sink != null; if (wetp && p.y < sea(p.x, p.z) - 0.8) { S.smoke = 0; return; }
    if (S.still && !S.fires && S.kind !== "belly" && !wetp) { S.fires = 1; if (CBZ.blastFire) { const g = ground(p.x, p.z, p.y + 1), z = clamp(S.R.L * 0.075, 0.9, 3.2); safe(function () { CBZ.blastFire(p.x, g + 0.4, p.z, S.smoke * 0.75, z); }); if (!PHONE) { const q = S.pieces.find(function (c) { return c !== M && c.rest && c.h.length() > 1.5; }); if (q) safe(function () { CBZ.blastFire(q.g.position.x, q.g.position.y, q.g.position.z, S.smoke * 0.5, z * 0.6); }); } } }
    if (S.enter && S.enter.house) return;      // (it is inside: what burns now is the house)
    const AFi = CBZ.airFire, stand = AFi && S.kind !== "belly" && !wetp && far(p) < 3500 && S.still ? AFi.column(S, p.x, p.y + 1.5, p.z, clamp(S.R.L / 15, 0.4, 2.6) * clamp((S.smoke - S.t) / 25, 0, 1)) : false;
    if ((S.sm -= dt) <= 0 && CBZ.cityCrashSmoke) { const old = clamp((S.t - S.smoke * 0.7) / (S.smoke * 0.3 + 1), 0, 1), big = S.kind !== "belly" && !wetp; S.sm = (S.still ? 0.62 : 0.16) * (1 + old * 1.5); safe(function () { CBZ.cityCrashSmoke(p.x + (stand ? sr() * S.R.f : 0), p.y + M.h.y * 0.4, p.z + (stand ? sr() * S.R.f : 0), { count: stand ? 0 : big && !PHONE && S.still ? 2 : 1, scale: big ? clamp(1.1 + S.R.L * 0.03, 1.2, 2.2) * (1 - old * 0.4) : 0.9, shade: big ? 0.05 + old * 0.3 : 0.3, column: big && S.still && !stand, flame: big && (!S.still || stand) }); }); }
  }
  function freeSite(S) { S.pieces.slice().forEach(free); S.pieces.length = 0; if (S.group.parent) S.group.parent.remove(S.group); S.group.children.forEach(function (m) { m.geometry.dispose(); }); const i = sites.indexOf(S); if (i >= 0) sites.splice(i, 1); S.freed = true; if (CBZ.airFire) CBZ.airFire.column(S, 0, 0, 0, 0); S.R.over = true; release(S.R); }
  function prune() { while (sites.length > CAP.sites) { let best = null, bd = -1; for (const S of sites) { if (S === sites[sites.length - 1]) continue; const q = S.main && !S.main.dead ? S.main.g.position : S, d = far(q) + (seen(q, S.R.L) ? 0 : 2000) + (S.t < 20 ? -1500 : 0); if (d > bd) { bd = d; best = S; } } if (!best || seen(best.main && !best.main.dead ? best.main.g.position : best, best.R.L) && bd < 1200 && sites.length <= CAP.sites + 2) break; freeSite(best); } }

  // ---------------------------------------------------------------- each step
  let pt = 0;
  function tick(dt) {
    if (work.length) stepWork(CAP.ms); if (!pieces.length && !sites.length) return; dt = Math.min(dt || 0, 0.05); for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i]) stepPiece(pieces[i], dt); for (let i = sites.length - 1; i >= 0; i--) stepSite(sites[i], dt);
    if ((pt += dt) > 2) { pt = 0; if (sites.length > CAP.sites) prune(); for (let i = pieces.length - 1; i >= 0; i--) { const p = pieces[i]; if (p && !p.site && p.rest && p.t > 240 && !seen(p.g.position, 8) && far(p.g.position) > 300) free(p); } }
  }
  function reset() { if (CBZ.airFire) CBZ.airFire.reset(); while (sites.length) freeSite(sites[0]); while (pieces.length) free(pieces[0]); work.length = 0; SOOT.forEach(function (r) { r.forEach(function (m) { m.dispose(); }); }); SOOT.clear(); }
  if (CBZ.onUpdate) {
    CBZ.onUpdate(33.7, tick);
    // (a new run has no old wreck in it: the reset the glass and the ruins hang on)
    CBZ.onUpdate(0.022, function () { const f = CBZ.cityGlassReset; if (typeof f !== "function" || f._airBreakWrapped) return; const w = function () { safe(reset); return f.apply(this, arguments); }; for (const k in f) if (k.endsWith("Wrapped")) w[k] = f[k]; w._airBreakWrapped = true; CBZ.cityGlassReset = w; });
  }
  CBZ.airBreak = {
    prep: prep, hit: hit, wound: wound, effects: effects, stopped: stopped, word: function (c) { return c.lost ? "" : c.wnd && c.wnd.word || ""; }, heal: heal, breakUp: breakUp, lostStep: lostStep, shed: shed, crash: crash, reset: reset, tick: tick, CAP: CAP, debug: false,
    // which part of it is at this point (world)
    sectionAt: function (grp, at, yaw) { const R = read(grp, yaw); if (!R) return "wingL"; grp.updateMatrixWorld(true); const v = V(at.x, at.y, at.z).applyMatrix4(_m2.copy(grp.matrixWorld).invert()).applyMatrix4(R.F), s = secAt(R, v.x, v.y, v.z); return s === WL || s === EL ? "wingL" : s === WR || s === ER ? "wingR" : s === TAIL ? "tail" : R.heli ? "tail" : v.z < (R.z0 + R.z1) / 2 && !R.flying ? "tail" : v.x >= 0 ? "wingL" : "wingR"; },
    owns: function (grp) { const R = grp && REC.get(grp); return !!(R && R.site); }, site: function (grp) { const R = grp && REC.get(grp); return R && R.site || null; },
    take: function (grp, x, y, z, o) { return crash(grp, Object.assign({ x: x, y: y, z: z, vx: 0, vy: -16, vz: 0 }, o || {})); },
    sites: function () { return sites; }, pieces: function () { return pieces; }, record: function (g) { return REC.get(g); },
    // the nearest wreck, for whoever asks where something came down
    stats: function () { return { cutting: work.length, cuts: stats.cuts, pieces: pieces.length, sites: sites.map(function (S) { return { kind: S.kind, t: Math.round(S.t), pieces: S.pieces.length, x: Math.round(S.x), z: Math.round(S.z), still: !!S.still }; }), made: stats.made, freed: stats.freed, crashes: stats.crashes, kinds: stats.kinds }; },
  };
})();
