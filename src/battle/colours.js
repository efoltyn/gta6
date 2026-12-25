"use strict";
/* src/battle/colours.js — NPC War: THE COLOURS. An army fights under its
   flag, and the flag is IN the field, not only on the war room's card.

   THE BEARERS. One man in every thirty of an army that has a country (a
   platoon's worth) carries his country's flag on a staff strapped up his
   back, the cloth a metre clear of his helmet: a hundred Americans field
   four flags, a thousand Guards thirty-four, and a line reads as WHOSE line
   from across the dunes. The cloth is city/flags.js's own (the one flag
   system: the painted flag, the shared wind-driven cloth shader); the staff
   is a thin pole. It follows the man wherever he is drawn: a full rig (his
   object), or a row of the mass (src/battle/mass.js: the row is kept current
   for a full rig too, so a mass battle reads the row always). When he falls,
   his flag goes down with him and stays where he fell.

   THE TALLY. The two armies under their flags at the top of the screen, and
   how many of each are still standing. Nothing else.

   Every src/battle file shares ONE script scope (docs/npcwar/ARCHITECTURE.md). */

const COLOURS = { bearers: [], every: 30, root: null, poleGeo: null, poleMat: null, tallyT: 0, tallyKey: "", rowsAt: -1 };

// is body i of this side a bearer? (men only; a side with no country has none)
function bearerAt(team, i) {
  const S = SIDES[team];
  if (!S || !S.army || !S.nation) return false;
  if (unitIdAt(team, i) !== "men") return false;
  return i % COLOURS.every === 4 || (i === 0 && (team === "red" ? SET.redN : SET.blueN) <= 4);
}
COLOURS.begin = function () {
  COLOURS.clear();
  if (!CBZ.flags || !CBZ.flags.hand || typeof THREE === "undefined") return;
  COLOURS.root = new THREE.Group();
  COLOURS.root.name = "colours";
  CBZ.scene.add(COLOURS.root);
  if (!COLOURS.poleGeo) {
    // a 2.5 m staff, its foot at the origin, a brass finial
    COLOURS.poleGeo = new THREE.CylinderGeometry(0.014, 0.018, 2.5, 6);
    COLOURS.poleGeo.translate(0, 1.25, 0);
    COLOURS.poleGeo._shared = true;
    COLOURS.poleMat = new THREE.MeshLambertMaterial({ color: 0x3a3226 });
    COLOURS.poleMat._shared = true;
    COLOURS.tipGeo = new THREE.SphereGeometry(0.035, 8, 6);
    COLOURS.tipGeo.translate(0, 2.52, 0);
    COLOURS.tipGeo._shared = true;
    COLOURS.tipMat = new THREE.MeshLambertMaterial({ color: 0xb8963e });
    COLOURS.tipMat._shared = true;
  }
  ["red", "blue"].forEach(function (team) {
    const n = team === "red" ? SET.redN : SET.blueN, S = SIDES[team];
    if (!S || !S.army || !S.nation) return;
    for (let i = 0; i < n; i++) {
      if (!bearerAt(team, i)) continue;
      const g = new THREE.Group();
      g.name = "colour-" + team + i;
      const pole = new THREE.Mesh(COLOURS.poleGeo, COLOURS.poleMat);
      pole.castShadow = true;
      g.add(pole);
      g.add(new THREE.Mesh(COLOURS.tipGeo, COLOURS.tipMat));
      // the cloth, hoist on the staff, fly downwind (+x of the group)
      const cloth = CBZ.flags.hand(g, { id: S.nation, fly: 1.15, top: 2.46, x: 0.004 });
      if (cloth) cloth.castShadow = true;
      g.visible = false;
      COLOURS.root.add(g);
      COLOURS.bearers.push({ team: team, i: i, g: g, man: null, row: -1, down: 0, downYaw: 0, dead: false, at: null });
    }
  });
  COLOURS.rowsAt = -1;
  COLOURS.tally(true);
};
COLOURS.clear = function () {
  if (COLOURS.root && COLOURS.root.parent) COLOURS.root.parent.remove(COLOURS.root);
  COLOURS.root = null;
  COLOURS.bearers.length = 0;
  const t = el("tally"); if (t) t.classList.remove("on");
};
// find each bearer's body: his row in the mass, or his object
function coloursResolve() {
  const B = COLOURS.bearers;
  if (MASS.on && STORE && STORE.cols.spawnI) {
    if (COLOURS.rowsAt === STORE.rows) return;
    COLOURS.rowsAt = STORE.rows;
    const C = STORE.cols, key = new Map();
    for (let k = 0; k < B.length; k++) if (B[k].row < 0) key.set((B[k].team === "red" ? 0 : 1) + ":" + B[k].i, B[k]);
    if (!key.size) return;
    for (let r = 0; r < STORE.rows; r++) {
      if (C.kind[r] !== 0 || C.life[r] === 0) continue;
      const b = key.get(C.side[r] + ":" + C.spawnI[r]);
      if (b) b.row = r;
    }
    return;
  }
  for (let k = 0; k < B.length; k++) {
    const b = B[k];
    if (b.man) continue;
    for (let j = 0; j < men.length; j++) {
      const m = men[j];
      if (m.team === b.team && m.i === b.i && !m.beast && !m.vehicle) { b.man = m; break; }
    }
  }
}
const _cw = { x: 1, z: 0 };
let _cvP = null, _cvW = null, _cvU = null, _cvX = null, _cvZ = null, _cvM = null;
function ensureCv() {
  if (_cvP || typeof THREE === "undefined") return !!_cvP;
  _cvP = new THREE.Vector3(); _cvW = new THREE.Vector3(); _cvU = new THREE.Vector3();
  _cvX = new THREE.Vector3(); _cvZ = new THREE.Vector3(); _cvM = new THREE.Matrix4();
  return true;
}
COLOURS.frame = function (dt) {
  if (!COLOURS.root) return;
  coloursResolve();
  // the cloth streams downwind (city/flags.js's own wind)
  const U = CBZ.flags._uniforms && CBZ.flags._uniforms.wind && CBZ.flags._uniforms.wind.value;
  if (U) { _cw.x = U.x; _cw.z = U.y; }
  const windYaw = Math.atan2(-_cw.z, _cw.x);
  const B = COLOURS.bearers, C = STORE ? STORE.cols : null;
  for (let k = 0; k < B.length; k++) {
    const b = B[k];
    let x, y, z, h, dead = false, live = false, m = null, post = 0, spd = 0, routed = false;
    if (MASS.on && C && b.row >= 0) {
      const r = b.row;
      const life = C.life[r];
      m = (STORE.ref && STORE.ref[r]) || null;
      x = C.x[r]; y = C.y[r]; z = C.z[r]; h = C.heading[r];
      dead = life === 4 || !!(m && m.dead);
      const fled = life === 3 || !!(m && m.fled);
      live = life !== 0 && !fled;
      routed = life === 2 || !!(m && m.routed);
      post = (C.down && C.down[r]) ? 2 : (C.post ? (C.postT && C.postT[r] > 0 ? C.postTo[r] : C.post[r]) : 0);
      spd = (C.vx && C.vz) ? Math.hypot(C.vx[r], C.vz[r]) : 0;
      // a FULL man's group is where he really stands (crouch, ragdoll)
      if (m) {
        if (m.group) { x = m.group.position.x; y = m.group.position.y; z = m.group.position.z; h = m.group.rotation.y; }
        if (m.boarded || m.inVehicle) live = false;
        if (m.stance === "prone" || m.downed) post = 2;
        else if (m.stance === "crouch") post = 1;
        if (m.speed != null) spd = m.speed;
      }
    } else if (b.man) {
      m = b.man;
      x = m.group.position.x; y = m.group.position.y; z = m.group.position.z; h = m.group.rotation.y;
      dead = !!m.dead;
      live = !m.fled && !m.boarded && !m.inVehicle;
      routed = !!m.routed;
      post = (m.stance === "prone" || m.downed) ? 2 : (m.stance === "crouch") ? 1 : 0;
      spd = m.speed || 0;
    }
    if (!live) { b.g.visible = false; continue; }
    const g = b.g;
    g.visible = true;
    if (dead && !b.dead) { b.dead = true; b.downYaw = h + (k % 2 ? 1.2 : -1.2); b.at = { x: x, y: y, z: z }; }
    if (b.dead) {
      // the colours go down with him and stay where he fell
      b.down = Math.min(1, b.down + dt * 1.6);
      const e = b.down * b.down * (3 - 2 * b.down);
      g.position.set(b.at.x, b.at.y + 0.05, b.at.z);
      g.rotation.set(0, b.downYaw, -e * 1.45);
      continue;
    }
    /* WHEN IT COMES TO HANDS THE COLOURS GO IN THE GROUND. A man does not
       wrestle with four metres of pole strapped up his back (it stayed on him
       through every punch, and stood up out of him where he lay). As he closes
       he drives it in beside him, a few degrees off plumb, and it flies there
       until he is out of the fight and walks back for it. */
    const foe = m && m.fists && m.tgt && !m.tgt.dead && !m.fled ? Math.hypot(m.tgt.pos.x - x, m.tgt.pos.z - z) : 1e9;
    if (foe < 5 || (b.plant && (foe < 12 || Math.hypot(b.plant.x - x, b.plant.z - z) > 2.2))) {
      if (!b.plant) {
        const px = x - Math.sin(h) * 0.7 + Math.cos(h) * 0.45, pz = z - Math.cos(h) * 0.7 - Math.sin(h) * 0.45;
        b.plant = { x: px, z: pz, y: MAP.groundAt(px, pz) - 0.35, rx: (k % 3 - 1) * 0.06, rz: 0.05 + (k % 2) * 0.05, t: 0 };
        b.pq = g.quaternion.clone(); b.pp = g.position.clone();
      }
      const L = b.plant; L.t = Math.min(1, L.t + dt * 2.8);
      const e = L.t * L.t * (3 - 2 * L.t);
      g.rotation.set(L.rx, windYaw, L.rz, "YXZ");
      if (e < 1) { const q = g.quaternion.clone(); g.quaternion.copy(b.pq).slerp(q, e); }
      g.position.set(L.x, L.y, L.z).lerp(b.pp, 1 - e);
      continue;
    }
    b.plant = null;
    // strapped up his back: track live body posture (stand, sprint, crouch, prone)
    const fx = Math.sin(h), fz = Math.cos(h);
    const ch = m && m.char;
    if (ch && ch.crouch && post === 0) post = 1;
    if (ch && ch.pronePose) post = 2;
    const runK = Math.max(routed ? 0.8 : 0, Math.min(1, (spd - 1.6) / 2.2));
    if (ch && ch.body && ensureCv()) {
      ch.body.updateWorldMatrix(true, false);
      if (post === 2) _cvP.set(0.14, 1.15, -0.35);
      else _cvP.set(0.14, 1.36, -0.28);
      ch.body.localToWorld(_cvP);
      if (post === 2) _cvP.y = Math.max(_cvP.y + 0.16, y + 0.25);
      g.position.copy(_cvP);
    } else if (post === 2) {
      g.position.set(x + fx * 0.22 + fz * 0.1, y + 0.25, z + fz * 0.22 - fx * 0.1);
    } else if (post === 1) {
      g.position.set(x - fx * 0.12 + fz * 0.1, y + 0.68, z - fz * 0.12 - fx * 0.1);
    } else {
      g.position.set(x - fx * (0.20 - 0.06 * runK) + fz * 0.1, y + 0.95 - 0.06 * runK, z - fz * (0.20 - 0.06 * runK) - fx * 0.1);
    }
    const bodyLean = ch && typeof ch.lean === "number" ? Math.max(0, ch.lean) : 0;
    const tilt = post === 2 ? 0.92 : post === 1 ? (0.22 + 0.10 * runK) : (0.04 + Math.max(0.28 * runK, bodyLean * 0.8));
    if (tilt > 0.001 && ensureCv()) {
      const st = Math.sin(tilt), ct = Math.cos(tilt);
      _cvU.set(-fx * st, ct, -fz * st).normalize();
      const wl = Math.hypot(_cw.x, _cw.z) || 1;
      _cvW.set(_cw.x / wl, 0, _cw.z / wl);
      _cvZ.crossVectors(_cvW, _cvU);
      if (_cvZ.lengthSq() < 1e-8) _cvZ.set(fx, 0, fz).cross(_cvU);
      _cvZ.normalize();
      _cvX.crossVectors(_cvU, _cvZ).normalize();
      _cvM.makeBasis(_cvX, _cvU, _cvZ);
      g.quaternion.setFromRotationMatrix(_cvM);
    } else {
      g.rotation.set(0, windYaw, 0);
    }
  }
  COLOURS.tallyT -= dt;
  if (COLOURS.tallyT <= 0) { COLOURS.tallyT = 0.25; COLOURS.tally(false); }
};
// the tally: [flag] USA 100   1000 IRGC [flag]
COLOURS.tally = function (force) {
  const t = el("tally");
  if (!t) return;
  // two armies under two flags; a war with an animal side has no tally
  const flagged = SIDES.red && SIDES.blue && SIDES.red.title && SIDES.blue.title;
  if (bench || !flagged || (!started && !force)) { t.classList.remove("on"); return; }
  const a = aliveCount("red"), b = aliveCount("blue");
  const key = a + "|" + b + "|" + TEAMS.red.name + "|" + TEAMS.blue.name;
  if (key === COLOURS.tallyKey && !force) return;
  COLOURS.tallyKey = key;
  const fa = flagURL("red"), fb = flagURL("blue");
  t.innerHTML = "<span class=\"ts tr\">" + (fa ? "<img alt=\"\" src=\"" + fa + "\">" : "") + esc(TEAMS.red.name) + " <b>" + a + "</b></span>" +
    "<i>V</i><span class=\"ts tb\"><b>" + b + "</b> " + esc(TEAMS.blue.name) + (fb ? "<img alt=\"\" src=\"" + fb + "\">" : "") + "</span>";
  t.classList.add("on");
};
