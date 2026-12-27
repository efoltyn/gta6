/* ============================================================
   city/carplates.js — ARMOUR: STEEL PLATE BOLTED TO A CAR, PIECE BY PIECE.

   OWNER (chop shop): "full armor ... all physical assets logic and see how each
   of these ideas combines".

   WHAT IT WAS. One number: every hit on the car halved, or cut to a fifth,
   from anywhere, for ever. It weighed nothing, could not be shot off, and the
   man at the wheel was hit through it as if it were not there.

   WHAT IT IS. A plate over each door, a slotted plate over each window, one on
   the hood, a shutter over the windscreen, one behind the back seats. Each is a
   thing with a place, a weight and what it has left (car.mods.plates, 0..1):
     a round that strikes a plate is the plate's (crashphys.js plateHit): it
     stops what it is thick enough for, lets a share of anything heavier
     through, and wears; when nothing is left it falls off and lies in the road
     a round at the driver comes in from somewhere: the plate on that side, door
     or window by turns, has it first. No plate there, no help
     weight is weight: car.loadKg, so it pulls away slower and stops later
     (crashphys.js drive), and hits harder
     a plated side folds less, and a hard enough hit tears the plates off it
     a door that goes, a hood that goes, takes its plate along
   It swings with its door and stands up with the hood.

   car.mods.armor stays the grade ("light" 6 mm, "heavy" 12 mm) while any plate
   is on: garages, the net and the police read it.

   PUBLIC  CBZ.carPlates = {
     ids(car, place)          what could be plated: "side" | "front" | "rear" | all
     fit(car, id, grade)  off(car, id) -> what it had left | null
     fitAll(car, grade)       a whole set (old saves, the net)
     dress(car)               draw what is on (city/modshop.js applyMods)
     cover(car, face)         0..1, how much steel is on that side
     bent(car, face, depth)   a crash folded that side
     shot(car, id, dmg, cal, point) -> the share that goes through
     at(car, point) -> id | null      behind(car, x, z) -> id | null
     kg(car)  piece(car, id, grade) -> Object3D
   }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.crashPhys || !CBZ.crashPhys.STEEL || !CBZ.carMods) return;
  const CP = CBZ.crashPhys, STEEL = CP.STEEL, V3 = THREE.Vector3, _v = new V3(), _w = new V3(), _m = new THREE.Matrix4(), ARC = 1.15;
  const bodyOf = (c) => (c.group && c.group.userData && c.group.userData.carVisual) || c.group;
  const doorsOf = (c) => (CBZ.carDoors && c.group && CBZ.carDoors(bodyOf(c))) || [];
  const list = [];                                                         // cars that wear any: all this file ever looks at

  // ---- WHERE THEY GO ------------------------------------------------------------
  function ids(car, place) {
    const L = [];
    if (!place || place === "side") { const D = doorsOf(car); for (const d of D) L.push("door:" + d.id, "glass:" + d.id); if (!D.length) L.push("door:FL", "glass:FL", "door:FR", "glass:FR"); }
    if (!place || place === "front") { if (CBZ.carHoodSpec && CBZ.carHoodSpec(car)) L.push("hood"); L.push("screen"); }
    if (!place || place === "rear") L.push("rear");
    return L;
  }
  const spec = (car, id) => { const q = id.split(":")[1], f = CBZ.carMods.fitOf(car); return doorsOf(car).find((d) => d.id === q) || { id: q, side: q[1] === "L" ? 1 : -1, row: q[0] === "F" ? 0 : 1, z0: f.cowl - 1.15, z1: f.cowl - 0.1, hx: (q[1] === "L" ? 1 : -1) * f.hw, hz: f.cowl - 0.1, y0: f.base, belt: f.belt, y1: f.roof - 0.12 }; };
  // each plate as a box in the car's own frame: what a round is asked against, and what it weighs
  function box(car, id) {
    const f = CBZ.carMods.fitOf(car), k = id.split(":")[0];
    if (k === "door" || k === "glass") { const d = spec(car, id), a = k === "door" ? d.y0 + 0.05 : d.belt + 0.01, b = k === "door" ? d.belt - 0.01 : d.y1; return { x0: Math.min(d.side * (f.hw + 0.12), d.side * (f.roofW / 2 - 0.12)), x1: Math.max(d.side * (f.hw + 0.12), d.side * (f.roofW / 2 - 0.12)), y0: a, y1: b, z0: d.z0, z1: d.z1, m2: (b - a) * (d.z1 - d.z0) * 0.9 }; }
    if (k === "hood") return { x0: -f.hw * 0.8, x1: f.hw * 0.8, y0: f.noseTop - 0.12, y1: f.belt + 0.22, z0: f.cowl, z1: f.front - 0.15, m2: f.hw * 1.6 * (f.front - 0.15 - f.cowl) * 0.8 };
    const h = f.roof - f.belt;
    if (k === "screen") return { x0: -f.roofW / 2 - 0.1, x1: f.roofW / 2 + 0.1, y0: f.belt + 0.01, y1: f.roof + 0.05, z0: Math.min(f.cowl, f.roofF) - 0.05, z1: Math.max(f.cowl, f.roofF) + 0.12, m2: f.roofW * Math.hypot(h, f.cowl - f.roofF) * 0.8 };
    if (boxy(f)) return { x0: -f.roofW / 2, x1: f.roofW / 2, y0: f.belt, y1: f.roof - 0.1, z0: f.rear - 0.12, z1: f.rear + 0.1, m2: f.roofW * (f.roof - f.belt) * 0.85 };
    return { x0: -f.roofW / 2 - 0.05, x1: f.roofW / 2 + 0.05, y0: f.belt - 0.1, y1: f.roof + 0.05, z0: Math.min(f.deck, f.roofR) - 0.14, z1: Math.max(f.deck, f.roofR) + 0.06, m2: f.roofW * Math.hypot(h, f.roofR - f.deck) * 0.85 };
  }
  const boxy = (f) => f.roof - f.yDeck < 0.25;                              // a van, a box: its back is a wall, not a window over a boot
  const kgOf = (car, id, grade) => box(car, id).m2 * (STEEL[grade] || STEEL.light).kg * (id === "hood" ? 0.7 : 1);

  // ---- ON AND OFF -----------------------------------------------------------------
  function weigh(car) {
    let kg = 0; const P = car.mods && car.mods.plates; if (P) for (const id in P) kg += kgOf(car, id, P[id].g);
    car.loadKg = Math.max(0, (car.loadKg || 0) - (car._plateKg || 0) + kg); car._plateKg = kg; return kg;
  }
  const grade = (car) => { const P = car.mods && car.mods.plates; let g = null; if (P) for (const id in P) if (!g || P[id].g === "heavy") g = P[id].g; return g; };
  function settle(car) { const g = grade(car), m = car.mods; if (g) m.armor = g; else if (m) { delete m.armor; delete m.plates; } weigh(car); const i = list.indexOf(car); if (g && i < 0) list.push(car); if (!g && i >= 0) list.splice(i, 1); }
  function fit(car, id, g) { const m = car.mods || (car.mods = {}), P = m.plates || (m.plates = {}); P[id] = { g: STEEL[g] ? g : "light", hp: 1 }; settle(car); draw(car, id); return P[id]; }
  function off(car, id) { const P = car.mods && car.mods.plates, p = P && P[id]; if (!p) return null; delete P[id]; undraw(car, id); settle(car); return p; }
  function fitAll(car, g) { const m = car.mods || (car.mods = {}); m.plates = {}; for (const id of ids(car)) m.plates[id] = { g: STEEL[g] ? g : "light", hp: 1 }; settle(car); for (const id in m.plates) draw(car, id); }

  // ---- WHAT A ROUND MEETS ---------------------------------------------------------
  const local = (car, p, out) => { const b = bodyOf(car); b.updateWorldMatrix(true, false); return out.set(p.x, p.y || 0, p.z).applyMatrix4(_m.copy(b.matrixWorld).invert()); };
  function at(car, p) {
    const P = car.mods && car.mods.plates; if (!P) return null; local(car, p, _v); let best = null, bd = 9;
    for (const id in P) { const b = box(car, id), g = 0.07; if (_v.x < b.x0 - g || _v.x > b.x1 + g || _v.y < b.y0 - g || _v.y > b.y1 + g || _v.z < b.z0 - g || _v.z > b.z1 + g) continue; const d = Math.abs(_v.x - (b.x0 + b.x1) / 2) + Math.abs(_v.y - (b.y0 + b.y1) / 2) + Math.abs(_v.z - (b.z0 + b.z1) / 2); if (d < bd) { bd = d; best = id; } }
    return best;
  }
  /* A round comes in at the driver from (x, z). From the side it is door or window,
     from in front windscreen or hood and engine, three to two (that is where he
     sits up out of the metal); from behind the one plate at his back. */
  function where(car, x, z) {
    const h = car.heading || 0, dx = x - car.pos.x, dz = z - car.pos.z, lx = Math.cos(h) * dx - Math.sin(h) * dz, lz = Math.sin(h) * dx + Math.cos(h) * dz, D = CBZ.carMods.fitOf(car), n = car._plateN = (car._plateN | 0) + 1, high = n % 5 < 3;
    if (Math.abs(lx) * D.hl > Math.abs(lz) * D.hw * 1.15) return (high ? "glass:" : "door:") + (lx > 0 ? "FL" : "FR");
    return lz > 0 ? (high ? "screen" : "hood") : "rear";
  }
  function behind(car, x, z) { const id = where(car, x, z), P = car.mods && car.mods.plates; return P && P[id] ? id : null; }
  // -> the share that goes through
  const _o = {};
  function shot(car, id, dmg, cal, point) {
    const P = car.mods && car.mods.plates, p = P && P[id]; if (!p) return 1; const S = STEEL[p.g];
    CP.plateHit(p.g, p.hp * S.hp, dmg, cal, _o); const pass = _o.pass; p.hp = _o.left / S.hp;
    const q = point || centre(car, id, _w); if (CBZ.bulletImpact) CBZ.bulletImpact(q, outward(car, id), { kind: "spark", power: 0.7 + cal * 0.5 }); if (CBZ.sfx) CBZ.sfx("armor_hit", { volume: 0.5, pitch: p.g === "heavy" ? 0.85 : 1.1 });
    if (p.hp <= 0) shed(car, id); else if (p.hp < 0.35) hang(car, id);
    return pass;
  }
  function centre(car, id, out) { const b = box(car, id); return bodyOf(car).localToWorld(out.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)); }
  function outward(car, id) { const h = car.heading || 0, k = id.split(":")[0], s = Math.sin(h), c = Math.cos(h); if (k === "door" || k === "glass") { const d = id[id.length - 1] === "L" ? 1 : -1; return { x: c * d, y: 0.1, z: -s * d }; } const f = k === "rear" ? -1 : 1; return { x: s * f, y: k === "hood" ? 1 : 0.4, z: c * f }; }
  // off, and into the road (systems/debris.js)
  function shed(car, id, vy) {
    const g = car._plateG && car._plateG[id], P = car.mods && car.mods.plates; if (!P || !P[id]) return;
    if (g && g.parent && CBZ.debris && CBZ.debris.adopt) { try { g.updateWorldMatrix(true, true); const n = outward(car, id); CBZ.debris.adopt(g, { whole: "all", kind: "metal", owner: "wreck", velocity: new V3((car.vx || 0) * 0.6 + n.x * 1.3, vy || 0.9, (car.vz || 0) * 0.6 + n.z * 1.3), angular: new V3(n.z * 2, 0.6, -n.x * 2) }); } catch (e) {} }
    off(car, id); if (CBZ.sfx) CBZ.sfx("armor_hit", { volume: 0.8, pitch: 0.6 });
  }
  const FACE = { left: ["door:FL", "glass:FL", "door:RL", "glass:RL"], right: ["door:FR", "glass:FR", "door:RR", "glass:RR"], front: ["hood", "screen"], rear: ["rear"] };
  function cover(car, face) { const P = car.mods && car.mods.plates, L = FACE[face] || []; if (!P) return 0; let k = 0, n = 0; for (const id of L) { if (id.slice(0, 5) === "glass" || id === "screen") continue; if (/^door:R/.test(id) && doorsOf(car).length && !doorsOf(car).some((d) => "door:" + d.id === id)) continue; n++; if (P[id]) k += (P[id].g === "heavy" ? 1 : 0.5) * Math.min(1, P[id].hp + 0.3); } return n ? k / n : 0; }
  // bolts hold to about a hand's depth of folding
  function bent(car, face, depth) { const P = car.mods && car.mods.plates; if (!P || depth < 0.05) return; for (const id of FACE[face] || []) if (P[id]) { P[id].hp -= depth / (P[id].g === "heavy" ? 0.55 : 0.34) * (id === "screen" ? 0.4 : 1); if (P[id].hp <= 0) shed(car, id, 2); else if (P[id].hp < 0.35) hang(car, id); } }

  /* The two places a round arrives (each wrapped once, like armored.js): what
     strikes the car, and what is fired at the man in it. */
  const once = {};                                                          // (after every file has had its say: the first tick)
  function wrap() {
    const dc = CBZ.cityDamageCar;
    if (typeof dc === "function" && !once.dc) {
      once.dc = 1;
      const f = function (car, amount, o) {
        if (car && car.player && o && o.point && !o.byPlayer && CBZ.carUnderFire) CBZ.carUnderFire(car);
        const P = car && car.mods && car.mods.plates; if (!P || car.dead) return dc.apply(this, arguments);
        if (o && o.blast) { if (amount > 25) for (const id in P) { P[id].hp -= amount / 420; if (P[id].hp <= 0) shed(car, id, 3); } return dc.apply(this, arguments); }
        const id = o && o.point && !o.bite && !o.crash ? at(car, o.point) : null; if (!id) return dc.apply(this, arguments);
        // (pellets come at a third of a rifle's weight each: no plate minds one)
        const cal = o.cal == null ? 1 : +o.cal, pellet = amount / Math.max(0.1, cal) < 2.2 && cal > 1, k = shot(car, id, amount, pellet ? 0.5 : cal, o.point);
        return dc.call(this, car, amount * k, Object.assign({}, o, { point: k > 0 ? o.point : null, crumple: false }));
      };
      for (const k in dc) f[k] = dc[k]; CBZ.cityDamageCar = f;
    }
    const hp = CBZ.cityHurtPlayer;
    if (typeof hp === "function" && !once.hp) {
      once.hp = 1;
      const f = function (dmg, x, z, why, head, by, soft, hit) {
        const P = CBZ.player, car = P && P.driving && P._vehicle; if (car && x != null && CBZ.carUnderFire && round(why, by, hit)) CBZ.carUnderFire(car);
        if (!car || !car.mods || !car.mods.plates || x == null || z == null || soft || P.dead || !round(why, by, hit)) return hp.apply(this, arguments);
        if (Math.hypot(x - car.pos.x, z - car.pos.z) < 1.2) return hp.apply(this, arguments);
        const id = behind(car, x, z); if (!id) return hp.apply(this, arguments);
        const k = shot(car, id, dmg * 0.55, calOf(hit, by)); if (k <= 0) { if (CBZ.shake) CBZ.shake(0.05); return; }
        return hp.call(this, dmg * k, x, z, why, false, by, soft, hit);
      };
      for (const k in hp) f[k] = hp[k]; CBZ.cityHurtPlayer = f;
    }
  }
  const round = (why, by, hit) => (hit ? hit.kind === "bullet" || hit.shot || hit.cal != null && hit.kind !== "blast" && hit.kind !== "fist" && hit.kind !== "blade" : /gunned|shot|drive-by|cut down/i.test(String(why || "")));
  const MM = { "9": 0.8, "45": 0.9, "5.56": 1.2, "7.62": 1.6, "12.7": 2.0, "14.5": 2.2 };
  function calOf(hit, by) { const c = hit && hit.cal; if (typeof c === "number") return c; if (c != null && MM[c]) return MM[c]; const w = String((by && by.weapon) || "").toLowerCase(); return /sniper|marksman/.test(w) ? 1.9 : /ak|kalash|machine|lmg|battle/.test(w) ? 1.5 : /carbine|rifle|m4|assault/.test(w) ? 1.2 : /shotgun/.test(w) ? 0.6 : 0.8; }

  // ---- WHAT YOU SEE ------------------------------------------------------------------
  let mat = null;
  function steelMat() { if (mat) return mat; mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.62, metalness: 0.32, envMap: CBZ.ENV || null, envMapIntensity: 0.5 }); mat.name = "armour-plate"; mat._shared = true; mat.userData.debrisKind = "metal"; if (!mat.envMap && CBZ.pbrTwins) CBZ.pbrTwins.push(mat); return mat; }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "armour-plate", order: 47, ready: () => !!(CBZ.game && CBZ.game.mode === "city" && CBZ.warmStandIn), make: () => [CBZ.warmStandIn(steelMat(), "nc")] });
  // flat steel, cut and bent: quads with a face each way and an edge all round
  function Cut() { this.p = []; this.n = []; this.c = []; }
  const hex = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
  Cut.prototype.quad = function (a, b, c, d, col) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(n[0], n[1], n[2]) || 1, k = hex(col);
    for (const q of [a, b, c, a, c, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(k[0], k[1], k[2]); }
  };
  // a slab between four corners (seen from outside, counter-clockwise), t thick along n
  Cut.prototype.slab = function (a, b, c, d, n, t, col) {
    const o = [a, b, c, d].map((q) => [q[0] + n[0] * t, q[1] + n[1] * t, q[2] + n[2] * t]), i = [a, b, c, d], e = 0x565b60;
    this.quad(o[0], o[1], o[2], o[3], col); this.quad(i[3], i[2], i[1], i[0], col); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; this.quad(i[k], i[j], o[j], o[k], e); }
  };
  Cut.prototype.bolt = function (p, n, r, h, col) {          // a dome head: a six-sided button
    const a = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], u = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], l = Math.hypot(u[0], u[1], u[2]) || 1; for (let i = 0; i < 3; i++) u[i] /= l; const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], P = [];
    for (let i = 0; i < 6; i++) { const t = i * Math.PI / 3, x = Math.cos(t) * r, y = Math.sin(t) * r; P.push([0, 1, 2].map((k) => p[k] + u[k] * x + w[k] * y)); } const top = P.map((q) => [0, 1, 2].map((k) => q[k] * 0.45 + (p[k]) * 0.55 + n[k] * h)), t0 = [0, 1, 2].map((k) => p[k] + n[k] * h);
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6; this.quad(P[i], P[j], top[j], top[i], col); this.quad(top[i], top[j], t0, t0, col); }
  };
  Cut.prototype.mesh = function (o) {                         // o: its pivot, in the car's frame
    const g = new THREE.BufferGeometry(), p = new Float32Array(this.p); for (let i = 0; i < p.length; i += 3) { p[i] -= o[0]; p[i + 1] -= o[1]; p[i + 2] -= o[2]; }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.n), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.c), 3)); g.computeBoundingSphere(); g._shared = false;
    const m = new THREE.Mesh(g, steelMat()); m.userData.engineBay = true; m.castShadow = true; return m;
  };
  /* How far out the car's own door stands at this height (its metal is curved: the plate is
     bent to it). Asked of the section the body is lofted from, and not of the leaf's meshes:
     a mirror hangs on that leaf, and a plate bent round a mirror stands a hand off the car.
     Only a cab built of plates has no section; there the leaf itself is measured, behind
     where a mirror could be. */
  function doorSkin(car, d) {
    const B = CBZ.carBody, u = car.group && car.group.userData, h = B && B.hoods && u && B.hoods.get(u.carStyle);
    if (h) {
      const SH = B.makeShape(h.S), P = B.P, L = [0.1, 0.37, 0.63, 0.9].map((t) => SH.section(d.z0 + (d.z1 - d.z0) * t).pts);
      return (y) => { let m = 0; for (const p of L) for (let i = P.R; i < P.R1; i++) { const a = p[i], b = p[i + 1], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]); if (y < lo || y > hi) continue; const t = hi - lo < 1e-5 ? 0 : (y - a[1]) / (b[1] - a[1]); m = Math.max(m, a[0] + (b[0] - a[0]) * t); } return m || null; };
    }
    const leaf = CBZ.carDoorGroup ? CBZ.carDoorGroup(bodyOf(car), d.id) : null, L = []; if (!leaf) return null;
    const M = new THREE.Matrix4(); leaf.children.forEach((o) => o.updateMatrix());
    leaf.traverse((o) => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; let q = o; M.identity(); while (q && q !== leaf) { M.premultiply(q.matrix); q = q.parent; } const A = o.geometry.attributes.position, z0 = d.z0 - d.hz + 0.12, z1 = d.z1 - d.hz - (d.row === 0 ? 0.38 : 0.12); for (let i = 0; i < A.count; i++) { _v.fromBufferAttribute(A, i).applyMatrix4(M); if (_v.z > z0 && _v.z < z1) L.push([_v.y + leaf.position.y, Math.abs(_v.x + leaf.position.x)]); } });
    return L.length > 8 ? (y) => { let m = 0; for (const q of L) if (Math.abs(q[0] - y) < 0.09 && q[1] > m) m = q[1]; return m || null; } : null;
  }
  // an upright plate that follows the side of the car: pts [y, x] from the bottom up
  function sideSheet(K, s, pts, z0, z1, gap, t, col, cut) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], dy = b[0] - a[0], dx = b[1] - a[1], l = Math.hypot(dx, dy) || 1, n = [s * dy / l, -dx / l, 0], A = [s * (a[1] + gap), a[0]], B = [s * (b[1] + gap), b[0]], zb = cut ? z1 - cut * (i + 1) / (pts.length - 1) : z1, za = cut ? z1 - cut * i / (pts.length - 1) : z1;
      const q = [[A[0], A[1], z0], [A[0], A[1], za], [B[0], B[1], zb], [B[0], B[1], z0]]; if (s > 0) K.slab(q[1], q[0], q[3], q[2], n, t, col); else K.slab(q[0], q[1], q[2], q[3], n, t, col);
    }
  }
  function piece(car, id, g) {
    const f = CBZ.carMods.fitOf(car), S = STEEL[g] || STEEL.light, t = S.mm / 1000 + 0.004, col = g === "heavy" ? 0x25282b : 0x3a3f44, BOLT = 0x6d7277, K = new Cut(), k = id.split(":")[0]; let o = [0, 0, 0];
    if (k === "door" || k === "glass") {
      const d = spec(car, id), s = d.side, skin = doorSkin(car, d), X = (y, e) => (skin && skin(y)) || e; o = [d.hx, 0, d.hz];
      const z0 = d.z0 + 0.035, z1 = d.z1 - 0.035;
      if (k === "door") {
        const a = d.y0 + 0.07, b = d.belt - 0.035, m = (a + b) / 2, P = [[a, X(a, f.hw - 0.05)], [m, X(m, f.hw)], [b, X(b, f.hw - 0.02)]]; sideSheet(K, s, P, z0, z1, 0.014, t, col);
        // the bolts, along the top and bottom edge, standing on the plate; a doubler where the lock is
        for (const q of [P[0], P[2]]) for (let i = 0, n = Math.max(3, Math.round((z1 - z0) / 0.19)); i <= n; i++) { const y = q === P[0] ? q[0] + 0.05 : q[0] - 0.05, u = q === P[0] ? (y - P[0][0]) / (P[1][0] - P[0][0]) : (y - P[1][0]) / (P[2][0] - P[1][0]), x = q === P[0] ? P[0][1] + (P[1][1] - P[0][1]) * u : P[1][1] + (P[2][1] - P[1][1]) * u; K.bolt([s * (x + 0.014 + t), y, z0 + 0.05 + (z1 - z0 - 0.1) * i / n], [s, 0, 0], 0.016, 0.012, BOLT); }
        if (g === "heavy") sideSheet(K, s, [[m - 0.12, X(m - 0.12, f.hw)], [m + 0.12, X(m + 0.12, f.hw)]], z0 + 0.12, z1 - 0.12, 0.014 + t, 0.007, 0x2f3336);
      } else {
        // over the glass: two strips and the slot he looks through, on straps from the belt to the roof
        const y0 = d.belt + 0.015, y1 = d.y1 - 0.02, xb = X(d.belt - 0.03, f.hw - 0.03), xt = Math.min(xb - 0.02, X(y1, f.roofW / 2 + 0.06)), at2 = (u) => [y0 + (y1 - y0) * u, xb + (xt - xb) * u], rake = d.row === 0 ? Math.min(0.5 * (z1 - z0), Math.max(0, (f.cowl - f.roofF) * 0.55)) : 0, cut = (u0, u1) => [rake * u0, rake * (u1 - u0)];
        let c = cut(0, 0.52); sideSheet(K, s, [at2(0), at2(0.52)], z0, z1 - c[0], 0.03, t, col, c[1]); c = cut(0.70, 1); sideSheet(K, s, [at2(0.70), at2(1)], z0, z1 - c[0], 0.03, t, col, c[1]);
        for (const z of [z0 + 0.02, z1 - rake * 0.62 - 0.07]) sideSheet(K, s, [at2(0.4), at2(0.82)], z, z + 0.05, 0.03 + t, 0.006, BOLT);
        for (const u of [0.08, 0.44]) for (const z of [z0 + 0.05, (z0 + z1 - rake * u) / 2, z1 - rake * u - 0.05]) { const q = at2(u); K.bolt([s * (q[1] + 0.03 + t), q[0], z], [s, 0.3, 0], 0.014, 0.011, BOLT); }
      }
    } else if (k === "hood") {
      const F = CBZ.engineBay && CBZ.engineBay.frameFor(car, "front"), y = (x, z) => (F ? F.top(x, z) : f.hoodY), W2 = F ? Math.min(F.cutX(F.z0), F.cutX(F.z1)) * 0.86 : f.hw * 0.75, za = F ? F.z0 + 0.10 : f.cowl + 0.1, zb = F ? F.z1 - 0.12 : f.front - 0.3, NX = 4, NZ = 3;
      for (let i = 0; i < NX; i++) for (let j = 0; j < NZ; j++) { const x0 = -W2 + 2 * W2 * i / NX, x1 = -W2 + 2 * W2 * (i + 1) / NX, z0 = za + (zb - za) * j / NZ, z1 = za + (zb - za) * (j + 1) / NZ, P = (x, z) => [x, y(x, z) + 0.012, z]; K.slab(P(x0, z0), P(x0, z1), P(x1, z1), P(x1, z0), [0, 1, 0], t, col); }
      for (const x of [-W2 + 0.05, 0, W2 - 0.05]) for (const z of [za + 0.05, (za + zb) / 2, zb - 0.05]) K.bolt([x, y(x, z) + 0.012 + t, z], [0, 1, 0], 0.018, 0.012, BOLT);
      for (const x of [-W2 * 0.45, W2 * 0.45]) K.slab([x - 0.03, y(x, za) + 0.012 + t, za + 0.08], [x - 0.03, y(x, zb) + 0.012 + t, zb - 0.08], [x + 0.03, y(x, zb) + 0.012 + t, zb - 0.08], [x + 0.03, y(x, za) + 0.012 + t, za + 0.08], [0, 1, 0], 0.02, 0x2f3336);
    } else {
      // across the car, from the belt up to the roof's edge: a slot at the height of his eyes, or a narrow one at the back
      const fr = k === "screen", bx = !fr && boxy(f), A = fr ? [f.yCowl + 0.02, f.cowl + 0.01] : bx ? [f.belt, f.rear] : [f.yDeck + 0.02, f.deck - 0.01], B = fr ? [f.roof - 0.02, f.roofF + 0.03] : bx ? [f.roof - 0.12, f.rear + 0.01] : [f.roof - 0.02, f.roofR - 0.03], sg = fr ? 1 : -1, dy = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dy, dz) || 1, n = [0, Math.abs(dz) / l, sg * dy / l], wa = f.hw * 0.80, wb = f.roofW / 2 - 0.03, gap = 0.05, u0 = fr ? 0.50 : 0.56, u1 = fr ? 0.68 : 0.66;
      const P = (u, e) => [e * (wa + (wb - wa) * u), A[0] + dy * u + n[1] * gap, A[1] + dz * u + n[2] * gap], strip = (a, b, th, c) => { const q = [P(a, 1), P(a, -1), P(b, -1), P(b, 1)]; if (fr) K.slab(q[1], q[0], q[3], q[2], n, th, c); else K.slab(q[0], q[1], q[2], q[3], n, th, c); };
      strip(0.02, u0, t, col); strip(u1, 0.98, t, col);
      for (const e of [-0.94, 0, 0.94]) { const q = [P(0.10, 1), P(0.92, 1)].map((p, i) => [p[0] * e, p[1] + n[1] * t, p[2] + n[2] * t]), w = 0.028, a = [q[0][0] - w, q[0][1], q[0][2]], b = [q[0][0] + w, q[0][1], q[0][2]], c = [q[1][0] + w, q[1][1], q[1][2]], d = [q[1][0] - w, q[1][1], q[1][2]]; if (e === 0 && fr) continue; if (fr) K.slab(a, b, c, d, n, 0.008, BOLT); else K.slab(b, a, d, c, n, 0.008, BOLT); }
      for (const u of [0.08, u0 - 0.06, 0.92]) for (const e of [-0.86, -0.4, 0.4, 0.86]) { const p = P(u, 1); K.bolt([p[0] * e, p[1] + n[1] * t, p[2] + n[2] * t], n, 0.016, 0.012, BOLT); }
    }
    const G = new THREE.Group(); G.name = "plate_" + id; G.userData.engineBay = true; G.userData.plate = id; G.position.set(o[0], o[1], o[2]); G.add(K.mesh(o)); return G;
  }

  function draw(car, id) {
    if (!car.group) return; const S = car._plateG || (car._plateG = {}), P = car.mods.plates[id]; undraw(car, id); let g = null; try { g = piece(car, id, P.g); } catch (e) { console.error("[plates]", id, e); return; }
    S[id] = g; bodyOf(car).add(g); if (P.hp < 0.35) hang(car, id);
  }
  function undraw(car, id) { const S = car._plateG, g = S && S[id]; if (!g) return; if (g.parent) g.parent.remove(g); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); delete S[id]; }
  // half its bolts are gone: it hangs a little
  function hang(car, id) { const g = car._plateG && car._plateG[id]; if (!g || g.userData.hung) return; g.userData.hung = true; const m = g.children[0]; if (m) { m.rotation.x = id === "hood" ? 0 : 0.045; m.rotation.y = id === "hood" ? 0.05 : 0; m.position.y = -0.015; } }
  function dress(car) {
    const m = car.mods; if (!m) return; if (m.armor && !m.plates) { fitAll(car, m.armor); return; }
    if (car._plateG) for (const id in car._plateG) undraw(car, id);
    if (m.plates) { settle(car); for (const id in m.plates) draw(car, id); }
  }

  // the doors swing, the hood stands up, a part that went took its plate along
  function tick() {
    const cam = CBZ.camera && CBZ.camera.position;
    for (let i = list.length - 1; i >= 0; i--) {
      const car = list[i], P = car.mods && car.mods.plates, S = car._plateG, B = car._parts; if (!P || !car.group || car._scrapped) { list.splice(i, 1); continue; }
      if (B) { for (const id in B.doors) if (B.doors[id] === 3) { if (P["door:" + id]) shed(car, "door:" + id, 1.5); if (P["glass:" + id]) shed(car, "glass:" + id, 1.5); } if (B.hood && P.hood) { const g = S && S.hood; if (g && g.userData.lid) { delete S.hood; delete P.hood; settle(car); } else shed(car, "hood", 2); } if (B.roof > 0.5 && P.screen) shed(car, "screen", 1.5); }
      if (!S || !cam || Math.abs(cam.x - car.pos.x) + Math.abs(cam.z - car.pos.z) > 60) continue;
      const root = bodyOf(car);
      for (const id in S) {
        const g = S[id], c = id.charCodeAt(0); if (g.parent !== root && !g.userData.lid) root.add(g);                     // (a new body under the same car)
        if (c === 100 || c === 103) { const L = CBZ.carDoorOpenT ? CBZ.carDoorOpenT(root, id.slice(-2)) || 0 : 0; g.rotation.y = -(id.slice(-1) === "L" ? 1 : -1) * ARC * L; }
        else if (id === "hood" && CBZ.engineBay) { const H = CBZ.engineBay.get(car, "front"), lid = H && H.lid; if (lid && g.parent !== lid) { lid.updateWorldMatrix(true, false); const a = lid.rotation.x; lid.rotation.x = 0; lid.updateMatrixWorld(true); lid.attach(g); lid.rotation.x = a; g.userData.lid = true; } else if (!lid && g.userData.lid) { g.userData.lid = false; g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); root.add(g); } }
      }
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(37.96, function () { if (!once.dc || !once.hp) wrap(); if (list.length) tick(); });

  // ---- WHAT THE SHOP DOES WITH THEM ---------------------------------------------------
  const SHOP = CBZ.chopShop, PRICE = { light: 26, heavy: 34 };                     // a kilo, cut, bent and bolted on
  const cost = (car, L, g) => Math.max(200, Math.round(L.reduce((a, id) => a + kgOf(car, id, g), 0) * PRICE[g] / 50) * 50);
  if (SHOP) for (const q of [["side", 0, "sides"], ["front", 0, "front"], ["rear", 0, "back"]]) {
    const place = q[0], on = (c) => ids(c, place).filter((id) => c.mods && c.mods.plates && c.mods.plates[id]);
    // what is bare, or worn, or too thin for what was asked
    const want = (c, g) => ids(c, place).filter((id) => { const p = c.mods && c.mods.plates && c.mods.plates[id]; return (!p || p.g !== g || p.hp < 0.8) && !gonePart(c, id); });
    SHOP.fits({ id: "plates-" + place, name: place === "rear" ? "back plate" : place === "side" ? "door plates" : "front plates", place: place, over: place === "side" ? ["door"] : place === "front" ? ["hood"] : [], sameBody: true, sec: 9, kg: 0, how: "cut", labour: 600,
      rows: function (c) { const R = []; for (const g of ["light", "heavy"]) { const L = want(c, g); if (L.length) R.push({ label: "Buy " + STEEL[g].mm + " mm plates", price: cost(c, L, g), tier: g }); } return R; },
      steps: (c, g) => want(c, g).map((id) => ({ at: id.replace("glass:", "door:").replace(/^screen$/, "front").replace(/^rear$/, "rear"), sec: 7, piece: () => piece(c, id, g), put: () => fit(c, id, g) })),
      stand: (L) => ({ plates: L }), has: (c) => on(c).length > 0, worth: (c) => on(c).reduce((a, id) => a + kgOf(c, id, c.mods.plates[id].g) * PRICE[c.mods.plates[id].g] * 0.5 * c.mods.plates[id].hp, 0),
      piece: function (c) { const g = new THREE.Group(); for (const id of on(c)) g.add(piece(c, id, c.mods.plates[id].g)); return g; },
      off: function (c) { const L = {}; for (const id of on(c)) L[id] = off(c, id); return L; }, back: function (c, L) { const H = ids(c, place); for (const id in L) if (H.indexOf(id) >= 0) { fit(c, id, L[id].g).hp = L[id].hp; draw(c, id); } } });
  }
  function gonePart(c, id) { const B = c._parts; return !!B && (id === "hood" ? !!B.hood : /:/.test(id) && B.doors[id.split(":")[1]] === 3); }

  CBZ.carPlates = { ids: ids, fit: fit, off: off, fitAll: fitAll, dress: dress, cover: cover, bent: bent, shot: shot, at: at, where: where, behind: behind, box: box, kg: (c) => c._plateKg || 0, kgOf: kgOf, piece: piece, wrap: wrap, tick: tick, list: list };
})();
