/* ============================================================
   city/president_body.js — THE HOUSE'S PEOPLE, AS BODIES. (the President game)

   The Mansion had rooms, chairs and names, and four people standing outside.
   This file is what its working people are made of; who they are and what
   they do is in president_westwing.js, president_cabinet.js,
   president_presser.js, president_household.js and president_sitroom.js.

     THINGS    a folder held to the chest, an armful of them, a tray, a
               cardboard box, a camera, a pad and pen, a mug, a rake, a
               duster. Built once per kind, taken from a pool.
     HANDS     every one of them is held: the arm rows below are solved on
               the body's own rig (entities/poses.js CBZ.charHandsPose), so
               the forearm lies across the folder it presses to the ribs.
     TOUCH     one hand put on one place in the world: a knock, a folder laid
               down on a desk and let go, a paper handed to somebody, a hand
               shaken. Reaches out, touches, comes back (charArmTo.plant).
     CAST      a named person: comes in where nobody is looking, walks the
               house's own ways (president_office.js walkHouse), sits on a
               real chair, turns to somebody, speaks, goes home unseen.
     SCENES    a job is written as a generator: it waits, walks and speaks in
               order, and whatever stops it (an alarm, a death, you are out of
               office) runs its own cleanup.

   PUBLIC  CBZ.presCast = {
     scenes: run, walkS, sitS, standS, sayS, askS, comeS, byHand, filmS, summon
     people: hire, come, adopt, release, vanish, go, walk, turn, sit, stand, pose, pulse, mood, say
     hands:  carry, drop, take, give, layDown, setDown, wipe, knock, shake, touch, point, you
     places: room, seats, clear, off, beside, outside, near, unseen, here, quiet, busy, taken
     kit:    the world, the hour and the house's other halves, for the scene files }
   LOAD: after city/president_office.js, city/president_game.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate || !CBZ.presGame || !CBZ.presGame.on || CBZ.presCast) return;
  const g = CBZ.game || (CBZ.game = {});
  const PO = function () { return CBZ.presidentOffice || null; };
  const smooth = function (k) { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); };
  const damp = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const sfx = function (n, at, v) { if (CBZ.sfxAt && at) { try { CBZ.sfxAt(n, at.x, at.z, { y: at.y, volume: v == null ? 0.4 : v }); } catch (e) {} } };

  // ================================================================ THINGS
  // metres; a thing is a group whose origin is where its row in HELD says
  const NAVY = 0x24324f, MANILA = 0xd9c48f, RED = 0x8c2b2b, PAPER = 0xf1ede2, WOOD = 0x6b4527, CARD = 0xb08a5a, STEEL = 0xb9bec4, BLACK = 0x1b1c1f, CHINA = 0xeeece4, COFFEE = 0x3a2114, CLOTH = 0xd8cf9a, GREEN = 0x3f6b3a;
  function bx(G, c, w, h, d, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(CBZ.boxGeom(w, h, d), CBZ.cmat(c)); m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    G.add(m); return m;
  }
  const GEO = {};
  function cyl(G, c, r0, r1, h, x, y, z, n, rx, rz) {
    const k = r0 + "|" + r1 + "|" + h + "|" + (n || 10), ge = GEO[k] || (GEO[k] = new THREE.CylinderGeometry(r0, r1, h, n || 10));
    const m = new THREE.Mesh(ge, CBZ.cmat(c)); m.position.set(x || 0, y || 0, z || 0); if (rx || rz) m.rotation.set(rx || 0, 0, rz || 0); G.add(m); return m;
  }
  function folderIn(G, c, x, y, z, rx, ry) {          // letter size, upright: width x, height y
    const F = new THREE.Group(); F.position.set(x || 0, y || 0, z || 0); F.rotation.set(rx || 0, ry || 0, 0); G.add(F);
    bx(F, c, 0.235, 0.31, 0.012); bx(F, PAPER, 0.226, 0.302, 0.008, 0.007, 0.001, 0); bx(F, PAPER, 0.09, 0.035, 0.002, 0, 0.07, 0.0068);
    return F;
  }
  function mug(G, x, y, z) { cyl(G, CHINA, 0.040, 0.034, 0.088, x, y + 0.044, z, 14); cyl(G, COFFEE, 0.036, 0.036, 0.002, x, y + 0.082, z, 14); bx(G, CHINA, 0.012, 0.05, 0.012, x + 0.054, y + 0.046, z); bx(G, CHINA, 0.022, 0.01, 0.012, x + 0.045, y + 0.07, z); bx(G, CHINA, 0.022, 0.01, 0.012, x + 0.045, y + 0.022, z); }
  const MAKE = {
    folder: function (G, o) { folderIn(G, o === "red" ? RED : o === "manila" ? MANILA : NAVY); },
    stack: function (G) { folderIn(G, MANILA, 0, 0, -0.030); folderIn(G, NAVY, 0.012, 0.014, -0.015, 0, 0.02); folderIn(G, RED, -0.010, -0.008, 0.002, 0, -0.03); folderIn(G, MANILA, 0.006, 0.02, 0.018, 0, 0.015); },
    // an open folder on a table: read from +z (its near edge)
    open: function (G) { bx(G, NAVY, 0.47, 0.004, 0.31, 0, 0.002, 0); bx(G, PAPER, 0.222, 0.004, 0.296, 0.117, 0.006, 0); bx(G, PAPER, 0.222, 0.002, 0.296, -0.117, 0.005, 0); for (let i = 0; i < 7; i++) bx(G, 0x6f6a5e, i === 0 ? 0.10 : 0.17 - (i % 3) * 0.02, 0.0006, 0.004, 0.117 - (i === 0 ? 0.035 : (i % 3) * 0.01), 0.0084, -0.12 + i * 0.03); },
    shut: function (G) { bx(G, NAVY, 0.235, 0.014, 0.31, 0, 0.007, 0); bx(G, PAPER, 0.09, 0.001, 0.035, 0, 0.0146, -0.06); },
    paper: function (G) { bx(G, PAPER, 0.216, 0.002, 0.279, 0, 0.001, 0); for (let i = 0; i < 6; i++) bx(G, 0x6f6a5e, 0.15 - (i % 2) * 0.03, 0.0005, 0.004, -(i % 2) * 0.015, 0.0022, -0.09 + i * 0.026); },
    tray: function (G) { bx(G, 0x8a5a34, 0.44, 0.012, 0.30, 0, 0, 0); bx(G, 0x74492a, 0.44, 0.03, 0.012, 0, 0.016, 0.145); bx(G, 0x74492a, 0.44, 0.03, 0.012, 0, 0.016, -0.145); bx(G, 0x74492a, 0.012, 0.03, 0.30, 0.215, 0.016, 0); bx(G, 0x74492a, 0.012, 0.03, 0.30, -0.215, 0.016, 0); mug(G, 0.06, 0.006, 0.02); cyl(G, STEEL, 0.045, 0.055, 0.17, -0.10, 0.09, 0.0, 14); cyl(G, BLACK, 0.012, 0.012, 0.03, -0.10, 0.19, 0, 8); bx(G, PAPER, 0.10, 0.006, 0.10, 0.15, 0.010, -0.05, 0, 0.3); },
    mug: function (G) { mug(G, 0, 0, 0); },
    box: function (G) {        // his desk, in a cardboard box: a frame, a plant, a mug
      const w = 0.38, h = 0.24, d = 0.28; bx(G, CARD, w, 0.008, d, 0, 0.004, 0); bx(G, CARD, w, h, 0.008, 0, h / 2, d / 2); bx(G, CARD, w, h, 0.008, 0, h / 2, -d / 2); bx(G, CARD, 0.008, h, d, w / 2, h / 2, 0); bx(G, CARD, 0.008, h, d, -w / 2, h / 2, 0);
      bx(G, 0x9a764a, 0.09, 0.03, 0.002, 0, h - 0.05, d / 2 + 0.005); bx(G, WOOD, 0.16, 0.20, 0.016, -0.07, h - 0.02, -0.05, -0.18); bx(G, PAPER, 0.13, 0.17, 0.004, -0.07, h - 0.02, -0.041, -0.18);
      cyl(G, 0x9c5636, 0.045, 0.035, 0.08, 0.10, h - 0.03, 0.03, 10); for (let i = 0; i < 5; i++) bx(G, GREEN, 0.018, 0.15, 0.008, 0.10 + Math.sin(i * 1.26) * 0.03, h + 0.07, 0.03 + Math.cos(i * 1.26) * 0.03, Math.cos(i * 1.26) * 0.35, 0, -Math.sin(i * 1.26) * 0.35);
    },
    camera: function (G) { bx(G, BLACK, 0.14, 0.095, 0.07); bx(G, BLACK, 0.06, 0.03, 0.05, 0, 0.06, 0); cyl(G, 0x2a2c30, 0.036, 0.040, 0.11, 0, -0.004, 0.085, 16, Math.PI / 2); cyl(G, 0x4a5a6a, 0.030, 0.030, 0.003, 0, -0.004, 0.142, 16, Math.PI / 2); bx(G, 0x55585e, 0.05, 0.035, 0.03, 0, 0.09, 0.012); },
    pad: function (G) { bx(G, PAPER, 0.13, 0.010, 0.20, 0, 0, 0); bx(G, 0x3b4a66, 0.13, 0.003, 0.20, 0, -0.006, 0); for (let i = 0; i < 6; i++) bx(G, 0x7e8aa3, 0.10, 0.0006, 0.003, 0, 0.0054, -0.06 + i * 0.022); },
    pen: function (G) { cyl(G, 0x20283c, 0.0045, 0.0045, 0.125, 0, 0, 0, 8); cyl(G, 0xc9a24a, 0.0047, 0.0047, 0.010, 0, 0.01, 0, 8); cyl(G, 0xc9a24a, 0.0040, 0.0008, 0.014, 0, -0.069, 0, 8); },
    stamp: function (G) { bx(G, WOOD, 0.082, 0.016, 0.036, 0, 0.010, 0); bx(G, 0x7a1f1a, 0.080, 0.003, 0.034, 0, 0.0015, 0); cyl(G, WOOD, 0.010, 0.013, 0.050, 0, 0.043, 0, 10); cyl(G, 0x3a2616, 0.017, 0.015, 0.026, 0, 0.080, 0, 12); },
    duster: function (G) { bx(G, CLOTH, 0.17, 0.018, 0.13, 0, 0, 0, 0, 0.2); bx(G, 0xcabf86, 0.10, 0.016, 0.09, 0.03, 0.013, 0.01, 0, -0.35); },
    rake: function (G) { cyl(G, 0xa3825a, 0.014, 0.014, 1.65, 0, 0, 0, 8); const y = -0.84; bx(G, 0x5d6a55, 0.05, 0.05, 0.03, 0, y + 0.03, 0); for (let i = -5; i <= 5; i++) { bx(G, 0x5d6a55, 0.010, 0.24, 0.006, i * 0.026, y - 0.09, 0, 0, 0, i * 0.075); bx(G, 0x5d6a55, 0.010, 0.006, 0.05, i * 0.036, y - 0.205, 0.022); } bx(G, 0x5d6a55, 0.34, 0.014, 0.008, 0, y - 0.12, 0.004); },
    handset: function (G) { bx(G, BLACK, 0.030, 0.150, 0.022); bx(G, BLACK, 0.044, 0.046, 0.034, 0, 0.082, 0.006); bx(G, BLACK, 0.044, 0.046, 0.034, 0, -0.082, 0.006); cyl(G, 0x3a3c40, 0.016, 0.016, 0.003, 0, 0.082, 0.0245, 10, Math.PI / 2); },
    phone: function (G) { bx(G, BLACK, 0.17, 0.035, 0.20, 0, 0.0175, 0); bx(G, 0x2c2e33, 0.10, 0.006, 0.09, 0, 0.038, 0.03); for (let i = 0; i < 9; i++) bx(G, 0xd9d9d2, 0.018, 0.004, 0.015, -0.028 + (i % 3) * 0.028, 0.0425, 0.006 + Math.floor(i / 3) * 0.024); bx(G, 0x8c2b2b, 0.012, 0.004, 0.012, 0.06, 0.037, 0.07); },
    plate: function (G) { cyl(G, CHINA, 0.12, 0.085, 0.014, 0, 0.007, 0, 20); cyl(G, 0xb8863f, 0.055, 0.060, 0.03, 0.01, 0.028, 0, 12); bx(G, GREEN, 0.05, 0.02, 0.04, -0.055, 0.024, 0.02); },
    bowl: function (G) { cyl(G, STEEL, 0.13, 0.07, 0.10, 0, 0.05, 0, 18); cyl(G, 0xe9dcb4, 0.115, 0.115, 0.004, 0, 0.082, 0, 18); },
  };
  const POOL = {};
  let made = 0;
  function thing(kind, o) {
    const k = kind + (o ? ":" + o : ""), L = POOL[k] || (POOL[k] = []); let m = L.pop();
    if (!m) { m = new THREE.Group(); (MAKE[kind] || MAKE.folder)(m, o); m.userData.k = k; m.traverse(function (q) { q.userData.noCollide = true; if (q.isMesh) { q.castShadow = false; q.receiveShadow = true; } }); made++; }
    m.visible = true; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    return m;
  }
  function free(m) { if (!m) return; if (m.parent) m.parent.remove(m); const L = POOL[m.userData.k]; if (L && L.indexOf(m) < 0) L.push(m); }
  function root() { return CBZ.city && CBZ.city.arena && CBZ.city.arena.root || CBZ.scene; }
  // a thing put down in the world
  function put(kind, at, ry, o) { const m = thing(kind, o); root().add(m); m.position.set(at.x, at.y, at.z); m.rotation.set(0, ry || 0, 0); return m; }

  // ================================================================= HANDS
  // body units (a rig is drawn at its own scale: ws is world metres per unit)
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m4 = new THREE.Matrix4();
  const ws = function (ch) { ch.body.updateWorldMatrix(true, false); return ch.body.getWorldScale(_s).y || 1; };
  // the top of the table he sits at, in his own body's height (world y in ch._tblY)
  function topOf(m) { const ch = m.ch; if (!ch || ch._tblY == null) return m.hip + 0.30; ch.body.getWorldPosition(_v); _v.y = ch._tblY; return ch.body.worldToLocal(_v).y; }
  const HP = CBZ.charHandsPose;
  const OUT = [0.10, 0.12, 1];
  function pose(name, spec, o, nod, fn) {
    if (!HP) return;
    const f = HP(name, spec, o);
    if (nod == null && !fn) return;
    const w = function (ch, dt, sp) {
      const r = f(ch, dt, sp);
      if (nod != null && ch.neck) { ch._nod = damp(CBZ.now - (ch._nodT || 0) > 300 ? 0 : ch._nod || 0, nod, 5, dt); ch._nodT = CBZ.now; ch.neck.rotation.x = ch._nod; }
      if (fn && r !== false) fn(ch, dt, sp);
      return r;
    };
    CBZ.charPoses[name] = Object.assign(w, f);
  }
  const T = function (ch, dt) { return (ch._hdT = (ch._hdT || Math.random() * 9) + dt); };
  const SPEC = {
    // on his feet
    presFolder: [{ r: { at: (m, s) => [s * 0.07, m.hip + 0.33, m.front(m.hip + 0.36) + 0.085], fore: (s) => [s, -0.34, -0.16], hand: (s) => [OUT, [-s, 0.06, -0.10]] } }, { carry: true, oneArm: "r" }],
    presStack: [(function () { const A = { at: (m, s) => [s * 0.13, m.hip + 0.23, m.front(m.hip + 0.3) + 0.13], fore: (s) => [s * 0.62, 0.02, -0.80], hand: (s) => [[s * 0.2, -1, 0.35], [-s * 0.75, 0.05, 0.6]] }; return { l: A, r: A }; })(), { carry: true, busy: 2 }],
    presTray: [(function () { const A = { at: (m, s) => [s * 0.23, m.hip + 0.33, m.front(m.hip + 0.3) + 0.21], fore: (s) => [s * 0.20, -0.16, -1], hand: (s) => [[s * 0.12, -1, 0], [-s * 0.22, 0.02, 1]] }; return { l: A, r: A }; })(), { carry: true, busy: 2 }],
    presBox: [(function () { const A = { at: (m, s) => [s * 0.19, m.hip + 0.20, m.front(m.hip + 0.3) + 0.24], fore: (s) => [s * 0.42, 0.10, -0.9], hand: (s) => [[s * 0.45, -0.88, 0.1], [-s * 0.45, 0, 0.9]] }; return { l: A, r: A }; })(), { carry: true, busy: 2 }],
    presCam: [(function () { const A = { at: (m, s) => [s * 0.115, m.sh + 0.20, m.front(m.hip + 0.5) + 0.17], fore: (s) => [s * 0.42, -0.9, -0.05], hand: (s) => [[s * 0.85, -0.25, -0.35], [-s * 0.15, 0.35, 0.95]] }; return { l: A, r: A }; })(), { busy: 2 }],
    presCamLow: [(function () { const A = { at: (m, s) => [s * 0.105, m.hip + 0.32, m.front(m.hip + 0.3) + 0.13], fore: (s) => [s * 0.70, -0.05, -0.72], hand: (s) => [[s * 0.9, -0.35, 0.1], [-s * 0.3, 0.1, 0.95]] }; return { l: A, r: A }; })(), { carry: true, busy: 2 }],
    presPad: [{ l: { at: (m, s) => [s * 0.08, m.hip + 0.38, m.front(m.hip + 0.4) + 0.17], fore: (s) => [s * 0.80, -0.25, -0.50], hand: (s) => [[0.1 * s, -1, 0.15], [-s * 0.75, 0.05, 0.65]] },
      r: { at: (m, s) => [s * 0.10, m.hip + 0.445, m.front(m.hip + 0.4) + 0.17], fore: (s) => [s * 0.65, -0.16, -0.74], hand: (s) => [[s * 0.45, 0.8, -0.1], [-s * 0.62, -0.35, 0.70]] } }, { carry: true, busy: 2 }, 0.26, function (ch, dt) { const t = T(ch, dt), w = Math.max(0, Math.sin(t * 0.55)); if (ch.low.ra) ch.low.ra.rotation.x += Math.sin(t * 13) * 0.020 * w; ch.parts.ra.rotation.z += Math.sin(t * 2.1) * 0.02 * w; }],
    presLapels: [(function () { const A = { at: (m, s) => [s * 0.10, m.hip + 0.47, m.front(m.hip + 0.5) + 0.055], fore: (s) => [s * 0.68, -0.68, -0.10], hand: (s) => [[s * 0.2, 0.1, 1], [-s * 0.45, 0.85, 0]] }; return { l: A, r: A }; })(), { busy: 2 }],
    presTug: [(function () { const A = { at: (m, s) => [s * 0.13, m.hip + 0.12, m.front(m.hip + 0.12) + 0.050], fore: (s) => [s * 0.72, 0.60, -0.25], hand: (s) => [[s * 0.55, 0.1, 0.85], [-s * 0.2, -0.95, 0.1]] }; return { l: A, r: A }; })(), { busy: 2 }],
    presRaise: [{ r: { at: (m, s) => [s * 0.27, m.sh + 0.42, m.front(m.hip + 0.5) + 0.02], fore: (s) => [s * 0.06, -1, -0.02], hand: (s) => [[0, 0.05, -1], [s * 0.06, 1, 0.08]] },
      l: { at: (m, s) => [s * 0.11, m.hip + 0.15, m.front(m.hip + 0.2) + 0.20], fore: (s) => [s * 0.45, 0.30, -0.85], hand: (s) => [[s * 0.1, 1, 0.1], [-s * 0.4, -0.05, 1]] } }, { busy: 2 }, -0.03, function (ch, dt) { const t = T(ch, dt); ch.parts.ra.rotation.x += Math.sin(t * 7) * 0.018; ch.parts.ra.rotation.z += Math.sin(t * 3.1) * 0.03; }],
    // in a chair, at a table
    presTable: [{ l: { at: (m, s) => [s * 0.13, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.27], fore: (s) => [s * 0.62, 0.14, -0.78], hand: (s) => [[0, 1, 0.05], [-s * 0.8, -0.05, 0.6]] },
      r: { at: (m, s) => [s * 0.15, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.24], fore: (s) => [s * 0.62, 0.14, -0.78], hand: (s) => [[0, 1, 0.05], [-s * 0.8, -0.05, 0.6]] } }, {}],
    presRead: [{ l: { at: (m, s) => [s * 0.23, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.27], fore: (s) => [s * 0.45, 0.16, -0.86], hand: (s) => [[0, 1, 0.05], [-s * 0.35, -0.05, 0.93]] },
      r: { at: (m, s) => [s * 0.20, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.33], fore: (s) => [s * 0.40, 0.20, -0.86], hand: (s) => [[0, 1, 0.05], [-s * 0.42, -0.05, 0.90]] } }, {}, 0.30],
    presWrite: [{ l: { at: (m, s) => [s * 0.20, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.30], fore: (s) => [s * 0.45, 0.16, -0.86], hand: (s) => [[0, 1, 0.05], [-s * 0.55, -0.05, 0.82]] },
      r: { at: (m, s) => [s * 0.10, topOf(m) + 0.060, m.front(m.hip + 0.3) + 0.28], fore: (s) => [s * 0.42, 0.14, -0.88], hand: (s) => [[s * 0.55, 0.80, -0.05], [-s * 0.45, -0.28, 0.85]] } }, {}, 0.34, function (ch, dt) { const t = T(ch, dt), w = Math.sin(t * 0.7) > -0.45 ? 1 : 0; ch._wrK = damp(ch._wrK || 0, w, 5, dt); ch.low.ra.rotation.x += Math.sin(t * 15) * 0.016 * ch._wrK; ch.parts.ra.rotation.y += (((t * 0.28) % 1) - 0.5) * 0.10 * ch._wrK; }],
    presChin: [{ l: { at: (m, s) => [s * 0.02, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.22], fore: (s) => [s * 0.92, 0.10, -0.36], hand: (s) => [[0, 1, 0.05], [-s, -0.05, 0.1]] },
      r: { at: (m, s) => [s * 0.075, m.sh + 0.075, m.front(m.hip + 0.5) + 0.105], fore: (s) => [s * 0.36, -0.90, 0.22], hand: (s) => [[s * 0.5, -0.1, 0.85], [-s * 0.55, 0.80, -0.1]] } }, {}, 0.12],
    presSlap: [{ r: { at: (m, s) => [s * 0.14, topOf(m) + 0.20, m.front(m.hip + 0.3) + 0.30], fore: (s) => [s * 0.35, -0.10, -0.93], hand: (s) => [[0, 1, -0.1], [-s * 0.2, 0.15, 1]] },
      l: { at: (m, s) => [s * 0.15, topOf(m) + 0.035, m.front(m.hip + 0.3) + 0.24], fore: (s) => [s * 0.62, 0.14, -0.78], hand: (s) => [[0, 1, 0.05], [-s * 0.8, -0.05, 0.6]] } }, {}],
    // in a chair with nothing before him
    presLap: [(function () { const A = { at: (m, s) => [s * 0.115, m.hip + 0.13, m.front(m.hip + 0.2) + 0.17], fore: (s) => [s * 0.50, 0.42, -0.75], hand: (s) => [[s * 0.1, 1, 0.1], [-s * 0.45, -0.1, 0.9]] }; return { l: A, r: A }; })(), {}],
    presLapPad: [{ l: { at: (m, s) => [s * 0.10, m.hip + 0.20, m.front(m.hip + 0.2) + 0.21], fore: (s) => [s * 0.60, 0.20, -0.78], hand: (s) => [[s * 0.15, -1, 0.1], [-s * 0.6, 0.05, 0.8]] },
      r: { at: (m, s) => [s * 0.10, m.hip + 0.265, m.front(m.hip + 0.2) + 0.20], fore: (s) => [s * 0.50, 0.10, -0.85], hand: (s) => [[s * 0.45, 0.85, -0.1], [-s * 0.55, -0.35, 0.75]] } }, {}, 0.32, function (ch, dt) { const t = T(ch, dt), w = Math.max(0, Math.sin(t * 0.6 + 0.8)); ch.low.ra.rotation.x += Math.sin(t * 14) * 0.018 * w; }],
    presSip: [{ r: { at: (m, s) => [s * 0.07, m.sh + 0.115, m.front(m.hip + 0.5) + 0.150], fore: (s) => [s * 0.72, -0.68, 0.02], hand: (s) => [[s * 0.95, 0.1, 0.15], [-s * 0.45, 0.1, -0.85]] } }, { oneArm: "r" }, -0.10],
    presClap: [(function () { const A = { at: (m, s) => [s * 0.050, m.hip + 0.42, m.front(m.hip + 0.42) + 0.20], fore: (s) => [s * 0.80, -0.30, -0.52], hand: (s) => [[s * 0.95, 0.15, 0.15], [-s * 0.10, 0.80, 0.58]] }; return { l: A, r: A }; })(), { busy: 2 }, null, function (ch, dt) { const t = T(ch, dt), w = 0.5 + 0.5 * Math.cos(t * 21), o = w * w * 0.17; ch.parts.la.rotation.z += o; ch.parts.ra.rotation.z -= o; const n = Math.floor(t * 21 / 6.2832); if (n !== ch._clapN) { ch._clapN = n; if (n % 2 && ch.group) sfx("click", { x: ch.group.position.x, y: ch.group.position.y + 1.2, z: ch.group.position.z }, 0.10); } }],
    presDust: [{ r: { at: (m, s) => [s * 0.16, m.hip + 0.26, m.front(m.hip + 0.3) + 0.20], fore: (s) => [s * 0.40, 0.10, -0.90], hand: (s) => [[s * 0.2, 0.95, 0.1], [-s * 0.30, -0.05, 0.95]] } }, { carry: true, oneArm: "r" }],
    presMug: [{ r: { at: (m, s) => [s * 0.17, m.hip + 0.34, m.front(m.hip + 0.3) + 0.17], fore: (s) => [s * 0.34, -0.22, -0.92], hand: (s) => [[s * 0.98, 0.1, 0.1], [-s * 0.30, 0.02, 0.95]] } }, { carry: true, oneArm: "r" }],
  };
  for (const k in SPEC) pose(k, SPEC[k][0], SPEC[k][1], SPEC[k][2], SPEC[k][3]);

  /* ON THE TELEPHONE: the receiver at his ear (entities/carry.js phone), the other hand on the table before him if he sits at one. */
  CBZ.charPoses.presPhone = Object.assign(function (ch, dt) {
    if (ch.sitting && ch.parts.la) { const r = ch.parts.la.rotation, J = ch.low && ch.low.la; r.x = damp(r.x, ch._tblY != null ? -0.92 : -0.55, 7, dt); r.y = damp(r.y, 0.30, 7, dt); r.z = damp(r.z, 0.04, 7, dt); if (J) J.rotation.x = damp(J.rotation.x, ch._tblY != null ? -0.78 : -0.9, 7, dt); }
    if (CBZ.carry && ch._ph && ch._ph.base === "handset") CBZ.carry.phone(ch, "ear", { prop: ch._ph.mesh, side: "r" });
  }, { oneArm: "r", twist: true });
  /* RAKING: both hands on the shaft, the pull made with the back. The stroke is the
     body's; the rake is where the hands are (tickHold), its head on the grass. */
  const RAKE = function (t) { const u = (t * 0.42) % 1; return u < 0.38 ? smooth(u / 0.38) : u < 0.46 ? 1 : 1 - smooth((u - 0.46) / 0.54); };      // 1: reached out, 0: drawn in
  (function () {
    const f = HP && HP("presRake", {
      r: { at: (m, s) => [s * 0.02, m.hip + 0.44, m.front(m.hip + 0.44) + 0.10], fore: (s) => [s * 0.80, -0.30, -0.42], hand: (s) => [[s * 0.30, 0.20, 0.90], [-s * 0.75, 0.20, 0.35]] },
      l: { at: (m, s) => [s * 0.08, m.hip + 0.13, m.front(m.hip + 0.2) + 0.30], fore: (s) => [s * 0.42, 0.30, -0.84], hand: (s) => [[s * 0.70, 0.55, 0.15], [-s * 0.45, -0.10, 0.88]] } }, { busy: 2 });
    if (!f) return;
    CBZ.charPoses.presRake = Object.assign(function (ch, dt, sp) { const r = f(ch, dt, sp), k = RAKE(T(ch, dt)); if (r !== false) { ch.parts.la.rotation.x -= 0.30 * k; ch.parts.ra.rotation.x -= 0.24 * k; ch._rkB = CBZ.now - (ch._rkT || 0) > 300 ? 0 : Math.min(1, (ch._rkB || 0) + dt); ch._rkT = CBZ.now; ch.body.rotation.x = (0.10 + 0.16 * k) * ch._rkB; ch._rakeK = k; if (ch.neck) ch.neck.rotation.x = (0.30 - 0.10 * k) * ch._rkB; } return r; }, f);
  })();

  // ---- where each thing sits on the body that carries it: m = { hip, sh, front(y) } in body units, u = units a metre
  const HELD = {
    folder: { pose: "presFolder", at: (m, u) => [-0.03, m.hip + 0.40, m.front(m.hip + 0.40) + 0.012 * u, -0.06, 0, 0.10] },
    stack: { pose: "presStack", at: (m, u) => [0, m.hip + 0.22 + 0.165 * u, m.front(m.hip + 0.40) + 0.040 * u, -0.10, 0, 0] },
    tray: { pose: "presTray", at: (m, u) => [0, m.hip + 0.33 + 0.034 * u, m.front(m.hip + 0.3) + 0.155 * u + 0.02, 0, Math.PI, 0] },
    box: { pose: "presBox", at: (m, u) => [0, m.hip + 0.20 + 0.012 * u, m.front(m.hip + 0.3) + 0.145 * u + 0.01, 0, 0, 0] },
    camera: { pose: "presCamLow", at: (m, u) => [0, m.hip + 0.34, m.front(m.hip + 0.3) + 0.10, 0.25, 0, 0] },
    cameraUp: { of: "camera", pose: "presCam", at: (m, u) => [0, m.sh + 0.25, m.front(m.hip + 0.5) + 0.125, 0, 0, 0] },
    pad: { pose: "presPad", at: (m, u) => [0.02, m.hip + 0.415, m.front(m.hip + 0.4) + 0.19, 0.55, 0.15, 0] },
    lapPad: { of: "pad", pose: null, at: (m, u) => [0.01, m.hip + 0.225, m.front(m.hip + 0.2) + 0.235, 0.30, 0.1, 0] },
    handset: { pose: "presPhone", ear: true, at: () => [0, 0, 0, 0, 0, 0] },
    rake: { pose: "presRake", shaft: true, at: () => [0, 0, 0, 0, 0, 0] },
    duster: { pose: "presDust", palm: "r", at: () => [0, 0, 0, 0, 0, 0] },
    mug: { pose: "presMug", hand: "r", at: (m, u) => [0, 0, 0, 0, 0, 0] },
  };
  function meas(ch) {
    const S = ch.torsoShape; if (!S) return null;
    const CA = CBZ.charArmTo;
    return { hip: S.hipY, sh: S.shoulderY, front: function (y) { const f = CA && CA.bodyFront ? CA.bodyFront(ch, 0.06, y) : null; return f != null && isFinite(f) ? f : 0.16; } };
  }
  function seatOn(ch, mesh, H) {
    const m = meas(ch); if (!m) return false;
    const u = 1 / ws(ch), a = H.at(m, u);
    ch.body.add(mesh); mesh.position.set(a[0], a[1], a[2]); mesh.rotation.set(a[3], a[4], a[5]); mesh.scale.setScalar(u);
    return true;
  }
  const chOf = function (p) { return p && (p.char || p.ch) || null; };
  // he takes it up (kind, or "kind:look"), or puts on another way of holding the same thing
  function carry(p, kind) {
    const ch = chOf(p); if (!ch || !ch.body) return null;
    const pr = String(kind).split(":"), H = HELD[pr[0]] || HELD.folder, base = H.of || pr[0], C = ch._ph;
    let mesh = C && C.base === base ? C.mesh : null;
    if (!mesh) { drop(p); mesh = thing(base, pr[1]); }
    if (H.ear) { if (!CBZ.carry) { free(mesh); return null; } mesh.userData.hold = CBZ.carry.receiver(0.032, 0.21, 0.022, 0.0135); mesh.scale.setScalar(1); }
    else if (!seatOn(ch, mesh, H)) { free(mesh); return null; }
    ch._ph = { mesh: mesh, base: base, kind: pr[0], pose: H.pose, look: pr[1] || null };
    if (H.pose) { if (ch.sitting && p._propSeat) ch.sitPose = H.pose; else ch.pose = H.pose; }
    if (HOLD.indexOf(p) < 0) HOLD.push(p);
    return mesh;
  }
  function drop(p, keep) {
    const ch = chOf(p), C = ch && ch._ph; if (!C) return null;
    ch._ph = null; if (C.pose && ch.pose === C.pose) ch.pose = null; if (C.pose && ch.sitPose === C.pose) ch.sitPose = ch._tblY != null ? "presTable" : "presLap";
    if (C.base === "handset" && CBZ.carry) CBZ.carry.drop(ch, C.mesh, { leave: true });
    const i = HOLD.indexOf(p); if (i >= 0) HOLD.splice(i, 1);
    if (keep) return C.mesh;
    free(C.mesh); return null;
  }
  const holding = function (p) { const ch = chOf(p); return ch && ch._ph ? ch._ph.base : null; };
  const HOLD = [];
  // what he carries falls with him and is not left hanging in the air
  function tickHold() {
    for (let i = HOLD.length - 1; i >= 0; i--) {
      const p = HOLD[i], ch = chOf(p);
      if (!ch || !ch._ph) { HOLD.splice(i, 1); continue; }
      if (p.dead || p.ko > 0 || p._recycled || !p.group || !p.group.parent) {
        if ((p.dead || p.ko > 0) && p.group && p.group.parent) spill(p); else drop(p);
        continue;
      }
      if (ch._ph.pose && !ch.pose && !ch.sitting) ch.pose = ch._ph.pose;           // (something else had his arms a moment)
      const H = HELD[ch._ph.kind]; if (H.hand) handProp(ch, ch._ph.mesh); else if (H.shaft) shaftProp(ch, ch._ph.mesh); else if (H.palm) palmProp(ch, ch._ph.mesh);
    }
  }
  const LITTER = [];
  // he is down: what he had lies beside him until nobody looks (it does not blink out of his hand)
  function spill(p) {
    const ch = chOf(p), C = ch && ch._ph; if (!C) return;
    if (!p.pos || C.base === "handset") { drop(p); return; }
    const at = { x: p.pos.x + 0.4, y: (p.pos.y || 0) + 0.01, z: p.pos.z + 0.2 };
    let m = drop(p, true);
    if (C.base === "folder" || C.base === "stack") { free(m); m = put("shut", at, 0.7); }
    else { root().add(m); m.position.set(at.x, at.y, at.z); m.rotation.set(C.base === "rake" ? Math.PI / 2 : 0, 0.7, 0); m.scale.setScalar(1); }
    LITTER.push({ m: m, t: 90 });
  }
  // a mug stands upright in the fist that has it
  function handProp(ch, mesh) {
    if (!CBZ.charGripAt || !CBZ.charGripAt(ch, "r", _w)) return;
    ch.body.worldToLocal(_w); mesh.position.copy(_w); mesh.position.y -= 0.045 / ws(ch);
  }

  // a rake lies through both fists, its head on the ground before him (the thing's own shaft is its y)
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function shaftProp(ch, mesh) {
    if (!CBZ.charGripAt || !CBZ.charGripAt(ch, "r", _a) || !CBZ.charGripAt(ch, "l", _b)) return;
    ch.body.worldToLocal(_a); ch.body.worldToLocal(_b); _w.copy(_a).sub(_b); if (_w.lengthSq() < 1e-6) return; _w.normalize(); mesh.quaternion.setFromUnitVectors(UP, _w); const u = 1 / ws(ch); mesh.position.copy(_a).addScaledVector(_w, -0.62 * u);
  }
  // a cloth is under the palm
  function palmProp(ch, mesh) {
    if (!CBZ.charGripAt || !CBZ.charGripAt(ch, "r", _w)) return; ch.body.worldToLocal(_w); mesh.position.copy(_w); mesh.position.y -= 0.022 / ws(ch);
  }

  // ================================================================= TOUCH
  /* One hand to one place in the world and back. o: { arm, at {x,y,z} or fn(out),
     n, f (world: the back of the hand, the fingers), into, hold, out (s), grip,
     bump(t) metres along n, touch(), end() }. After everybody's arms are posed. */
  const REACH = [];
  const _pt = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3();
  function touch(p, o) {
    const ch = chOf(p);
    // (nobody there any more: what it was for still happens)
    if (!ch || !CBZ.charArmTo || !CBZ.charArmTo.plant) { if (o.touch) o.touch(); if (o.end) o.end(); return null; }
    for (let i = REACH.length - 1; i >= 0; i--) if (REACH[i].ch === ch && REACH[i].arm === (o.arm || "r")) finish(REACH[i], i);
    const R = { p: p, ch: ch, arm: o.arm || "r", o: o, t: 0, into: o.into || 0.42, hold: o.hold == null ? 0.12 : o.hold, out: o.out || 0.42, hit: false, err: null };
    REACH.push(R); return R;
  }
  function finish(R, i) {
    REACH.splice(i, 1);
    try { CBZ.charArmTo.contactRelease(R.ch, R.arm, "relaxed"); } catch (e) {}
    if (!R.hit && R.o.touch) { R.hit = true; try { R.o.touch(); } catch (e) { console.warn("[presBody]", e); } }
    if (R.o.end) { try { R.o.end(R); } catch (e) { console.warn("[presBody]", e); } }
  }
  function tickReach(dt) {
    for (let i = REACH.length - 1; i >= 0; i--) {
      const R = REACH[i], o = R.o, p = R.p;
      R.t += dt;
      const gone = p.dead || p.ko > 0 || !R.ch.group || !R.ch.group.parent, T0 = R.into + R.hold + R.out;
      if (gone || R.t >= T0) { finish(R, i); continue; }
      const k = R.t < R.into ? smooth(R.t / R.into) : R.t < R.into + R.hold ? 1 : smooth((T0 - R.t) / R.out);
      if (typeof o.at === "function") o.at(_pt, R); else _pt.set(o.at.x, o.at.y, o.at.z);
      if (typeof o.n === "function") o.n(_n, R); else _n.set(o.n.x, o.n.y, o.n.z);
      if (typeof o.f === "function") o.f(_f, R); else _f.set(o.f.x, o.f.y, o.f.z);
      if (o.bump) _pt.addScaledVector(_n, o.bump(R.t - R.into));
      if (CBZ.camera && _w.setFromMatrixPosition(CBZ.camera.matrixWorld).distanceTo(_pt) < 34) { try { const e = CBZ.charArmTo.plant(R.ch, _pt, R.arm, _n, _f, k, o.grip || "grip"); if (k >= 1) R.err = e; } catch (e) {} }
      if (o.step) o.step(k, R);
      if (!R.hit && R.t >= R.into) { R.hit = true; if (o.touch) { try { o.touch(R); } catch (e) { console.warn("[presBody]", e); } } }
    }
  }
  const fwd = function (p) { const a = p && p.group ? p.group.rotation.y : 0; return { x: Math.sin(a), y: 0, z: Math.cos(a) }; };

  /* A FOLDER LAID ON A DESK: out of the arm, over, down flat, the hand on its near
     edge until it lies, and off it. at: its middle, on the top; ry: how it lies. */
  function layDown(p, at, ry, o) {
    o = o || {}; const ch = chOf(p), C = ch && ch._ph;
    const mesh = C ? C.mesh : null;
    if (!mesh) { if (o.touch) o.touch(); if (o.end) o.end(); return null; }
    const from = new THREE.Vector3(), fq = new THREE.Quaternion(), tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, ry || 0, 0, "YXZ")), to = new THREE.Vector3(at.x, at.y + 0.008, at.z);
    if (o.flat) tq.setFromEuler(new THREE.Euler(0, ry || 0, 0));
    mesh.updateWorldMatrix(true, false); mesh.matrixWorld.decompose(from, fq, _s);
    const keep = drop(p, true); root().add(keep); keep.position.copy(from); keep.quaternion.copy(fq); keep.scale.set(1, 1, 1);
    if (keep.parent && keep.parent.matrixWorld) { root().updateWorldMatrix(true, false); }
    const F = fwd(p);
    const done = function () { if (keep.parent && !o.leave) free(keep); };
    const placeAt = function (k) {
      const e = smooth(k); keep.position.lerpVectors(from, to, e); keep.position.y += Math.sin(e * Math.PI) * 0.09; keep.quaternion.slerpQuaternions(fq, tq, smooth(Math.min(1, k * 1.25)));
    };
    const R = touch(p, { arm: "r", into: o.into || 0.75, hold: 0.22, out: 0.5, grip: "plant",
      n: { x: 0, y: 1, z: 0 }, f: { x: F.x, y: -0.05, z: F.z },
      at: function (out, R2) { out.copy(R2.hit ? to : keep.position); out.x -= F.x * (0.09 + (o.edge || 0)); out.z -= F.z * (0.09 + (o.edge || 0)); out.y = Math.max(out.y, 0) + (R2.hit ? 0.012 : 0.02); },
      step: function (k, R2) { if (!R2.hit) placeAt(Math.min(1, R2.t / R2.into)); },
      touch: function () { placeAt(1); sfx("paper", at, 0.4); done(); if (o.touch) o.touch(o.leave ? keep : null); },
      end: function (R2) { if (o.end) o.end(R2); } });
    if (!R) done();
    return R;
  }
  /* and picked up off one: the hand goes to it, takes it, and it comes to his ribs */
  function take(p, at, ry, kind, o) {
    o = o || {}; const F = fwd(p), to = new THREE.Vector3(at.x, at.y + 0.008, at.z);
    let mesh = null, t = 0; const from = new THREE.Vector3(), fq = new THREE.Quaternion(), wq = new THREE.Quaternion(), wp = new THREE.Vector3();
    return touch(p, { arm: "r", into: 0.5, hold: 0.55, out: 0.25, grip: "plant", n: { x: 0, y: 1, z: 0 }, f: { x: F.x, y: -0.05, z: F.z },
      at: function (out, R) { if (!R.hit) { out.copy(to); out.x -= F.x * 0.09; out.z -= F.z * 0.09; } else { mesh.getWorldPosition(out); out.x -= F.x * 0.02; out.z -= F.z * 0.02; } },
      touch: function () {
        if (o.touch) o.touch(); sfx("paper", at, 0.35);
        mesh = carry(p, kind || "folder"); if (!mesh) { mesh = thing("folder"); return; }
        from.copy(to); fq.setFromEuler(new THREE.Euler(-Math.PI / 2, ry || 0, 0, "YXZ")); t = 0;
      },
      step: function (k, R) {
        if (!R.hit || !mesh || !mesh.parent) return; t = Math.min(1, (R.t - R.into) / 0.7); const e = smooth(t), par = mesh.parent;
        if (mesh._home == null) { mesh._home = [mesh.position.clone(), mesh.quaternion.clone()]; }
        par.updateWorldMatrix(true, false); wp.copy(from).applyMatrix4(_m4.copy(par.matrixWorld).invert()); par.getWorldQuaternion(_q); wq.copy(_q).invert().multiply(fq);
        mesh.position.lerpVectors(wp, mesh._home[0], e); mesh.quaternion.slerpQuaternions(wq, mesh._home[1], e);
      },
      end: function (R) { if (mesh && mesh._home) { mesh.position.copy(mesh._home[0]); mesh.quaternion.copy(mesh._home[1]); mesh._home = null; } if (o.end) o.end(R); } });
  }
  /* A CUP SET DOWN (or taken away): a fist round it from the side, over, and level all the way.
     mesh: in the world already; from, to: its foot. The hand goes to it first when `fetch`. */
  function setDown(p, mesh, from, to, o) {
    o = o || {}; const F = fwd(p), side = o.arm === "l" ? 1 : -1, n = { x: F.z * side, y: 0.15, z: -F.x * side }, a = new THREE.Vector3(from.x, from.y, from.z), b = new THREE.Vector3(to.x, to.y, to.z), h = o.grab || 0.045; mesh.position.copy(a);
    const go = o.fetch ? 0.45 : 0, into = go + (o.into || 0.8);
    return touch(p, { arm: o.arm || "r", into: into, hold: 0.16, out: 0.5, grip: "grip", n: n, f: F, at: function (out) { out.copy(mesh.position); out.y += h; out.x += n.x * 0.03; out.z += n.z * 0.03; },
      step: function (k, R) { if (R.hit) return; const e = smooth((R.t - go) / (into - go)); mesh.position.lerpVectors(a, b, e); mesh.position.y += Math.sin(e * Math.PI) * 0.07; },
      touch: function () { mesh.position.copy(b); sfx("glass", b, 0.22); if (o.touch) o.touch(mesh); }, end: o.end });
  }
  /* A SURFACE WIPED: the palm flat on it, small circles that wander along it (len metres along `along`). */
  function wipe(p, at, secs, o) {
    o = o || {}; const F = fwd(p), al = o.along || { x: F.z, z: -F.x }, len = o.len || 0.34, r = 0.055; let was = 0;
    return touch(p, { arm: "r", into: 0.5, hold: secs || 3.4, out: 0.5, grip: "plant", n: { x: 0, y: 1, z: 0 }, f: F, at: function (out, R) { const u = Math.max(0, R.t - R.into), a = u * 6.6, k = Math.sin(u * 0.9) * len / 2; out.set(at.x + al.x * (k + Math.cos(a) * r) + F.x * Math.sin(a) * r, at.y + 0.012, at.z + al.z * (k + Math.cos(a) * r) + F.z * Math.sin(a) * r); },
      step: function (k, R) { const n = Math.floor(Math.max(0, R.t - R.into) / 0.95); if (n > was) { was = n; sfx("cloth", at, 0.12); } }, end: o.end });
  }
  // from one to another: both hands on it a moment, and it is the other's
  function give(p, q, o) {
    o = o || {}; const C = chOf(p) && chOf(p)._ph; if (!C || !q || !q.pos) { if (o.end) o.end(); return null; }
    const kind = C.base + (C.look ? ":" + C.look : "");
    const mid = { x: (p.pos.x + q.pos.x) / 2, y: ((p.pos.y || 0) + (q.pos.y || 0)) / 2 + 1.10, z: (p.pos.z + q.pos.z) / 2 };
    const A = fwd(p), B = fwd(q);
    touch(q, { arm: "r", into: 0.62, hold: 0.30, out: 0.55, at: { x: mid.x - B.x * 0.07, y: mid.y, z: mid.z - B.z * 0.07 }, n: { x: -B.z, y: 0.1, z: B.x }, f: B });
    return layDown(p, { x: mid.x, y: mid.y, z: mid.z }, Math.atan2(A.x, A.z) + Math.PI, { into: 0.62, edge: 0, touch: function () { carry(q, kind); }, end: o.end });
  }
  // three knuckles on a door
  function knock(p, at, n, o) {
    o = o || {}; let raps = -1;
    return touch(p, { arm: o.arm || "r", into: 0.40, hold: 0.95, out: 0.45, grip: "grip", at: { x: at.x, y: at.y, z: at.z }, n: { x: 0, y: 1, z: 0 }, f: { x: -n.x, y: 0.1, z: -n.z },
      n2: n, step: function (k, R) { const u = R.t - R.into; if (u > 0 && u < 0.92) { const i = Math.floor(u / 0.29); if (i > raps && i < 3) { raps = i; sfx("thud", at, 0.55); } } },
      bump: null, end: o.end });
  }
  /* HE POINTS AT SOMETHING: the arm out along the line to it, held while he says it. */
  function point(p, at, secs, o) {
    const ch = chOf(p); if (!ch || !ch.torsoShape || !ch.body) return null; o = o || {}; const arm = o.arm || "r", sh = new THREE.Vector3(), d = new THREE.Vector3();
    const dir = function () { const part = ch.parts[arm === "l" ? "la" : "ra"]; if (part) part.getWorldPosition(sh); d.set(at.x - sh.x, at.y - sh.y, at.z - sh.z); return d.normalize(); };
    return touch(p, { arm: arm, into: 0.45, hold: secs || 1.4, out: 0.5, grip: "point", at: function (out) { dir(); out.copy(sh).addScaledVector(d, 0.60 + Math.sin((CBZ.now || 0) * 0.004) * 0.006); }, n: function (out) { out.set(0, 1, 0); }, f: function (out) { out.copy(dir()); }, end: o.end });
  }
  /* A HANDSHAKE: they stand a metre apart, the hands meet between them, three times up
     and down, and let go. Yours too, if one of them is you. */
  const CLASP = 1.02;
  // you, as a body the hands can be asked of
  function you() { const c = CBZ.playerChar; return c && c.group ? { pos: CBZ.player.pos, char: c, group: c.group } : null; }
  function shake(p, q, o) {
    o = o || {}; let n = 0; const end = function () { if (++n === 2 && o.end) o.end(); }; if (!p || !q || !p.pos || !q.pos) { if (o.end) o.end(); return; }
    const hand = function (a, b) {
      const dir = function (out) { const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, l = Math.hypot(dx, dz) || 1; return out.set(dx / l, 0.12, dz / l); };
      return touch(a, { arm: "r", into: 0.42, hold: 0.95, out: 0.45, f: dir, n: function (out) { dir(out); return out.set(-out.z, 0.05, out.x); },
        at: function (out, R) { const u = R.t - R.into, y = ((a.pos.y || 0) + (b.pos.y || 0)) / 2 + CLASP + (u > 0 && u < 0.85 ? Math.sin(u * 22) * 0.022 * (1 - u) : 0); out.set((a.pos.x + b.pos.x) / 2, y, (a.pos.z + b.pos.z) / 2); }, end: end });
    };
    const A = p === CBZ.player ? you() || p : p, B = q === CBZ.player ? you() || q : q;
    hand(A, B); hand(B, A); sfx("cloth", p.pos, 0.3);
  }

  // ================================================================== CAST
  const LIST = [];                                   // everybody of ours who has a body: A records
  const POSTED = "president:house";
  const live = function (A) { const p = A && A.p; return !!(p && !p.dead && !p._recycled && p.group && p.group.parent); };
  const fit = function (A) { return live(A) && !(A.p.ko > 0) && A.p.state !== "flee" && A.p.state !== "surrender" && A.p.state !== "fight" && !A.p.restraint; };
  const unseen = function (q, far) { try { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen({ x: q.x, y: q.y || 0, z: q.z }, far); } catch (e) { return true; } };
  function mint(key, gd) {
    const r = CBZ.seedStream ? CBZ.seedStream("president:house:" + key) : Math.random; const gender = gd || (r() < 0.5 ? "f" : "m");
    return { gender: gender, name: CBZ.cityMintName ? CBZ.cityMintName(r, gender) : key };
  }
  // a person, before he has a body. o: { key, title, job, archetype, gender, name, sid }
  function hire(o) {
    const w = o.name ? { gender: o.gender || "m", name: o.name } : mint(o.key, o.gender);
    return Object.assign({ p: null, st: "off", at: null, face: null, seat: null, mood: 0.6, tired: 0, dead: false, lent: false }, o, w);
  }
  function whole(p) { try { if (CBZ.cityPersonWake) CBZ.cityPersonWake(p, true); } catch (e) {} }
  /* he comes into the world at the first of these spots nobody can see */
  function come(A, spots, o) {
    if (live(A)) return true; if (A.dead || !CBZ.cityPostNpc) return false;
    o = o || {}; spots = Array.isArray(spots) ? spots : [spots];
    let at = null; for (const q of spots) if (q && (o.force || unseen(q))) { at = q; break; }
    if (!at) return false;
    let p = null;
    try { p = CBZ.cityPostNpc(at.x, at.z, { src: POSTED, job: A.job || "staff", archetype: A.archetype || "professional", gender: A.gender, armed: false, aggr: 0.05, wealth: A.wealth || 0.6, pin: true, floorY: at.y || 0, face: at.face || 0, outfit: A.outfit }); } catch (e) { p = null; }
    if (!p) return false;
    adopt(A, p); p.name = A.name; p.nameKnown = true; p.organization = "state"; p._stateStaff = true; p._iOnly = true; if (!p._presStaff) p._presStaff = "house";
    if (CBZ.brain && CBZ.brain.employ) { try { CBZ.brain.employ(p, { by: "president", title: A.title || "Staff", side: "state" }); } catch (e) {} }
    A.st = "stand"; A.face = at.face != null ? at.face : null; A.mine = true;
    if (A.wire) { try { A.wire(p); } catch (e) { console.warn("[presBody]", e); } }
    return true;
  }
  // somebody else's body, for the length of a scene (the Chief, the Vice President)
  function adopt(A, p) { A.p = p; p._presCast = A; whole(p); if (LIST.indexOf(A) < 0) LIST.push(A); A.st = "stand"; A.mine = false; }
  function release(A) { const p = A.p; if (p) { drop(p); if (p._presCast === A) p._presCast = null; const ch = chOf(p); if (ch) { ch.sitPose = null; ch._tblY = null; } } const i = LIST.indexOf(A); if (i >= 0) LIST.splice(i, 1); A.p = null; A.st = "off"; A.seat = null; }
  function unpost(p) { try { if (CBZ.cityUnpostNpc) { CBZ.cityUnpostNpc(p); return; } } catch (e) {} try { if (p.group && p.group.parent) p.group.parent.remove(p.group); } catch (e) {} }
  // out of the world, where nobody sees it (true: gone)
  function vanish(A, force) {
    const p = A.p; if (!p) return true; if (p.dead) { spill(p); release(A); return true; }
    if (!force && !unseen(p.pos)) return false;
    if (CBZ.propSeatRelease) { try { CBZ.propSeatRelease(p); } catch (e) {} }
    const O = PO(); if (O && O.walkCancel) O.walkCancel(p);
    const mine = A.mine; release(A); if (mine) unpost(p); return true;
  }
  // he goes: down, out of the wing's door, off the grounds (systems/leave.js)
  function go(A, tag) {
    const p = A.p; if (!p) return; const mine = A.mine, carryOn = holding(p); if (!mine) { release(A); return; }
    if (vanish(A)) return;
    const ch = chOf(p); if (ch) { ch.sitPose = null; }
    const keep = carryOn ? chOf(p)._ph : null; if (keep) { const k = keep.kind + (keep.look ? ":" + keep.look : ""); release(A); carry(p, k); } else release(A);
    const O = PO();
    const off = function (q) { drop(q); unpost(q); };
    if (ch && ch.sitting && CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} }
    if (O && O.leaveHouse) O.leaveHouse(p, tag || "presstaff", { remove: off }); else off(p);
  }

  function walk(A, to, done, o) {
    const O = PO(), p = A.p; o = o || {}; if (!fit(A) || !O || !O.walkHouse) { if (done) done(false); return false; }
    if (Math.hypot(p.pos.x - to.x, p.pos.z - to.z) < 0.5 && Math.abs((p.pos.y || 0) - (to.y || 0)) < 0.8) { if (to.face != null) A.face = to.face; if (done) done(true); return true; }
    A.st = "walk"; A.face = null; A.to = to;
    const ok = O.walkHouse(p, { x: to.x, y: to.y || 0, z: to.z }, { tag: "house:" + A.key, speed: o.speed || A.pace || undefined, done: function (ok2) {
      if (A.p !== p) return; A.st = "stand";
      if (!ok2 && live(A) && unseen(p.pos) && unseen(to)) { p.pos.x = to.x; p.pos.z = to.z; p.pos.y = to.y || 0; ok2 = true; }     // (nobody saw what stood in his way)
      if (ok2 && to.face != null) A.face = to.face;
      if (done) done(ok2);
    } });
    return ok;
  }
  function turn(A, at) { if (!live(A)) return; A.face = typeof at === "number" ? at : Math.atan2(at.x - A.p.pos.x, at.z - A.p.pos.z); }
  function sit(A, seat, done, o) {
    o = o || {}; const p = A.p; if (!fit(A) || !seat || !CBZ.propSit) { if (done) done(false); return false; }
    const busy = seat.occupant && seat.occupant !== p && !seat.occupant.dead; if (busy) { if (done) done(false); return false; }
    const e = CBZ.propEntryPoint ? CBZ.propEntryPoint(seat) : null, q = e && e.ok ? { x: e.x, y: seat.y, z: e.z } : { x: seat.x + Math.sin(seat.face) * 0.5, y: seat.y, z: seat.z + Math.cos(seat.face) * 0.5 };
    const down = function (inst) {
      if (A.p !== p || p.dead) { if (done) done(false); return; }
      let ok = false; try { ok = CBZ.propSit(p, seat, { instant: !!inst }); } catch (er) { ok = false; }
      p.controlled = true; A.face = null; A.seat = ok ? seat : null; A.st = ok ? "sit" : "stand"; const ch = chOf(p);
      if (ok && ch) { ch._tblY = o.table != null ? o.table : null; ch.sitPose = null; A.sitP = o.pose || (o.table != null ? "presTable" : "presLap"); A.sitT = inst ? 0.3 : 1.05; if (!inst) sfx("cloth", p.pos, 0.3); }
      if (done) done(ok);
    };
    if (o.instant) { down(true); return true; }
    return walk(A, q, function (ok) { if (!ok && hyp(p.pos, q) > 1.4) { if (done) done(false); return; } down(false); }, o);
  }
  function stand(A) {
    const p = A.p; if (!live(A)) return; const ch = chOf(p);
    A.sitP = null; if (ch) { ch.sitPose = null; } if (A.st === "sit" && CBZ.propStand) { try { CBZ.propStand(p); } catch (e) {} }
    A.seat = null; A.st = "stand"; p.controlled = true;
  }
  const upYet = function (A) { const ch = chOf(A.p), M = CBZ.moves; return !live(A) || (!(ch && ch.sitting) && !(M && M.busy && M.busy(A.p))); };
  function setPose(A, name) { const ch = chOf(A.p); if (!ch) return; if (A.st === "sit") { const n = name || (ch._tblY != null ? "presTable" : "presLap"); if (A.sitP) A.sitP = n; else ch.sitPose = n; } else if (ch._ph && ch._ph.pose) return; else ch.pose = name || null; }
  // a pose for a while, then back to what he did
  function pulse(A, name, secs) { const was = A.st === "sit" ? chOf(A.p) && chOf(A.p).sitPose : null; setPose(A, name); PULSE.push({ A: A, p: A.p, name: name, t: secs, was: was }); }
  const PULSE = [];
  /* HOW THEY SAY IT TO YOU: every line is written for a man; "@he", "@his", "@him" and
     "@himself" in it are you, seen by somebody else. For a woman in the chair it is ma'am. */
  const lady = function () { return ((CBZ.player && CBZ.player.gender) || g.playerGender) === "f"; };
  const HER = { he: "she", He: "She", his: "her", His: "Her", him: "her", Him: "Her", himself: "herself" };
  function adr(s) {
    s = String(s == null ? "" : s); const f = lady(); s = s.replace(/@(himself|him|his|he|He|His|Him)/g, function (_, w) { return f ? HER[w] : w; }); if (!f) return s;
    return s.replace(/\bMr\. President\b/g, "Madam President").replace(/\bSir\b/g, "Ma'am").replace(/\bsir\b/g, "ma'am");
  }
  // a question put to you, by somebody standing there (city/campaign_ui.js)
  function ask(name, line, opts, o) { const U = CBZ.campaignUI; if (!U || !U.say) return null; try { return U.say(name, adr(line), opts.map(function (q) { return Object.assign({}, q, { label: adr(q.label) }); }), Object.assign({ timeout: false }, o || {})) || null; } catch (e) { return null; } }
  function hush() { const U = CBZ.campaignUI; if (U && U.clearDialogue) { try { U.clearDialogue(); } catch (e) {} } }
  /* inside a scene: `const r = yield* askS(...)`: his answer's id, or null if he left it (stay() false) or nobody answered */
  function* askS(name, line, opts, actor, stay, max) {
    let r = null, open = true; const pr = ask(name, line, opts, { actor: actor }); if (!pr || !pr.then) return null; pr.then(function (x) { r = x || null; open = false; });
    yield [function () { return !open || (stay && !stay()); }, max || 60]; if (open) hush(); return r;
  }
  function say(who, line, secs) {
    const p = who && who.p !== undefined ? who.p : who; if (!p || p.dead || !line) return false; line = adr(line);
    LOG.push((p.name || "?") + ": " + line); if (LOG.length > 60) LOG.shift();
    const s = secs || Math.max(2.2, 1.1 + line.length * 0.052);
    try { return CBZ.speech && CBZ.speech.say ? CBZ.speech.say(p, line, { secs: s, ear: 16 }) : CBZ.citySay && CBZ.citySay(p, line, "#dfe7ff", s); } catch (e) { return false; }
  }
  const LOG = [];
  const talkT = function (line) { return Math.max(1.6, 0.9 + String(line || "").length * 0.052); };

  function tickCast(dt) {
    for (let i = LIST.length - 1; i >= 0; i--) {
      const A = LIST[i], p = A.p;
      if (!p || p._recycled || !p.group || (!p.group.parent && !p._dormant)) { if (p) drop(p); LIST.splice(i, 1); A.p = null; A.st = "off"; continue; }
      if (p.dead) { if (A.mine) A.dead = true; const cb = A.died; spill(p); release(A); if (cb) { try { cb(p); } catch (e) {} } continue; }
      if (p._dormant) whole(p);
      // (his hands find the table once he is down: measured on his way there they would reach through it)
      if (A.sitP && (A.sitT -= dt) <= 0) { const ch = chOf(p); if (A.st === "sit" && ch) ch.sitPose = A.sitP; A.sitP = null; }
      if (A.st === "stand" && A.face != null && p.group && !(p.ko > 0)) {
        const O = PO(); if (O && O.walkBusy && O.walkBusy(p)) continue;
        let d = A.face - p.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > 0.01) p.group.rotation.y += Math.sign(d) * Math.min(Math.abs(d), Math.min(3.4, 0.6 + Math.abs(d) * 4) * dt);
        p.controlled = true;
      }
    }
    for (let i = PULSE.length - 1; i >= 0; i--) { const q = PULSE[i]; if ((q.t -= dt) > 0) continue; PULSE.splice(i, 1); const ch = chOf(q.p); if (!ch || q.p.dead || q.A.p !== q.p) continue; if (ch.sitPose === q.name) ch.sitPose = q.was || (ch._tblY != null ? "presTable" : "presLap"); else if (ch.pose === q.name) ch.pose = ch._ph ? ch._ph.pose : null; }
    for (let i = LITTER.length - 1; i >= 0; i--) if ((LITTER[i].t -= dt) <= 0 && unseen(LITTER[i].m.position)) { free(LITTER[i].m); LITTER.splice(i, 1); }
  }

  // ================================================================ SCENES
  /* run(function* (T) { ... }, { name, off(why) }): yield a number (seconds), a
     function (until it is true; [fn, max] with a limit), or null (next tick). */
  const TASKS = [];
  function run(gen, o) {
    const T = { it: null, wait: 0, until: null, max: 0, t: 0, o: o || {}, done: false, name: (o && o.name) || "scene" };
    T.stop = function (why) { if (T.done) return; T.done = true; const i = TASKS.indexOf(T); if (i >= 0) TASKS.splice(i, 1); try { T.it.return(); } catch (e) { console.warn("[presBody] " + T.name, e); } if (T.o.off) { try { T.o.off(why || "stopped"); } catch (e) { console.warn("[presBody] " + T.name, e); } } };
    T.it = gen(T); TASKS.push(T); return T;
  }
  function tickTasks(dt) {
    for (let i = TASKS.length - 1; i >= 0; i--) {
      const T = TASKS[i]; if (!T) continue; T.t += dt;
      if (T.o.keep && !T.o.keep()) { T.stop("kept off"); continue; }
      if (T.wait > 0) { T.wait -= dt; if (T.wait > 0) continue; }
      if (T.until) { let ok = false; T.max -= dt; try { ok = T.until(); } catch (e) { ok = true; } if (!ok && T.max > 0) continue; T.until = null; }
      let r; try { r = T.it.next(); } catch (e) { console.error("[presBody] scene " + T.name, e); T.stop("error"); continue; }
      if (r.done) { T.done = true; const j = TASKS.indexOf(T); if (j >= 0) TASKS.splice(j, 1); if (T.o.off) { try { T.o.off(null); } catch (e) { console.warn(e); } } continue; }
      const v = r.value; if (typeof v === "number") T.wait = v; else if (typeof v === "function") { T.until = v; T.max = 60; } else if (Array.isArray(v)) { T.until = v[0]; T.max = v[1]; }
    }
  }
  // inside a scene: `yield* walkS(A, to)` and he is there
  function* walkS(A, to, o) { let d = 0; walk(A, to, function (ok) { d = ok ? 1 : -1; }, o); yield [function () { return d || !live(A); }, (o && o.max) || 75]; return d > 0; }
  // he comes into the house at the first of these spots nobody is looking at; false: somebody was, all that time
  function* comeS(A, spots, secs) { const till = Math.ceil((secs || 30) / 0.7); for (let n = 0; n < till && !come(A, spots); n++) yield 0.7; return live(A); }
  function* sitS(A, seat, o) { let d = 0; sit(A, seat, function (ok) { d = ok ? 1 : -1; }, o); yield [function () { return d || !live(A); }, 75]; if (d > 0 && !(o && o.instant)) yield 1.0; return d > 0; }
  function* standS(A) { if (A.st !== "sit") return; stand(A); yield [function () { return upYet(A); }, 5]; }
  function* sayS(A, line, extra) { say(A, line); yield talkT(line) + (extra || 0); }

  /* the same with his hands: `yield* byHand(function (end) { take(A.p, ..., { end: end }); })`, and he has it */
  function* byHand(start, max) { let d = false; start(function () { d = true; }); yield [function () { return d; }, max || 4]; return d; }

  /* A CAMERA AT WORK. see() is asked every time he looks: null when he is done, else { at: who it is about, hot }:
     0 nothing (the camera is down), 1 something (up more often than not, a picture or two), 2 the moment itself. */
  function* filmS(A, see) {
    while (fit(A)) {
      const v = see(); if (!v) return; if (v.at) turn(A, v.at);
      if (!v.at || v.hot < 1 || (v.hot < 2 && Math.random() < 0.3)) { carry(A.p, "camera"); yield 1.0 + Math.random() * 1.9; continue; }
      carry(A.p, "cameraUp"); yield v.hot > 1 ? 0.25 : 0.9;
      for (let n = v.hot > 1 ? 7 : 1 + Math.floor(Math.random() * 3); n > 0 && live(A); n--) { sfx("click", A.p.pos, 0.38); yield 0.11 + Math.random() * 0.11; }
      yield 0.3 + Math.random() * (v.hot > 1 ? 0.5 : 1.8);
    }
  }

  /* SOMEBODY COMES TO TELL YOU: the Staff Secretary if you are in your office, else the house's own aide.
     o: { id, topic, line, yes, no, ifIgnored }; still(): is it still so by the time he gets there? */
  function summon(o, still) {
    const O = PO(), w = CBZ.presWing; if (!O) return; const said = function (q) { return q && q.reply ? Object.assign({}, q, { reply: adr(q.reply) }) : q; };
    const tell = function (V) {
      const ok = (!still || still()) && O.offer({ id: o.id, topic: o.topic || "schedule", via: "aide", urgent: true, who: { name: V ? V.name : "Your aide", role: "aide" }, body: V && V.p || undefined, expires: 90, line: adr(o.line), yes: said(o.yes), no: said(o.no), ifIgnored: o.ifIgnored });
      if (!ok && V && w) w.takeBack(V.p);
    };
    if (w && here()) w.fetch(tell); else tell(null);
  }

  /* A COUNTRY, AS PEOPLE SAY IT: the map's short names are cut to fit a map. */
  const LONG = [[/^N\. /, "North "], [/^S\. /, "South "], [/^W\. /, "West "], [/^Eq\. /, "Equatorial "], [/ Rep\.$/, " Republic"], [/ Is\.$/, " Islands"], [/^New Hamp\.$/, "New Hampshire"], [/^CAR$/, "Central African Republic"], [/^PNG$/, "Papua New Guinea"]];
  function named(c) {
    if (!c) return "them"; let n = c.short || c.name; for (const k of LONG) n = n.replace(k[0], k[1]);
    return (/^(USA|UK|UAE|Philippines|Netherlands|Maldives|Bahamas|Gambia|Central African|.* Republic$|.* Islands$)/.test(n) && !/^Czech/.test(n) ? "the " : "") + n;
  }
  // one of these, and not the one it was last time
  const LAST = {};
  function vary(key, L) { let i = Math.floor(Math.random() * L.length) % L.length; if (L.length > 1 && LAST[key] === L[i]) i = (i + 1) % L.length; LAST[key] = L[i]; return L[i]; }

  // =============================================================== WHERE
  let RM = null;
  function room(key, y) {
    if (!RM) { const L = CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; if (!L.length) return null; RM = L; }
    return RM.find(function (r) { return r.key === key && (y == null || Math.abs(r.floorY - y) < 1); }) || null;
  }
  // the first of these places a man fits on, on this floor (i: which one it was)
  function clear(L, y, r) { const O = PO(); if (O) for (let i = 0; i < L.length; i++) { const q = L[i]; if (q && O.standableAt(q.x, q.z, y, r || 0.28)) return { x: q.x, y: y, z: q.z, i: i }; } return null; }
  // from a chair, the way it faces: so far ahead of it, so far to its left
  function off(s, ahead, left, y) { const x = Math.sin(s.face), z = Math.cos(s.face), l = left || 0; return { x: s.x + x * ahead + z * l, y: y == null ? s.y : y, z: s.z + z * ahead - x * l }; }
  // at arm's length from somebody: on the side of `from`, or beside him
  function beside(q, from, y) { const dx = q.x - from.x, dz = q.z - from.z, l = Math.hypot(dx, dz) / 0.95 || 1, x = dx / l, z = dz / l; return clear([{ x: q.x - x, z: q.z - z }, { x: q.x - z, z: q.z + x }, { x: q.x + z, z: q.z - x }], y); }
  // outside a door of the house, `d` metres clear of it (presidency.js's own doors: "wing", "mansion")
  function outside(door, d) { const Pz = CBZ.presidency, s = Pz && Pz.site ? Pz.site() : null, q = s && s.security && s.security.doors ? s.security.doors[door] : null; return q ? { x: q.x - q.nx * d, y: 0.1, z: q.z - q.nz * d } : null; }
  // the free, reachable chairs in a box of one storey
  function seats(x0, x1, z0, z1, y) { const L = CBZ.propSeats || [], out = []; for (const s of L) if (s && s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1 && Math.abs(s.y - y) < 0.8 && !s.tipped) out.push(s); return out; }
  const me = function () { return CBZ.player && CBZ.player.pos; };
  function near(q, r, dy) { const P = me(); return !!P && !!q && Math.hypot(P.x - q.x, P.z - q.z) < r && Math.abs((P.y || 0) - (q.y || 0)) < (dy || 2.2); }
  const seated = function () { const Pz = CBZ.presidency; try { return !!(Pz && Pz.seat && Pz.seat()); } catch (e) { return false; } };
  const playing = function () { return g.mode === "city" && g.state === "playing"; };
  // the house is at work: he holds the chair, nobody is storming it, no alarm
  function quiet() {
    if (!playing() || !seated() || (CBZ.player && CBZ.player.dead)) return false;
    try { const Pz = CBZ.presidency; if (Pz && Pz.lockdown && Pz.lockdown().active) return false; } catch (e) {}
    const O = PO(); try { if (O && O.shut && O.shut()) return false; } catch (e) {}
    return true;
  }
  // on the phone, reading, or somebody is talking to him
  const busy = function () { const O = PO(), U = CBZ.campaignUI; try { return !!((O && O.busy && O.busy()) || CBZ.presFolderOpen || CBZ.presBookOpen || (U && U.replies && U.replies())); } catch (e) { return false; } };
  const here = function () { const O = PO(); try { const a = O && O.audit ? O.audit() : null; return !!(a && a.inOffice); } catch (e) { return false; } };

  // the house is in the middle of something with you in it
  const taken = function () { const a = CBZ.presCabinet, b = CBZ.presPresser, c = CBZ.presSitroom, d = CBZ.presSign, e = CBZ.presVisit; return !!((a && a.state()) || (b && b.on()) || (c && c.on() && c.inside()) || (d && d.on()) || (e && e.on())); };

  const mood = function (A, m, secs) { const ch = chOf(A.p); if (ch && CBZ.faceMood) CBZ.faceMood(ch, m, 1, (secs || 6) * 1000); };

  /* WHAT EVERY SCENE FILE ASKS FOR: the world as the game holds it, your country in it, the hour, the house's other halves */
  const PG = CBZ.presGame, rnd = Math.random, world = function () { return PG.state(); }, mine = function () { const S = world(); return S ? S.c[PG.me()] : null; };
  const kit = {
    PG: PG, PO: PO, Pz: function () { return CBZ.presidency || null; }, PS: function () { return CBZ.presidentStaff || null; }, WW: function () { return CBZ.presWing || null; }, P: function () { return CBZ.player; },
    W: world, me: mine, cname: function (i) { return named(world().c[i]); },
    hour: function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today: function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; },
    rnd: rnd, pick: function (a) { return a[Math.floor(rnd() * a.length) % a.length]; }, cap: function (s) { return s.charAt(0).toUpperCase() + s.slice(1); }, smooth: smooth,
    LIGHT: !!CBZ.touchMode,                           // a phone carries fewer of them
    // a line for the papers, from the capital
    print: function (t) { const c = mine(); if (t && c) PG.news(adr(t), { cat: String(c.capital || c.name).toUpperCase() }); },
  };

  CBZ.onUpdate(41.7, function (dt) { dt = Math.min(dt || 0, 0.1); if (!playing()) return; tickTasks(dt); tickCast(dt); tickHold(); });
  CBZ.onUpdate(91.35, function (dt) { if (REACH.length) tickReach(Math.min(dt || 0, 0.1)); });

  CBZ.presCast = {
    run: run, walkS: walkS, sitS: sitS, standS: standS, sayS: sayS, hire: hire, come: come, adopt: adopt, release: release, vanish: vanish, go: go, walk: walk, turn: turn, sit: sit, stand: stand, upYet: upYet,
    pose: setPose, pulse: pulse, say: say, talkT: talkT, live: live, fit: fit, carry: carry, drop: drop, holding: holding, layDown: layDown, take: take, give: give, knock: knock, shake: shake, touch: touch, point: point, setDown: setDown, wipe: wipe, chOf: chOf, named: named, vary: vary, adr: adr, ask: ask, askS: askS, hush: hush, taken: taken,
    kit: kit, byHand: byHand, comeS: comeS, filmS: filmS, summon: summon, you: you, clear: clear, off: off, beside: beside, outside: outside, mood: mood, free: free, put: put, room: room, seats: seats, near: near, unseen: unseen, seated: seated, quiet: quiet, busy: busy, here: here, sfx: sfx, hyp: hyp, playing: playing, fwd: fwd,
    list: LIST, log: LOG, tasks: function () { return TASKS.map(function (t) { return t.name + ":" + t.t.toFixed(0); }); }, handErr: function () { return REACH.map(function (r) { return r.err; }); },
    audit: function () { return { cast: LIST.map(function (A) { return [A.key, A.st, A.p ? [+A.p.pos.x.toFixed(1), +(A.p.pos.y || 0).toFixed(1), +A.p.pos.z.toFixed(1)] : null, holding(A.p)]; }), tasks: TASKS.map(function (t) { return t.name; }), props: made, reach: REACH.length }; },
  };
})();
