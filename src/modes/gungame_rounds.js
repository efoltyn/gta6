/* ============================================================
   modes/gungame_rounds.js: WHAT A ROUND DOES AFTER IT MEETS A WALL, in Gun Game.

   One law for everybody. The player's rounds come here from fpsmode.js the
   moment they strike a wall; a bot's come from CBZ.tracer (systems/gunfx.js).
   weapons/ballistics.js owns the numbers: how deep this cartridge goes into
   this stuff at the speed it still has. There is no thickness table of "thin
   walls" here and no roll:

     crossed   thickness along the line < the depth it can reach. It comes out
               slower, a little off its line, leaves its hole on the far side
               and goes on to the next wall or the man behind this one, who
               takes what energy is left of it
     skipped   it came in flatter than the material's critical angle. It
               leaves along the wall, slower and flattened, with the whine
     stopped   everything else

   What a wall is made of: a collider's `rm` (material) and `rt` (metres of it,
   both skins together, for a thing that is mostly air). The arena built for
   this game tags all of its walls (modes/gungame_docks.js); on the older maps
   the drawn mesh says it.

   CBZ.ggRounds: { wall(w, hit, dir, cal, api)   the player's round at a wall
                   bot(from, to, opts)           a bot's round, whole
                   along(o, d, len, by)          things a round crosses
                   cross(c, ...)                 one wall, for the checks }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const B = CBZ.ballistics;
  // to the ballistics table: [its material, how much of a metre of this is a metre of that]
  const MAT = {
    sheet: ["steel", 1], steel: ["steel", 1], drum: ["steel", 1], cargo: ["concrete", 1], concrete: ["concrete", 1], rock: ["concrete", 1],
    block: ["brick", 1], brick: ["brick", 1], cinder: ["cinder", 1], wood: ["wood", 1], carton: ["wood", 0.34], plastic: ["wood", 0.5],
    gyp: ["wood", 0.6], sack: ["sand", 1], dirt: ["dirt", 1], cloth: ["wood", 0.12], foliage: ["wood", 0.03], rubber: ["wood", 1.4], asphalt: ["concrete", 1],
  };
  // what flies off it (systems/debris.js kinds)
  const FX = { sheet: "metal", steel: "metal", drum: "metal", cargo: "metal", block: "concrete", cinder: "concrete", carton: "wood", gyp: "concrete", sack: "dirt" };
  const ray = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const box = { t0: 0, t1: 0, nx: 0, ny: 0, nz: 0, deep: 0 };
  // where the line o + d*t enters and leaves a collider, and the face it leaves by
  function span(c, o, d) {
    let ox = o.x, oz = o.z, dx = d.x, dz = d.z, co = 1, si = 0, X0 = c.minX, X1 = c.maxX, Z0 = c.minZ, Z1 = c.maxZ;
    if (c.yaw && c.hw != null) {
      co = Math.cos(c.yaw); si = Math.sin(c.yaw);
      const rx = o.x - c.cx, rz = o.z - c.cz; ox = rx * co - rz * si; oz = rx * si + rz * co;
      dx = d.x * co - d.z * si; dz = d.x * si + d.z * co; X0 = -c.hw; X1 = c.hw; Z0 = -c.hd; Z1 = c.hd;
    }
    const Y0 = c.y0 != null ? c.y0 : -50, Y1 = c.y1 != null ? c.y1 : 50;
    let t0 = -1e9, t1 = 1e9, ax = 0, sg = 1;
    const ax3 = function (p, v, a, b, k) {
      if (Math.abs(v) < 1e-9) { if (p < a || p > b) t1 = -1e9; return; }
      let u = (a - p) / v, w = (b - p) / v, s = 1; if (u > w) { const q = u; u = w; w = q; s = -1; }
      if (u > t0) t0 = u; if (w < t1) { t1 = w; ax = k; sg = s; }
    };
    ax3(ox, dx, X0, X1, 0); ax3(o.y, d.y, Y0, Y1, 1); ax3(oz, dz, Z0, Z1, 2);
    if (t1 <= t0) return null;
    const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0;
    box.t0 = t0; box.t1 = t1; box.ny = ax === 1 ? sg : 0; box.nx = nx * co + nz * si; box.nz = -nx * si + nz * co;
    box.deep = Math.min(X1 - X0, Z1 - Z0, Y1 - Y0);        // its thin way
    return box;
  }
  const what = { rm: "concrete", rt: 0 };
  // what this wall is, and how much of it is really there
  function stuff(c, deep) {
    if (c.rm) { what.rm = c.rm; what.rt = c.rt || 0; return what; }
    const ref = c.ref, ud = ref && ref.userData;
    if (ud && ud.bulletproof) { what.rm = "steel"; what.rt = 0; return what; }
    let k = ref && ref.material && CBZ.debris && CBZ.debris.kindOf ? CBZ.debris.kindOf(ref.material, ref) : "concrete";
    let t = 0;
    if (k === "metal") { k = "steel"; t = deep <= 0.15 ? 0.003 : deep <= 0.7 ? 0.005 : 0; }     // a door or a locker is two skins; a block of it is a block
    else if (k === "wood" && deep > 0.12) t = 0.12;                                             // furniture is boards round air
    else if (k === "glass") { k = "plastic"; t = 0.012; }
    what.rm = MAT[k] ? k : "concrete"; what.rt = t;
    return what;
  }
  /* ONE WALL. Returns the speed it leaves with (0: it stays in). box holds the
     line through it. */
  function cross(c, o, d, cart, v, v0) {
    if (!span(c, o, d)) return 0;
    const w = stuff(c, box.deep), m = MAT[w.rm] || MAT.concrete;
    const chord = box.t1 - Math.max(0, box.t0);
    // a skin is met at a slant: more of it. A solid thing is as thick as the line through it
    const thick = w.rt > 0 ? w.rt * Math.min(4, Math.max(1, chord / Math.max(0.02, box.deep))) : chord;
    return B.pierce(cart, m[0], thick * m[1], v, v0);
  }

  // (glass is no wall to a round: along() breaks what it crosses)
  const FALL = { inside: true, filter: (c) => !c.isGlass };
  const OPEN = { filter: FALL.filter };
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _n = { x: 0, y: 0, z: 0 };
  function mark(x, y, z, nx, ny, nz, rm, mm, ref, exit) {
    _e.set(x, y, z); _n.x = nx; _n.y = ny; _n.z = nz;
    // on the drawn face, wherever that is within a hand of the box's
    let own = null;
    if (CBZ.surfaceHit) { const s = CBZ.surfaceHit(x + nx * 0.3, y + ny * 0.3, z + nz * 0.3, -nx, -ny, -nz, 0.62); if (s) { _e.set(s.point.x, s.point.y, s.point.z); own = s; } }
    const surface = FX[rm] || rm, mat = own ? own.material : ref && ref.material, obj = own ? own.object : ref;
    const color = own && CBZ.surfaceHitColor ? CBZ.surfaceHitColor(own) : undefined;
    if (CBZ.bulletImpact) CBZ.bulletImpact(_e, _n, { kind: "spark", power: exit ? 1.1 : 0.8, material: mat, object: obj, color, surface, exact: true });
    if (CBZ.bulletHole) CBZ.bulletHole(_e, _n, { mm: mm * (exit ? 1.25 : 1), material: mat, object: obj, surface, noProp: true, exact: true, dir: _d });
  }
  /* FROM A WALL ONWARD. The round has just struck collider c0 at o with speed
     v; it is followed until it stops. on: { seek(o, d, max) -> a man on the
     line or null, land(man, share, d, o) , trace(a, b) , by } */
  const _a = new THREE.Vector3();
  function onward(c0, o, d, cart, v, v0, max, on) {
    let c = c0; const E0 = v * v; let skips = 0, walls = 0;
    _o.copy(o); _d.copy(d).normalize();
    for (let hop = 0; hop < 5 && max > 0.3; hop++) {
      let out = cross(c, _o, _d, cart, v, v0), nx = 0, ny = 0, nz = 0;
      const rm = what.rm;
      if (out > 25) {
        // through: out of the far face, slower, and a hair off the line it had
        walls++;
        const t = Math.max(0, box.t1); max -= t; nx = box.nx; ny = box.ny; nz = box.nz;
        _o.addScaledVector(_d, t);
        mark(_o.x, _o.y, _o.z, nx, ny, nz, rm, cart.mm, c.ref, true);
        const off = 0.035 * (1 - out / v); _d.x += (Math.random() - 0.5) * off * 2; _d.y += (Math.random() - 0.5) * off * 2; _d.z += (Math.random() - 0.5) * off * 2; _d.normalize();
        v = out;
      } else {
        // held. Unless it came in flat enough to skip
        const m = MAT[rm] || MAT.concrete; nx = ray.nx; ny = ray.ny; nz = ray.nz;
        const g = _d.x * nx + _d.y * ny + _d.z * nz, k = skips < 2 && !cart.pellets ? B.ricochet(m[0], g, zero) : 0;
        if (!(k > 0) || g >= 0) return walls;
        skips++; v *= k;
        // it leaves flatter than it came: the wall takes most of what was going into it
        _d.x -= nx * g * 1.55; _d.y -= ny * g * 1.55; _d.z -= nz * g * 1.55; _d.normalize();
        _o.x += nx * 0.02; _o.y += ny * 0.02; _o.z += nz * 0.02;
        if (CBZ.sfxAt) CBZ.sfxAt("ricochet", _o.x, _o.z, { y: _o.y, volume: 0.9 }); else if (CBZ.sfx) CBZ.sfx("ricochet");
        max = Math.min(max, 40);
      }
      // the next stretch of air
      const far = Math.min(max, 60), hit = CBZ.rayColliders(_o.x + _d.x * 0.01, _o.y + _d.y * 0.01, _o.z + _d.z * 0.01, _d.x, _d.y, _d.z, far, ray, FALL);
      const L = hit ? ray.t + 0.01 : far, man = on.seek(_o, _d, L);
      const end = man ? man.dist : L;
      along(_o, _d, end, on.by);
      _a.copy(_o).addScaledVector(_d, end);
      on.trace(_o, _a);
      if (man) { on.land(man, (v * v) / E0, _d, _o); return walls; }
      if (!hit) return walls;
      _o.copy(_a); max -= end; c = ray.c;
      mark(_o.x, _o.y, _o.z, ray.nx, ray.ny, ray.nz, stuff(c, 1).rm, cart.mm, c.ref, false);
    }
    return walls;
  }
  const zero = () => 0;                                     // it skips when it is flat enough, not when it is lucky

  // ---- everything a round crosses that answers it: glass, and the arena's own things
  function along(o, d, len, by) {
    if (by !== "player" && CBZ.cityShatterRay) CBZ.cityShatterRay(o.x, o.y, o.z, d.x, d.y, d.z, len, true, { directPlayer: false });
    if (CBZ.ggDocks && CBZ.ggDocks.shown) CBZ.ggDocks.round(o, d, len, by);
  }

  // ---- THE PLAYER'S (fpsmode.js tryPenetrateOrRicochet and throughGlass call these) ----
  const cartOf = (id) => B.cartOf(id) || B.CART["9x19"];
  function wall(w, hit, dir, cal, api) {
    const cart = cartOf(w.key || w.id), v0 = B.muzzleV(w.key || w.id, w) || cart.v0;
    const v = B.vAt(v0, B.dragOf(w.key || w.id, w), hit.dist || 0); if (v < 40) return;
    // the box it struck: the one round the point it stopped at
    const p = hit.point, c = CBZ.rayColliders(p.x - dir.x * 0.3, p.y - dir.y * 0.3, p.z - dir.z * 0.3, dir.x, dir.y, dir.z, 0.75, ray, FALL);
    if (!c) return;
    _s.set(ray.x, ray.y, ray.z);
    onward(c, _s, dir, cart, v, v0, Math.max(0.5, (w.range || 100) - (hit.dist || 0)), {
      by: "player",
      seek(o, d, max) { const a = api.actor(o, d, max, w, true); return a && a.actor && a.dist <= max ? a : null; },
      land(m, share, d) {
        const pw = Object.create(w); pw.damage = Math.max(4, w.damage * share); if (share < 0.3) pw.headMult = Math.min(w.headMult || 1, 1.4);
        const h = { actor: m.actor, head: share < 0.3 ? false : m.head, dist: (hit.dist || 0) + m.dist, point: m.point };
        const r = api.hit(h, pw, d);
        if (CBZ.gore && CBZ.gore.spray && api.gore) CBZ.gore.spray(m.point, 0.45, d, api.gore(h, w, cal));
        if (api.acc) { api.acc.hitSomething = true; api.acc.head = api.acc.head || r.head; api.acc.down = api.acc.down || r.down; }
      },
      trace(a, b) { api.tracer(a, b, w, false); },
    });
  }
  const _s = new THREE.Vector3();

  // ---- A BOT'S: CBZ.tracer hands over the whole shot ------------------------------------
  // a man on the line: his height as he stands, a head on top
  const man = { actor: null, dist: 0, head: false, point: new THREE.Vector3(), isPlayer: false };
  function seekMan(shooter) {
    return function (o, d, max) {
      const G = CBZ.gungame; if (!G) return null;
      let best = max, got = null;
      const test = function (a, pos, h) {
        // nearest approach to his upright line, then height at that point
        const ax = pos.x - o.x, az = pos.z - o.z, hh = d.x * d.x + d.z * d.z; if (hh < 1e-4) return;
        const t = (ax * d.x + az * d.z) / hh; if (t < 0.05 || t > best) return;
        const mx = ax - d.x * t, mz = az - d.z * t, y = o.y + d.y * t - pos.y, r = y > h - 0.28 ? 0.13 : y > 0.85 ? 0.26 : 0.19;
        if (y < 0.03 || y > h || mx * mx + mz * mz > r * r) return;
        best = t; got = a; man.head = y > h - 0.28;
      };
      if (!CBZ.player.dead && G.playerTarget !== shooter && !(G.spawnProtectT > 0)) test(G.playerTarget, CBZ.player.pos, CBZ.player.crouch ? 1.2 : 1.78);
      for (const b of G.bots) if (!b.dead && b !== shooter) test(b, b.pos, b.crouch ? 1.25 : 1.78);
      if (!got) return null;
      man.actor = got; man.dist = best; man.point.copy(o).addScaledVector(d, best); return man;
    };
  }
  const _f = new THREE.Vector3(), _t = new THREE.Vector3(), _bd = new THREE.Vector3();
  function bot(from, to, opts) {
    const G = CBZ.gungame, by = opts.shooter; if (!G || !by || by.isPlayer || opts.ggDone) return;
    if (opts.muzzle !== false && CBZ.ggMatch) CBZ.ggMatch.shot(by, from, to);
    _bd.set(to.x - from.x, to.y - from.y, to.z - from.z); const L = _bd.length(); if (L < 0.2) return; _bd.multiplyScalar(1 / L);
    _f.set(from.x, from.y, from.z);
    // a round that met its man ends there; a miss, or one into a wall, is followed to the wall
    const aimed = opts.targetActor && opts.hit === true, far = aimed ? L : Math.min(110, L + 60);
    const hit = CBZ.rayColliders(_f.x, _f.y, _f.z, _bd.x, _bd.y, _bd.z, far, ray, OPEN);
    along(_f, _bd, Math.min(hit ? ray.t : far, aimed ? L : far), by);
    if (!hit || aimed) return;
    const id = by.weapon || "sidearm", w = CBZ.weaponById ? CBZ.weaponById(id) : null, cart = cartOf(id), v0 = B.muzzleV(id, w) || cart.v0, v = B.vAt(v0, B.dragOf(id, w), ray.t);
    if (v < 40) return;
    _t.set(ray.x, ray.y, ray.z);
    onward(ray.c, _t, _bd, cart, v, v0, Math.max(0.5, 90 - ray.t), {
      by, seek: seekMan(by),
      land(m, share, d) {
        const base = ((w && w.damage) || 20) * (m.actor.isPlayer ? 0.55 : 0.45) * share * (m.head ? 1.7 : 1);
        if (CBZ.gore && CBZ.gore.spray) CBZ.gore.spray(m.point, 0.4, d, { actor: m.actor.isPlayer ? CBZ.player : m.actor });
        if (base > 1.5) G.hurt(m.actor, base, { by, cause: (id || "gunfire"), head: m.head, wall: true });
      },
      trace(a, b) { CBZ.tracer(a, b, { shooter: by, muzzle: false, brass: false, land: false, hit: true, ggDone: true, weapon: id }); },
    });
  }
  CBZ.ggRounds = { wall, bot, along, cross(c, o, d, gun, v) { const k = cartOf(gun); return cross(c, o, d, k, v || k.v0, k.v0); }, stuff };
})();
