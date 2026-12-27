"use strict";
/* src/battle/mortars.js — NPC War: A MORTAR SECTION BEHIND THE LINE.

   Two 81 mm tubes and six men a side (the war room's fire support), dug in behind a
   fold where the enemy's rifles do not see them. They see nothing either: somebody
   in the line has to.

     the spotter    a man of the line with the target in view. No such man, no fire
     ranging        one round off the map, a long way out. He sees where it falls
                    and calls the correction; a second if it needs one
     for effect     then both tubes, as fast as the loaders can drop them
     the crew       lays the tube, hangs the round over the muzzle, lets go and
                    gets his head down. A man short, they are slower; nobody left,
                    the tube stands there. The enemy close on them, or the line
                    gone: they pick up their rifles
     under it       a high round takes fifteen seconds and is heard for the last
                    two. Men who hear it go flat
     counter fire   a tube that has fired can be found by the other side's

   The bomb is a flown round like any other (fire.js rockets, the M821's own row).
   CBZ.npcwar.mortars = { sections, stats } */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    SEC = [],
    MO = (CBZ.npcwar.mortars = { sections: SEC, stats: { fired: 0, ranging: 0, effect: 0, missions: 0, counter: 0, lost: 0, flat: 0 } }),
    ST = MO.stats;
  const near = function (p, r) {
    return !!CBZ.camera && camDist2(p) < r * r;
  };
  const bell = function () {
    let s = -3;
    for (let i = 0; i < 6; i++) s += lcg();
    return s * 1.414;
  };
  const wants = function (team) {
    return (team === "red" ? SET.redS : SET.blueS) === "mortar";
  };
  const V0 = [66, 95, 125, 160, 200],
    TUBE = 1.28,
    SAFE = 45;

  /* ------------------------------------------------------------ THE TUBE */
  let G = null;
  function merged(list) {
    // [geometry, colour, matrix] -> one mesh
    const P = [],
      N = [],
      K = [],
      c = new THREE.Color(),
      v = new THREE.Vector3(),
      n = new THREE.Matrix3();
    list.forEach(function (e) {
      const g = e[0].index ? e[0].toNonIndexed() : e[0],
        p = g.attributes.position,
        q = g.attributes.normal;
      c.set(e[1]);
      n.getNormalMatrix(e[2]);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(e[2]);
        P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(q, i).applyMatrix3(n).normalize();
        N.push(v.x, v.y, v.z);
        K.push(c.r, c.g, c.b);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(K, 3));
    return g;
  }
  function at(x, y, z, rx, ry, rz) {
    return new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      new THREE.Vector3(1, 1, 1)
    );
  }
  function parts() {
    if (G) return G;
    const cyl = function (a, b, h, n) {
        return new THREE.CylinderGeometry(a, b, h, n || 14);
      },
      box = function (x, y, z) {
        return new THREE.BoxGeometry(x, y, z);
      },
      OD = 0x3d4032,
      STEEL = 0x24262a,
      WOOD = 0x6a5636,
      SAND = 0x8d7f5f;
    const bomb = [
      [cyl(0.0405, 0.0405, 0.16, 12), 0x4a5136, at(0, 0.02, 0)],
      [new THREE.ConeGeometry(0.0405, 0.13, 12), 0x4a5136, at(0, 0.165, 0)],
      [cyl(0.014, 0.014, 0.04, 8), 0xa08a4a, at(0, 0.24, 0)],
      [cyl(0.0405, 0.016, 0.13, 12), 0x4a5136, at(0, -0.125, 0)],
      [cyl(0.036, 0.036, 0.07, 6), 0x7b7d80, at(0, -0.22, 0)],
    ];
    // the barrel stands on +Y here, its foot at the origin
    const barrel = [
      [cyl(0.052, 0.056, TUBE, 16), OD, at(0, TUBE / 2, 0)],
      [cyl(0.075, 0.056, 0.13, 16), OD, at(0, TUBE - 0.03, 0)],
      [cyl(0.044, 0.044, 0.01, 14), 0x050505, at(0, TUBE + 0.036, 0)],
      [cyl(0.075, 0.075, 0.07, 14), STEEL, at(0, 0.8, 0)],
      [box(0.1, 0.05, 0.12), STEEL, at(0.11, 0.86, -0.02)],
      [cyl(0.022, 0.022, 0.15, 8), STEEL, at(0.16, 0.95, -0.02)],
      [new THREE.SphereGeometry(0.06, 10, 8), STEEL, at(0, 0, 0)],
    ];
    const leg = [
      [cyl(0.018, 0.022, 1, 8), OD, at(0, -0.5, 0)],
      [cyl(0.05, 0.03, 0.05, 8), STEEL, at(0, -1, 0)],
    ];
    const base = [
      [cyl(0.27, 0.29, 0.05, 20), OD, at(0, 0.0, 0)],
      [cyl(0.08, 0.1, 0.07, 12), STEEL, at(0, 0.05, 0)],
    ];
    for (let i = 0; i < 4; i++) base.push([box(0.5, 0.05, 0.03), STEEL, at(0, 0.035, 0, 0, (i * Math.PI) / 4, 0)]);
    // what is stacked round the pit: bags on the enemy's side, open crates, bombs standing in one, empty fibre tubes thrown aside
    const h = hash2,
      bag = new THREE.CapsuleGeometry(0.13, 0.32, 3, 8),
      stack = [];
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 9 - row; i++) {
        const a = -0.95 + (i + row * 0.5) * 0.24,
          R = 2.25;
        stack.push([
          bag,
          h(i, row, 3) < 0.5 ? SAND : 0x857757,
          at(Math.sin(a) * R, 0.1 + row * 0.2, Math.cos(a) * R, 0, a + (h(i, row, 1) - 0.5) * 0.14, Math.PI / 2),
        ]);
      }
    [
      [-1.5, -1.5, 0.2],
      [-2.0, -0.85, 1.3],
      [1.6, -1.6, -0.3],
    ].forEach(function (q, i) {
      stack.push([box(0.62, 0.3, 0.4), WOOD, at(q[0], 0.15, q[1], 0, q[2], 0)]);
      stack.push([box(0.62, 0.03, 0.4), 0x7a6440, at(q[0] - 0.12, 0.36, q[1] - 0.34, -1.1, q[2], 0)]);
      if (i < 2)
        for (let k = 0; k < 4; k++)
          bomb.forEach(function (b) {
            stack.push([b[0], b[1], at(q[0] - 0.2 + k * 0.13, 0.4, q[1], 0, 0, 0).multiply(b[2])]);
          });
    });
    for (let i = 0; i < 9; i++)
      stack.push([cyl(0.052, 0.052, 0.62, 10), 0x4b4a3c, at(-2.5 + h(i, 5, 5) * 1.5, 0.05, -2.5 + h(i, 7, 7) * 0.9, 0, h(i, 9, 9) * 3, Math.PI / 2)]);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    return (G = { barrel: merged(barrel), leg: merged(leg), base: merged(base), bomb: merged(bomb), stack: merged(stack), mat: mat });
  }
  function build(p, h) {
    const Q = parts(),
      g = new THREE.Group(),
      T = { g: g, yaw: h, el: 1.2, want: h, wantEl: 1.2, kick: 0 };
    g.name = "mortar";
    const mk = function (geo, shadow) {
      const m = new THREE.Mesh(geo, Q.mat);
      m.castShadow = shadow !== false;
      m.receiveShadow = true;
      return m;
    };
    T.stack = mk(Q.stack);
    T.turn = new THREE.Group();
    T.barrel = mk(Q.barrel);
    T.base = mk(Q.base);
    T.la = mk(Q.leg);
    T.lb = mk(Q.leg);
    T.bomb = mk(Q.bomb);
    T.bomb.visible = false;
    T.turn.add(T.barrel, T.base, T.la, T.lb, T.bomb);
    g.add(T.stack, T.turn);
    g.position.set(p.x, HOST.groundAt(p.x, p.z), p.z);
    T.stack.rotation.y = h;
    CBZ.scene.add(g);
    pose(T);
    return T;
  }
  const _c = new THREE.Vector3(),
    _f = new THREE.Vector3(),
    _u = new THREE.Vector3(0, -1, 0),
    _q = new THREE.Quaternion();
  function pose(T) {
    T.turn.rotation.y = T.yaw;
    const lean = Math.PI / 2 - T.el,
      d = T.kick * 0.09;
    T.barrel.rotation.x = lean;
    T.barrel.position.set(0, 0.1 - d * 0.6, -d * 0.4);
    T.base.position.y = 0.03 - d * 0.2;
    _c.set(0, 0.1 + Math.cos(lean) * 0.8, Math.sin(lean) * 0.8); // the collar; the legs run from it to the ground in front
    [
      [T.la, 0.34],
      [T.lb, -0.34],
    ].forEach(function (e) {
      _f.set(e[1], 0.02, _c.z + 0.46).sub(_c);
      const L = _f.length();
      e[0].position.copy(_c);
      e[0].quaternion.copy(_q.setFromUnitVectors(_u, _f.normalize()));
      e[0].scale.set(1, L, 1);
    });
  }
  // a point up the bore, in the world
  function bore(T, k, out) {
    const lean = Math.PI / 2 - T.el,
      y = 0.1 + Math.cos(lean) * k,
      z = Math.sin(lean) * k;
    return out.set(T.g.position.x + Math.sin(T.yaw) * z, T.g.position.y + y, T.g.position.z + Math.cos(T.yaw) * z);
  }

  /* ------------------------------------------------------------ WHERE THEY SET UP */
  function place(team) {
    const s = team === "red" ? -1 : 1,
      foe = team === "red" ? "blue" : "red",
      C = teamCOM[team],
      E = teamCOM[foe],
      hx = C ? C.x : HOST.cx + s * 80,
      hz = C ? C.z : HOST.cz,
      ex = E ? E.x : HOST.cx - s * 80,
      ez = E ? E.z : HOST.cz,
      d = Math.hypot(ex - hx, ez - hz) || 1,
      bx = -(ex - hx) / d,
      bz = -(ez - hz) / d,
      home = HOST.groundAt(hx, hz);
    let best = null,
      bs = -1e9;
    for (let r = 38; r <= 95; r += 9)
      for (let k = -4; k <= 4; k++) {
        const x = hx + bx * r - bz * k * 13,
          z = hz + bz * r + bx * k * 13;
        if (HOST.queryColliders && HOST.queryColliders(x, z, 4.5, []).length) continue;
        const g = HOST.groundAt(x, z),
          tilt = Math.abs(HOST.groundAt(x + 2, z) - HOST.groundAt(x - 2, z)) + Math.abs(HOST.groundAt(x, z + 2) - HOST.groundAt(x, z - 2));
        if (HOST.waterAt && HOST.waterAt(x, z)) continue;
        if (!HOST.terrainTrue && Math.abs(g - home) > 2.5) continue; // (a built ground ends somewhere: not off its edge, not on a roof)
        const hid = HOST.terrainLos && terrainBlocked(ex, HOST.groundAt(ex, ez) + 2.5, ez, x, g + 1.4, z),
          sc = (hid ? 40 : 0) - tilt * 14 - Math.abs(r - 55) * 0.25 - Math.abs(k) * 1.5;
        if (sc > bs) {
          bs = sc;
          best = { x: x, z: z, h: Math.atan2(ex - x, ez - z) };
        }
      }
    return best;
  }
  // the three at the tube: [side, along] off it, and which way he faces
  const SPOT = { gunner: [0.62, 0.42, -2.0], loader: [-0.58, 0.16, 1.45], bearer: [-1.25, -0.95, 0.7] };
  function setUp(team) {
    const p = place(team);
    if (!p) return;
    const S = {
      team: team,
      foe: team === "red" ? "blue" : "red",
      tubes: [],
      x: p.x,
      z: p.z,
      h: p.h,
      st: "idle",
      at: simT + 3,
      rounds: 64,
      tgt: null,
      spot: null,
      heard: null,
      lit: -99,
    };
    SEC.push(S);
    for (let q = 0; q < 2; q++) {
      const sd = q ? 7.5 : -7.5,
        x = p.x + Math.cos(p.h) * sd,
        z = p.z - Math.sin(p.h) * sd,
        T = build({ x: x, z: z }, p.h);
      T.x = x;
      T.z = z;
      T.S = S;
      T.crew = {};
      T.busy = 0;
      T.t = 0;
      S.tubes.push(T);
      Object.keys(SPOT).forEach(function (role) {
        const m = makeMan(team, spawnCount[team]++);
        if (!m) return;
        const o = SPOT[role],
          c = Math.cos(p.h),
          s = Math.sin(p.h),
          mx = x + c * o[0] + s * o[1],
          mz = z - s * o[0] + c * o[1];
        m.pos.set(mx, HOST.groundAt(mx, mz), mz);
        m.yaw = p.h + o[2];
        m.group.visible = true;
        m.target.set(mx, 0, mz);
        m.home = { x: mx, z: mz };
        m._exit = { post: serve, T: T, role: role, u: null, core: false };
        if (m._weaponProp) m._weaponProp.visible = false;
        m._exit.core = M.enlist(m, { x: mx, z: mz }, true);
        T.crew[role] = m;
      });
    }
  }
  const alive = function (m) {
    return m && !m.dead && !m.downed && !m.fled && m._exit;
  };
  const hands = function (T) {
    return (alive(T.crew.gunner) ? 1 : 0) + (alive(T.crew.loader) ? 1 : 0) + (alive(T.crew.bearer) ? 1 : 0);
  };

  /* ------------------------------------------------------------ THE DRILL
     One round: the bearer hands it over (0 - 0.7), up and over the muzzle (- 1.35),
     let go (1.45): it slides down, strikes, and is gone; both down with their hands
     over their ears (- 2.3). A man short, whoever is left does both ends of it. */
  const DROP = 1.45,
    DONE = 2.6;
  function serve(m, x, dt) {
    // stepMan hands every man at a tube here
    const T = x.T,
      S = T.S,
      ch = m.char;
    m.speed = 0;
    m.tgt = null;
    m.sees = false;
    m.pos.y = HOST.groundAt(m.pos.x, m.pos.z);
    const c = Math.cos(T.yaw),
      s = Math.sin(T.yaw),
      turning = Math.abs(CBZ.vehicleDrive.wrap(T.want - T.yaw)) > 0.02 || Math.abs(T.wantEl - T.el) > 0.01,
      t = T.busy > 0 ? T.t : -1;
    let role = x.role;
    if (role === "bearer" && !alive(T.crew.loader)) role = "loader";
    const q = SPOT[role],
      gx = T.x + c * q[0] + s * q[1],
      gz = T.z - s * q[0] + c * q[1],
      dx = gx - m.pos.x,
      dz = gz - m.pos.z,
      d = Math.hypot(dx, dz);
    if (d > 0.12) {
      const go = Math.min(d, 1.5 * dt);
      m.pos.x += (dx / d) * go;
      m.pos.z += (dz / d) * go;
      m.speed = 1.4;
    }
    let yaw = T.yaw + q[2],
      name = null,
      k = 0;
    m.stance = "stand";
    if (role === "gunner") {
      m.stance = "crouch";
      if (t > DROP - 0.1 && t < 2.3) name = "ears";
      else {
        name = "mortarLay";
        k = turning ? 1 : 0;
      }
    } else if (role === "loader") {
      if (t >= 0 && t < 0.7) {
        name = "mortarTake";
        yaw += 0.9 * (t < 0.5 ? 1 : (0.7 - t) / 0.2);
      } else if (t >= 0.7 && t < DROP) {
        name = "mortarHang";
        k = (t - 0.7) / 0.6;
      } else if (t >= DROP && t < 2.35) {
        name = "ears";
        m.stance = "crouch";
      }
    } else if (t >= 0 && t < 0.7) name = "mortarTake";
    else {
      m.stance = "crouch";
      yaw += S.st === "effect" ? 2.4 : 0.4;
      if (S.st === "effect") name = "mortarTake";
    }
    const e = CBZ.vehicleDrive.wrap(yaw - m.yaw);
    m.yaw += e * Math.min(1, dt * 7);
    m.group.rotation.set(0, m.yaw, 0);
    if (ch) {
      ch._climb = k;
      if (ch.pose !== name) ch.pose = name;
    }
  }
  function free(m) {
    // rifles
    const x = m._exit;
    if (!x) return;
    m._exit = null;
    if (m.char) m.char.pose = null;
    m.stance = "stand";
    m.thinkAt = simT;
    if (m._weaponProp) m._weaponProp.visible = true;
    if (x.core && m.row != null && !m.dead) {
      MASS.adopt(m);
      STORE.cols.heading[m.row] = m.yaw;
      (MASS.outNow || (MASS.outNow = [])).push(m.row);
      MASS.fresh = true;
    }
  }

  /* ------------------------------------------------------------ THE SHOT */
  const _p = new THREE.Vector3();
  function solve(from, tx, tz) {
    // the high angle, at the smallest charge that reaches
    const d = Math.hypot(tx - from.x, tz - from.z),
      dy = HOST.groundAt(tx, tz) - from.y;
    let v = V0[V0.length - 1];
    for (let i = 0; i < V0.length; i++)
      if ((V0[i] * V0[i]) / 9.81 > d * 1.12 + Math.max(0, dy) * 2) {
        v = V0[i];
        break;
      }
    const v2 = v * v,
      q = v2 * v2 - 9.81 * (9.81 * d * d + 2 * dy * v2);
    if (q < 0) return null;
    const el = Math.atan((v2 + Math.sqrt(q)) / (9.81 * Math.max(1, d)));
    return { v: v, el: el, yaw: Math.atan2(tx - from.x, tz - from.z), t: d / (v * Math.cos(el)) };
  }
  function lay(T, x, z) {
    const s = solve(T.g.position, x, z);
    if (!s) return null;
    T.want = s.yaw;
    T.wantEl = s.el;
    T.aim = { x: x, z: z };
    return s;
  }
  function launch(T) {
    const S = T.S,
      by =
        alive(T.crew.gunner) || alive(T.crew.loader) || alive(T.crew.bearer)
          ? alive(T.crew.gunner)
            ? T.crew.gunner
            : alive(T.crew.loader)
              ? T.crew.loader
              : T.crew.bearer
          : null;
    if (!by || !T.aim) return;
    // the bomb goes where the tube points, give or take a powder ring and the bubble in the level
    bore(T, TUBE, _p);
    const s = solve(_p, T.aim.x + bell() * 6.5, T.aim.z + bell() * 6.5);
    if (!s) return;
    const c = Math.cos(s.el),
      vel = new THREE.Vector3(Math.sin(s.yaw) * c * s.v, Math.sin(s.el) * s.v, Math.cos(s.yaw) * c * s.v);
    S.rounds--;
    T.kick = 1;
    ST.fired++;
    stats[S.team].shots++;
    if (T.lamp && CBZ.npcwar.sky && CBZ.npcwar.sky.flare) {
      CBZ.npcwar.sky.flare(T.aim.x, T.aim.z, s.t * 0.8, S.team);
      T.lamp = false;
    } else {
      const f = CBZ.munitionTable && CBZ.munitionTable.fx("m821");
      rockets.push({
        pos: _p.clone(),
        vel: vel,
        grav: 9.81,
        t: 0,
        by: by,
        life: s.t + 4,
        mun: "m821",
        shell: S,
        w: { blastRadius: (f && f.R) || 14, blastPower: 1.6 },
        replayKind: "Mortar",
      });
      S.air = { x: T.aim.x, z: T.aim.z, at: simT + s.t };
    }
    if (near(_p, 500)) {
      M.sfx("explosion", _p, { volume: 0.55, pitch: 1.7 });
      if (CBZ.muzzleFlash)
        try {
          CBZ.muzzleFlash(_p, { scale: 1.6 });
        } catch (e) {}
      if (CBZ.munitions && CBZ.munitions.smoke)
        for (let i = 0; i < 6; i++)
          try {
            CBZ.munitions.smoke(
              _p.x,
              _p.y,
              _p.z,
              vel.x * 0.05 + (fxr() - 0.5) * 1.6,
              5 + fxr() * 5,
              vel.z * 0.05 + (fxr() - 0.5) * 1.6,
              0.18,
              1.6 + fxr(),
              1.3 + fxr(),
              0.45,
              0.78,
              0.77,
              0.74,
              { drag: 2.4, rise: 0.3, wind: 1 }
            );
          } catch (e) {}
    }
  }
  function drill(T, dt) {
    T.kick *= Math.exp(-dt * 9);
    const n = hands(T),
      w = CBZ.vehicleDrive.wrap(T.want - T.yaw),
      r = (alive(T.crew.gunner) ? 0.3 : 0.16) * dt;
    T.yaw += Math.max(-r, Math.min(r, w));
    T.el += Math.max(-r * 0.5, Math.min(r * 0.5, T.wantEl - T.el));
    if (T.busy > 0) {
      const was = T.t;
      T.t += dt * (n >= 3 ? 1 : n === 2 ? 0.72 : 0.45);
      if (!n) {
        T.busy = 0;
        T.bomb.visible = false;
        return;
      }
      const t = T.t;
      T.bomb.visible = t > 0.35 && t < DROP + 0.32;
      if (T.bomb.visible) {
        // hand to hand, over the muzzle, down the bore
        const lean = Math.PI / 2 - T.el,
          up = Math.min(1, Math.max(0, (t - 0.5) / 0.75)),
          e = up * up * (3 - 2 * up),
          k = t < DROP ? TUBE + 0.24 + 0.05 * Math.sin(t * 9) : TUBE + 0.24 - Math.pow((t - DROP) / 0.32, 2) * TUBE,
          mx = 0,
          my = 0.1 + Math.cos(lean) * k,
          mz = Math.sin(lean) * k;
        T.bomb.position.set(-0.95 + (mx + 0.95) * e, 0.95 + (my - 0.95) * e, -0.35 + (mz + 0.35) * e);
        T.bomb.rotation.set(lean * e, 0, (1 - e) * 1.2);
      }
      if (was < DROP + 0.32 && t >= DROP + 0.32) launch(T);
      if (t >= DONE) {
        T.busy--;
        T.t = 0;
      }
    }
    if (near(T.g.position, 400)) pose(T);
  }

  /* ------------------------------------------------------------ THE MISSION */
  // whoever of ours has that ground in view: his eyes are the section's
  const _near = [];
  function spotter(S, x, z) {
    const y = HOST.groundAt(x, z) + 1.2,
      N = CBZ.npcwar.sky,
      shows = function (ax, az, trn) {
        return !N || N.shows(ax, az, trn, x, z);
      };
    let best = null,
      bd = 1e9;
    for (let i = 0; i < men.length; i++) {
      const m = men[i];
      if (m.team !== S.team || m.dead || m.downed || m.fled || m.beast || m.drone || m._exit) continue;
      const d = Math.hypot(m.pos.x - x, m.pos.z - z);
      if (d < bd && d < 700 && shows(m.pos.x, m.pos.z, m.tier) && clear(m.pos.x, m.pos.y + (m.eyeH || 1.5), m.pos.z, x, y, z)) {
        bd = d;
        best = { m: m, d: d };
      }
    }
    if (!best && MASS.on) {
      _near.length = 0;
      MASS.nearRows(S.team, x, z, 420, _near);
      let n = 0;
      for (let i = 0; i < _near.length && n < 24; i += 2) {
        const q = _near[i],
          d = Math.sqrt(_near[i + 1]);
        if (d >= bd || !shows(q.pos.x, q.pos.z, q.tier)) continue;
        n++;
        if (clear(q.pos.x, HOST.groundAt(q.pos.x, q.pos.z) + 1.5, q.pos.z, x, y, z)) {
          bd = d;
          best = { row: q.row, d: d };
        }
      }
    }
    return best;
  }
  function clear(ax, ay, az, bx, by, bz) {
    if (HOST.segmentBlocked && HOST.segmentBlocked(ax, ay, az, bx, by, bz)) return false;
    if (HOST.terrainLos && terrainBlocked(ax, ay, az, bx, by, bz)) return false;
    const V = CBZ.npcwar.veil;
    return !(V && V.blocks(ax, ay, az, bx, by, bz));
  }
  const up = function (sp) {
    return sp && (sp.m ? !sp.m.dead && !sp.m.downed && !sp.m.fled : STORE.cols.life[sp.row] === 1);
  };
  function ownNear(S, x, z, r) {
    if (dangerClose(S.team, x, z, r)) return true;
    if (!MASS.on) return false;
    _near.length = 0;
    MASS.nearRows(S.team, x, z, r, _near);
    return _near.length > 0;
  }
  /* the thick of them near a point, and where it will be when the round gets there */
  const LEAD = 14;
  function thick(S, x, z, r) {
    const P = [];
    if (MASS.on) {
      const L = [];
      MASS.nearRows(S.foe, x, z, r, L);
      for (let i = 0; i < L.length && P.length < 70; i += 2) {
        const k = L[i].row,
          C = STORE.cols;
        P.push([C.x[k], C.z[k], C.vx[k] || 0, C.vz[k] || 0]);
      }
    }
    for (let i = 0; i < men.length && P.length < 90; i++) {
      const o = men[i];
      if (o.team !== S.foe || o.dead || o.fled || o.air) continue;
      if (Math.hypot(o.pos.x - x, o.pos.z - z) < r)
        P.push(
          o.puppet
            ? [o.pos.x, o.pos.z, STORE.cols.vx[o.row] || 0, STORE.cols.vz[o.row] || 0]
            : [o.pos.x, o.pos.z, o.vehicle && o.ds ? Math.sin(o.h) * o.ds.v : 0, o.vehicle && o.ds ? Math.cos(o.h) * o.ds.v : 0]
        );
    }
    let best = null,
      bn = 0;
    for (let i = 0; i < P.length; i++) {
      let n = 0,
        a = 0,
        b = 0,
        u = 0,
        v = 0;
      for (let j = 0; j < P.length; j++) {
        const d = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]);
        if (d > 16) continue;
        n++;
        a += P[j][0];
        b += P[j][1];
        u += P[j][2];
        v += P[j][3];
      }
      if (n > bn) {
        bn = n;
        best = { x: a / n + (u / n) * LEAD * 0.6, z: b / n + (v / n) * LEAD * 0.6, n: n };
      }
    }
    return best;
  }
  function pick(S) {
    // the other side's tubes, when they have given themselves away
    if (S.heard && simT - S.heard.at < 40 && lcg() < 0.45) {
      const h = S.heard;
      S.heard = null;
      if (!ownNear(S, h.x, h.z, SAFE)) {
        ST.counter++;
        return { x: h.x, z: h.z, counter: true };
      }
    }
    const c0 = densestCellOf(S.foe),
      c = c0 && (thick(S, c0.x, c0.z, 45) || c0);
    if (!c || ownNear(S, c.x, c.z, SAFE) || Math.hypot(c.x - S.x, c.z - S.z) < 85) return null;
    const sp = spotter(S, c.x, c.z);
    return sp ? { x: c.x, z: c.z, spot: sp } : null;
  }
  // nobody can see them for the dark: a flare round over where they were last heard, and look again when it opens
  function lightUp(S, guns, busy) {
    const N = CBZ.npcwar.sky;
    if (!N || !N.dark || busy || simT - S.lit < 48 || !guns.length) return;
    const c = densestCellOf(S.foe);
    if (!c || Math.hypot(c.x - S.x, c.z - S.z) < 85) return;
    const T = guns[guns.length - 1];
    if (!lay(T, c.x + bell() * 25, c.z + bell() * 25)) return;
    S.lit = simT;
    T.lamp = true;
    S.st = "light";
    S.at = simT + 0.5;
  }
  function section(S, dt) {
    let n = 0;
    S.tubes.forEach(function (T) {
      n += hands(T);
      drill(T, dt);
    });
    if (S.st === "done") return;
    if (!n || S.rounds <= 0) {
      S.st = "done";
      S.tubes.forEach(function (T) {
        for (const k in T.crew) if (alive(T.crew[k])) free(T.crew[k]);
      });
      if (!n) ST.lost++;
      return;
    }
    if (simT < S.at) return;
    const busy = S.tubes.some(function (T) {
        return T.busy > 0;
      }),
      guns = S.tubes.filter(function (T) {
        return hands(T) > 0;
      });
    // the enemy on top of them, or nobody of the line left in front: rifles
    const L = [];
    if (MASS.on) MASS.nearRows(S.foe, S.x, S.z, 60, L);
    let close = L.length > 0;
    for (let i = 0; i < men.length && !close; i++) {
      const o = men[i];
      if (o.team === S.foe && !o.dead && !o.fled && !o.air && Math.hypot(o.pos.x - S.x, o.pos.z - S.z) < 60) close = true;
    }
    if (close) {
      S.rounds = 0;
      return;
    }
    if (S.st === "idle") {
      S.at = simT + 2.5;
      const t = pick(S);
      if (!t) {
        lightUp(S, guns, busy);
        return;
      }
      S.tgt = t;
      S.spot = t.spot || null;
      ST.missions++;
      const e = t.counter ? 0.6 : 1,
        a = lcg() * 6.283,
        d = (26 + Math.abs(bell()) * 14) * e;
      S.ex = Math.cos(a) * d;
      S.ez = Math.sin(a) * d;
      S.st = "lay";
      S.adj = 0;
      S.at = simT + 4 + lcg() * 2;
      guns.forEach(function (T) {
        lay(T, t.x + S.ex, t.z + S.ez);
      });
      return;
    }
    if (S.st === "effect" && busy && S.spot && simT > S.shift) {
      S.shift = simT + 5;
      const c = thick(S, S.tgt.x, S.tgt.z, 35);
      if (c && up(S.spot) && !ownNear(S, c.x, c.z, SAFE)) {
        S.tgt.x = c.x;
        S.tgt.z = c.z;
        guns.forEach(function (T, i) {
          lay(T, c.x + S.ex + (i - 0.5) * 9, c.z + S.ez);
        });
      }
    } // he goes on watching, and walks it after them
    const laid = guns.every(function (T) {
      return Math.abs(CBZ.vehicleDrive.wrap(T.want - T.yaw)) < 0.01 && Math.abs(T.wantEl - T.el) < 0.01;
    });
    if (busy || !laid) return;
    if (S.st === "light") {
      const T = guns.find(function (q) {
        return q.lamp;
      });
      if (T) {
        T.busy = 1;
        T.t = 0;
        S.at = simT + 3;
      } else {
        S.st = "idle";
        S.at = simT + 9;
      }
      return;
    }
    if (S.st === "lay") {
      const T = guns[S.adj % guns.length];
      T.busy = 1;
      T.t = 0;
      S.adj++;
      ST.ranging++;
      S.st = "wait";
      S.at = simT + 2;
      return;
    }
    if (S.st === "wait") {
      // it is in the air; he watches for it
      if (S.air && simT < S.air.at + 1.6) return;
      const t = S.tgt;
      if (!t.counter && !up(S.spot)) {
        S.spot = spotter(S, t.x, t.z);
        S.at = simT + 5;
        if (!S.spot) {
          S.st = "idle";
        }
        return;
      }
      if (S.spot) {
        const c = thick(S, t.x, t.z, 80);
        if (c) {
          t.x = c.x;
          t.z = c.z;
        }
      } // (they have moved: so does the call)
      const miss = Math.hypot(S.ex, S.ez),
        again = miss > 16 && S.adj < 3;
      S.ex = S.ex * 0.3 + bell() * 3;
      S.ez = S.ez * 0.3 + bell() * 3;
      if (ownNear(S, t.x, t.z, SAFE)) {
        S.st = "idle";
        S.at = simT + 4;
        return;
      }
      guns.forEach(function (T, i) {
        lay(T, t.x + S.ex + (again ? 0 : (i - 0.5) * 9), t.z + S.ez);
      });
      S.st = again ? "lay" : "effect";
      S.at = simT + 2.2;
      return;
    }
    if (S.st === "effect") {
      if (S.fire !== S.tgt) {
        S.fire = S.tgt;
        ST.effect++;
        const n2 = Math.min(6, Math.ceil(S.rounds / Math.max(1, guns.length)));
        guns.forEach(function (T, i) {
          T.busy = n2;
          T.t = -0.4 * i;
        });
        S.at = simT + 1;
        S.shift = simT + 5;
        return;
      }
      S.st = "idle";
      S.at = simT + 9 + lcg() * 8;
    }
  }
  /* WHO HEARS IT COMING. The last two seconds of a round's fall: everybody close goes flat. */
  function incoming() {
    for (let i = 0; i < rockets.length; i++) {
      const r = rockets[i];
      if (!r.shell || r.warned || r.vel.y > 0) continue;
      const h = r.pos.y - HOST.groundAt(r.pos.x, r.pos.z),
        left = h / Math.max(20, -r.vel.y);
      if (left > 2.1) continue;
      r.warned = true;
      const x = r.pos.x + r.vel.x * left,
        z = r.pos.z + r.vel.z * left;
      r.at = { x: x, z: z };
      M.shellIn && M.shellIn({ x: x, y: HOST.groundAt(x, z), z: z }, left);
      ST.flat += M.flatNear(x, z, 38, 0.8);
      const F = SEC.find(function (q) {
        return q.team === r.shell.foe;
      });
      if (F && !F.heard && lcg() < 0.3) F.heard = { x: r.shell.x + bell() * 16, z: r.shell.z + bell() * 16, at: simT };
    }
  }
  let made = false;
  M.parts.push(function (dt) {
    if (!made && simT > 0.3 && teamCOM.red && teamCOM.blue) {
      made = true;
      if (HOST.id !== "arena")
        ["red", "blue"].forEach(function (t) {
          if (wants(t))
            try {
              setUp(t);
            } catch (e) {
              console.warn("[mortars]", e);
            }
        });
    }
    if (!SEC.length) return;
    for (let i = 0; i < SEC.length; i++) section(SEC[i], dt);
    incoming();
    // (a man killed at his tube: the body is the field's)
    for (let i = 0; i < SEC.length; i++)
      for (let q = 0; q < 2; q++) {
        const T = SEC[i].tubes[q];
        if (!T) continue;
        for (const k in T.crew) {
          const m = T.crew[k];
          if (m && m._exit && (m.dead || m.downed)) {
            m._exit = null;
            if (m.char) m.char.pose = null;
          }
        }
      }
  });
});
