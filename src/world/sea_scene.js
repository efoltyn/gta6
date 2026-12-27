/* ============================================================
   world/sea_scene.js — THE SHARK SIM'S SEA IS A PLACE, NOT A DISC.

   The shark sim borrows Disaster Survival's island: grass, a beach, a shelf,
   kelp and rocks on the bed, islets past the fog. Between the sand and the
   horizon there was nothing a person had built and nothing standing out of
   the water, so the sea read as an empty plate with an island on it.

   This file stands up, in SHARKSIM ONLY (survival's island is never touched:
   the group hides itself in every other mode), the things a real swimming
   beach has around it:

     • a timber PIER running off the beach into ~13 m of water, with a T-head,
       lamp posts, benches, a life ring, and a floating landing pontoon. Its
       pilings carry a tide band of barnacles and weed below it, braced in X,
       so from under the surface it is a colonnade of dark trunks in the blue.
     • a SWIM ZONE: a line of yellow and white floats roping off the water in
       front of the lifeguard tower, red marker balls at the corners.
     • a LIFEGUARD TOWER at the waterline with the purple "dangerous marine
       life" flag and the red "no swimming" flag beside it.
     • a MOORING FIELD of white balls off the pier head, and red/green CHANNEL
       BUOYS with flashing lanterns leading in to it.
     • ROCK OUTCROPS breaking the surface around the island, and a SEA STACK
       with a skeletal beacon on it.
     • SEABIRDS: herring gulls (world/birdkit.js) circling the pier head and
       the stack, a flock that follows whichever boat is under way, gulls on
       the posts and rocks, on the water and walking the pier head; they come
       down, go up again, and flush when something comes close.

   DRAW CALLS: 7 (pier+tower merged, rocks merged, floats, nav buoys, lanterns,
   gulls near and far). Everything static is merged into two Lambert vertex-colour meshes;
   everything that moves is one InstancedMesh per shape.

   COLLISION. Pilings, rocks, the stack, the pontoon and the nav buoys are
   circles in one obstacle table. In sharksim the water field's two movement
   questions — isNavigableWater (the ridden shark's rideCanSwim) and
   moveInWater (every wild swimmer) — are wrapped once so a body cannot pass
   through them; moveInWater slides around instead of stopping. Boats are
   pushed out of the same circles after they move. Nothing here touches the
   shore oracle itself.

   SEAMS PUBLISHED
     CBZ.sharkSeaMoorings = [{x, z, heading, kind: "ball"|"pontoon", maxLoa}]
       feature-detect for a boat to tie up to. Filled on the first sharksim
       frame, [] before that.
     CBZ.sharkSeaScene = {built, group, pier, obstacles, blockedAt(x,z,pad),
       audit()} — read by tools/visual-presets/sea-scene.mjs.

   Layout is fixed and deterministic (CBZ.hash01, never Math.random): the pier
   sits a little north of the +X ray, where shark_sim.js drops the player, so
   it is the first thing in view.

   FLAG: none. Git is the undo.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const PIER_BEARING = 0.30;       // rad from +X around the island centre
  const PIER_PAST_WL = 36;         // m past the waterline the T-head ends
  const SWIM_R = 22;               // swim-zone float line, m past the waterline

  function h01(a, b) {
    if (typeof CBZ.hash01 === "function") { try { return CBZ.hash01(a, b, 0x5ea5ce); } catch (e) {} }
    const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return s - Math.floor(s);
  }
  function seaY(x, z) {
    if (typeof CBZ.citySeaHeightAt === "function") { try { return CBZ.citySeaHeightAt(x, z); } catch (e) {} }
    return -0.8;
  }
  function arena() { return CBZ.surv && CBZ.surv.arena; }
  function live() { return S.built && CBZ.game && CBZ.game.mode === "sharksim" && S.group && S.group.visible; }

  const S = {
    built: false, group: null, pier: null, obstacles: [], groups: [],
    floats: null, navs: null, lamps: null, birds: null,
    floatPts: [], navPts: [], birdSt: [], t: 0, bobT: 0,
    blockedAt: blockedAt,
    audit: function () {
      let draws = 0;
      if (S.group) S.group.traverse(function (o) { if (o.isMesh) draws++; });
      return {
        built: S.built, drawCalls: draws, obstacles: S.obstacles.length,
        moorings: CBZ.sharkSeaMoorings.length, floats: S.floatPts.length,
        birds: S.birdSt.length, visible: !!(S.group && S.group.visible),
        pushes: S.pushes || 0, slides: S.slides || 0, airSolids: AIR.list.length,
      };
    },
  };
  CBZ.sharkSeaScene = S;
  CBZ.sharkSeaMoorings = [];

  // ============================================================
  //  MERGED STATIC GEOMETRY — one position/normal/colour soup per material
  // ============================================================
  function Soup() { this.p = []; this.n = []; this.c = []; }
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color();
  const _X = new THREE.Vector3(1, 0, 0);
  // add `geo` under matrix m. col: hex, or fn(x,y,z,i) -> hex for per-vertex tone
  Soup.prototype.add = function (geo, m, col) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m);
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    const fn = typeof col === "function" ? col : null;
    if (!fn) _col.setHex(col);
    for (let i = 0; i < P.length; i += 3) {
      this.p.push(P[i], P[i + 1], P[i + 2]);
      this.n.push(N[i], N[i + 1], N[i + 2]);
      if (fn) _col.setHex(fn(P[i], P[i + 1], P[i + 2], i / 3));
      this.c.push(_col.r, _col.g, _col.b);
    }
    g.dispose();
  };
  Soup.prototype.mesh = function (mat, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.userData.terrain = true;         // batch.js / farcull.js keep their hands off
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  };

  // ============================================================
  //  WHAT A BIRD CAN FLY INTO — every beam, block, post and rock build()
  //  makes is kept as a capsule, a yawed box or a capped ellipsoid in a 6 m
  //  grid, so a gull's landing curve or climb-out is tested before it is flown
  // ============================================================
  const AIR = { on: false, list: [], grid: new Map(), cell: 6, pad: 0.6 };
  function airKey(gx, gz) { return (gx + 32768) * 65536 + (gz + 32768); }
  function airAdd(o, x0, x1, z0, z1) {
    if (!AIR.on) return;
    AIR.list.push(o);
    const c = AIR.cell, p = AIR.pad;
    for (let gx = Math.floor((x0 - p) / c); gx <= Math.floor((x1 + p) / c); gx++) {
      for (let gz = Math.floor((z0 - p) / c); gz <= Math.floor((z1 + p) / c); gz++) {
        const k = airKey(gx, gz);
        let b = AIR.grid.get(k);
        if (!b) { b = []; AIR.grid.set(k, b); }
        b.push(o);
      }
    }
  }
  function airCapsule(ax, ay, az, bx, by, bz, r) {
    const upright = Math.abs(ax - bx) + Math.abs(az - bz) < 1e-6;
    airAdd({ k: 0, ax: ax, ay: ay, az: az, bx: bx, by: by, bz: bz, r: r, top: Math.max(ay, by) + (upright ? 0 : r) },
      Math.min(ax, bx) - r, Math.max(ax, bx) + r, Math.min(az, bz) - r, Math.max(az, bz) + r);
  }
  // is (x, y, z) within c of anything solid? Things whose top is under
  // `above` are left out (the surface a bird comes down on)
  function airHit(x, y, z, c, above) {
    const b = AIR.grid.get(airKey(Math.floor(x / AIR.cell), Math.floor(z / AIR.cell)));
    if (!b) return false;
    for (let i = 0; i < b.length; i++) {
      const o = b[i];
      if (o.top < above || y - c > o.top) continue;
      if (o.k === 0) {
        const vx = o.bx - o.ax, vy = o.by - o.ay, vz = o.bz - o.az, wx = x - o.ax, wy = y - o.ay, wz = z - o.az;
        const l2 = vx * vx + vy * vy + vz * vz;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy + wz * vz) / l2)) : 0;
        const dx = wx - vx * t, dy = wy - vy * t, dz = wz - vz * t, rr = o.r + c;
        if (dx * dx + dy * dy + dz * dz < rr * rr) return true;
      } else if (o.k === 1) {
        const dx = x - o.cx, dz = z - o.cz, lx = o.co * dx - o.si * dz, lz = o.si * dx + o.co * dz, ly = y - o.cy;
        const ex = Math.max(0, Math.abs(lx) - o.hx), ey = Math.max(0, Math.abs(ly) - o.hy), ez = Math.max(0, Math.abs(lz) - o.hz);
        if (ex * ex + ey * ey + ez * ez < c * c) return true;
      } else {
        const dx = (x - o.cx) / (o.rh + c), dy = (y - o.cy) / (o.rv + c), dz = (z - o.cz) / (o.rh + c);
        if (dx * dx + dy * dy + dz * dz < 1) return true;
      }
    }
    return false;
  }

  // the tallest top of anything within r (ground plan) of (x, z)
  function airTop(x, z, r) {
    const b = AIR.grid.get(airKey(Math.floor(x / AIR.cell), Math.floor(z / AIR.cell)));
    let top = -1e9;
    if (b) for (let i = 0; i < b.length; i++) {
      const o = b[i];
      if (o.top <= top) continue;
      let d;
      if (o.k === 0) {
        const vx = o.bx - o.ax, vz = o.bz - o.az, wx = x - o.ax, wz = z - o.az, l2 = vx * vx + vz * vz;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / l2)) : 0;
        d = Math.hypot(wx - vx * t, wz - vz * t) - o.r;
      } else if (o.k === 1) {
        const dx = x - o.cx, dz = z - o.cz, lx = o.co * dx - o.si * dz, lz = o.si * dx + o.co * dz;
        d = Math.hypot(Math.max(0, Math.abs(lx) - o.hx), Math.max(0, Math.abs(lz) - o.hz));
      } else d = Math.hypot(x - o.cx, z - o.cz) - o.rh;
      if (d < r) top = o.top;
    }
    return top;
  }
  // the drawn solids themselves (the pier soup and the rocks) as triangles in
  // a 4 m grid: where a segment first crosses one (0..1), or -1
  const TRI = { p: null, grid: new Map(), cell: 4 };
  function triBuild(soups) {
    let n = 0;
    for (let i = 0; i < soups.length; i++) n += soups[i].p.length;
    const P = new Float32Array(n);
    let o = 0;
    for (let i = 0; i < soups.length; i++) { P.set(soups[i].p, o); o += soups[i].p.length; }
    TRI.p = P; TRI.grid.clear();
    const c = TRI.cell;
    for (let i = 0; i + 8 < P.length; i += 9) {
      const x0 = Math.min(P[i], P[i + 3], P[i + 6]), x1 = Math.max(P[i], P[i + 3], P[i + 6]);
      const z0 = Math.min(P[i + 2], P[i + 5], P[i + 8]), z1 = Math.max(P[i + 2], P[i + 5], P[i + 8]);
      for (let gx = Math.floor(x0 / c); gx <= Math.floor(x1 / c); gx++) for (let gz = Math.floor(z0 / c); gz <= Math.floor(z1 / c); gz++) {
        const k = airKey(gx, gz);
        let b = TRI.grid.get(k);
        if (!b) { b = []; TRI.grid.set(k, b); }
        b.push(i);
      }
    }
  }
  function triHit(ax, ay, az, bx, by, bz) {
    const P = TRI.p;
    if (!P) return -1;
    const c = TRI.cell, dx = bx - ax, dy = by - ay, dz = bz - az;
    let best = -1;
    for (let gx = Math.floor(Math.min(ax, bx) / c); gx <= Math.floor(Math.max(ax, bx) / c); gx++) {
      for (let gz = Math.floor(Math.min(az, bz) / c); gz <= Math.floor(Math.max(az, bz) / c); gz++) {
        const L = TRI.grid.get(airKey(gx, gz));
        if (!L) continue;
        for (let j = 0; j < L.length; j++) {
          const i = L[j];
          const e1x = P[i + 3] - P[i], e1y = P[i + 4] - P[i + 1], e1z = P[i + 5] - P[i + 2];
          const e2x = P[i + 6] - P[i], e2y = P[i + 7] - P[i + 1], e2z = P[i + 8] - P[i + 2];
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det, tx = ax - P[i], ty = ay - P[i + 1], tz = az - P[i + 2];
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t >= 0 && t <= 1 && (best < 0 || t < best)) best = t;
        }
      }
    }
    return best;
  }

  const BOX = new THREE.BoxGeometry(1, 1, 1);
  // a box from a to b (world points), w wide and h tall
  function beam(soup, ax, ay, az, bx, by, bz, w, h, col) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    airCapsule(ax, ay, az, bx, by, bz, 0.5 * Math.hypot(w, h));
    _v.set(dx / len, dy / len, dz / len);
    _q.setFromUnitVectors(_X, _v);
    _s.set(len, h, w);
    _m4.compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s);
    soup.add(BOX, _m4, col);
  }
  // an axis-aligned-to-yaw box centred at (x,y,z)
  function block(soup, x, y, z, yaw, sx, sy, sz, col) {
    if (AIR.on) {
      const co = Math.cos(yaw), si = Math.sin(yaw), ex = Math.abs(co) * sx / 2 + Math.abs(si) * sz / 2, ez = Math.abs(si) * sx / 2 + Math.abs(co) * sz / 2;
      airAdd({ k: 1, cx: x, cy: y, cz: z, co: co, si: si, hx: sx / 2, hy: sy / 2, hz: sz / 2, top: y + sy / 2 }, x - ex, x + ex, z - ez, z + ez);
    }
    _e.set(0, yaw, 0); _q.setFromEuler(_e); _s.set(sx, sy, sz);
    _m4.compose(new THREE.Vector3(x, y, z), _q, _s);
    soup.add(BOX, _m4, col);
  }
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const CYL_SHUT = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
  // a piling's end grain: a thin closed disc on its top
  function capTop(soup, x, y, z, r, col) {
    _q.identity(); _s.set(r, 0.04, r);
    _m4.compose(new THREE.Vector3(x, y - 0.02, z), _q, _s);
    soup.add(CYL_SHUT, _m4, col);
  }
  function post(soup, x, y0, z, y1, r, col) {
    airCapsule(x, y0, z, x, y1, z, r);
    _q.identity(); _s.set(r, y1 - y0, r);
    _m4.compose(new THREE.Vector3(x, (y0 + y1) / 2, z), _q, _s);
    soup.add(CYL, _m4, col);
  }

  // ============================================================
  //  COLOURS. Everything here is authored DARK: this renderer is linear with
  //  an ACES curve and an sRGB encode, which lifts a linear 0.34 to ~200/255
  //  on screen (disaster_arena.js measured it on the bed rocks).
  // ============================================================
  const WOOD = [0x3d3124, 0x352a1f, 0x46382a, 0x2f261c];
  const WOOD_DRY = 0x4b3f31;
  const BARN = 0x5e5a4e, BARN_DK = 0x1b1c18, WEED = 0x19170d, WEED2 = 0x10160b, WEED_DK = 0x0b0d08;
  const PAINT_W = 0xb9bdb8, STEEL = 0x2a2c2e, BLACK = 0x121212;
  const TOWER = 0x5f93ad, ORANGE = 0xcf4d17, PURPLE = 0x4c2078, RED = 0xa81c1c;

  // A piling is a stack of sections so the tide band has vertices to live on.
  function piling(soup, x, z, bedY, topY, r, sea, salt) {
    const cuts = [bedY - 0.6, sea - 3.2, sea - 0.75, sea - 0.15, sea + 0.45, sea + 0.95, topY];
    for (let i = 0; i < cuts.length - 1; i++) {
      const y0 = Math.max(cuts[i], bedY - 0.6), y1 = Math.min(cuts[i + 1], topY);
      if (y1 - y0 < 0.02) continue;
      let col, rr = r;
      // weed: a dark olive-brown mottle, never a lit green (the underwater
      // grade lifts anything green into a pastel pole)
      const weed = function (px, py, pz, k) {
        if (py < sea - 9) return WEED_DK;
        return h01(k * 0.53 + salt, py * 2.3) > 0.5 ? WEED : WEED2;
      };
      if (i === 0) col = weed;
      else if (i === 1) { col = weed; rr = r * 1.08; }
      else if (i === 2 || i === 3) {            // the tide band: barnacle crust, speckled
        rr = r * 1.14;
        col = function (px, py, pz, k) { return h01(k * 0.37 + salt, px * 3.1 + pz) > 0.55 ? BARN : BARN_DK; };
      } else if (i === 4) col = 0x241d15;       // wet wood above the crust
      else col = WOOD[(salt | 0) & 3];
      post(soup, x, y0, z, y1, rr, col);
    }
  }

  // ============================================================
  //  OBSTACLES
  // ============================================================
  function obstacleGroup(list) {
    let cx = 0, cz = 0;
    for (const o of list) { cx += o.x; cz += o.z; }
    cx /= list.length; cz /= list.length;
    let r = 0;
    for (const o of list) r = Math.max(r, Math.hypot(o.x - cx, o.z - cz) + o.r);
    S.groups.push({ x: cx, z: cz, r: r, list: list });
    for (const o of list) S.obstacles.push(o);
  }
  S.addGroup = obstacleGroup;
  /* THE SHAPE OF EACH ROCK, for a body that comes right up to it. The circles
     above are what boats and shoals steer by; a lump could stand two metres
     out of one, and the shark you ride went into it. So each boulder also keeps
     how far it reaches in 24 directions at every 1.5 m of its height, read off
     its own triangles (world/shark_floor.js turns the shark on that). */
  const SK_N = 24, SK_H = 1.5;
  S.skins = [];
  function skinOf(P, m, x, z, y0, y1) {
    const nb = Math.max(1, Math.ceil((y1 - y0) / SK_H)), R = new Float32Array(nb * SK_N), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let rm = 0;
    for (let i = 0; i < P.length; i += 9) {
      a.fromArray(P, i).applyMatrix4(m); b.fromArray(P, i + 3).applyMatrix4(m); c.fromArray(P, i + 6).applyMatrix4(m);
      for (let u = 0; u <= 6; u++) for (let v = 0; v + u <= 6; v++) {
        const w = 6 - u - v, px = (a.x * u + b.x * v + c.x * w) / 6 - x, py = (a.y * u + b.y * v + c.y * w) / 6, pz = (a.z * u + b.z * v + c.z * w) / 6 - z;
        const j = Math.floor((py - y0) / SK_H); if (j < 0 || j >= nb) continue;
        const k = j * SK_N + (Math.floor((Math.atan2(pz, px) / 6.2831853 + 1) * SK_N) % SK_N), d = Math.hypot(px, pz); if (d > R[k]) R[k] = d; if (d > rm) rm = d;
      }
    }
    S.skins.push({ x: x, z: z, y0: y0, nb: nb, R: R, r: rm });
  }
  // how far the rock reaches at this height, in the direction of (dx, dz) from its middle
  S.skinR = function (k, y, dx, dz) {
    const j = Math.floor((y - k.y0) / SK_H); if (j < 0 || j >= k.nb) return 0;
    const f = (Math.atan2(dz, dx) / 6.2831853 + 1) * SK_N - 0.5, i = Math.floor(f), t = f - i, o = j * SK_N, a = k.R[o + ((i % SK_N) + SK_N) % SK_N], b = k.R[o + (i + 1) % SK_N];
    return a + (b - a) * t;
  };
  function blockedAt(x, z, pad) {
    const G = S.groups;
    pad = pad || 0;
    for (let i = 0; i < G.length; i++) {
      const g = G[i], gx = x - g.x, gz = z - g.z, gr = g.r + pad;
      if (gx * gx + gz * gz > gr * gr) continue;
      const L = g.list;
      for (let k = 0; k < L.length; k++) {
        const o = L[k], dx = x - o.x, dz = z - o.z, rr = o.r + pad;
        if (dx * dx + dz * dz < rr * rr) return o;
      }
    }
    return null;
  }

  // ============================================================
  //  BUILD
  // ============================================================
  function build() {
    const A = arena();
    if (!A || !A.root || !A.groundHeightAt) return false;
    const cx = A.center.x, cz = A.center.z, R = A.radius;
    const ground = function (x, z) { return A.groundHeightAt(x, z); };
    const SEA = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -0.8;
    const depth = CBZ.survFloodDepthMeanAt || function (x, z) { return SEA - ground(x, z); };
    // where this island's sea meets its sand along a bearing (bisection on the
    // same depth oracle shark_sim.js's measureWaterline uses)
    function waterlineAt(a) {
      let lo = R * 0.9, hi = R + 44;
      for (let it = 0; it < 22; it++) {
        const mid = (lo + hi) / 2;
        if (depth(cx + Math.cos(a) * mid, cz + Math.sin(a) * mid) > 0.02) hi = mid; else lo = mid;
      }
      return (lo + hi) / 2;
    }

    S.waterlineAt = waterlineAt;          // (modes/shark_life.js and world/shark_floor.js lay their own ground out from the same line)
    AIR.on = true;
    const root = new THREE.Group();
    root.name = "shark-sea-scene";
    root.userData.terrain = true;
    const wood = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    wood.name = "sea-scene-built";
    const stone = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    stone.name = "sea-scene-rock";
    const built = new Soup(), rocks = new Soup();

    // ---- THE PIER ---------------------------------------------------------
    const th = PIER_BEARING, ux = Math.cos(th), uz = Math.sin(th), vx = -uz, vz = ux;
    const yaw = -th;                      // local +X of a box points down the pier
    const WLp = waterlineAt(th);
    const R0 = R - 5;                     // the pier starts on the grass
    const L = WLp + PIER_PAST_WL - R0;    // total length
    const HEAD = 7, HEADW = 7;            // T-head depth along the axis, half width
    const DY = SEA + 1.95;                // deck top
    const RAMP = 11;
    const px = function (s, l) { return cx + ux * (R0 + s) + vx * l; };
    const pz = function (s, l) { return cz + uz * (R0 + s) + vz * l; };
    const g0 = ground(px(0, 0), pz(0, 0));
    const deckY = function (s) {
      if (s >= RAMP) return DY;
      const t = Math.max(0, s / RAMP);
      return g0 + 0.1 + (DY - g0 - 0.1) * (t * t * (3 - 2 * t));
    };
    const pierObs = [];

    // pilings: a bent of two every 4.5 m down the walkway, a 3 x 5 grid under the head
    const bents = [];
    for (let s = 5; s < L - HEAD - 1; s += 4.5) bents.push({ s: s, ls: [-1.55, 1.55] });
    for (let k = 0; k < 3; k++) bents.push({ s: L - HEAD + k * 3.5, ls: [-HEADW, -3.5, 0, 3.5, HEADW], head: true });
    let pn = 0;
    for (const b of bents) {
      const top = deckY(b.s) - 0.32;
      const lss = [];
      for (const l of b.ls) {
        const x = px(b.s, l), z = pz(b.s, l);
        const gy = ground(x, z);
        if (top - gy < 0.35) continue;
        // the head's outer corners stand 1.3 m proud of the deck, over the rail
        // (1.1 m): bollards to tie to, and posts a gull sits on clear of it
        const proud = b.head && Math.abs(l) === HEADW && (b.s === L - HEAD || b.s >= L - 0.1);
        piling(built, x, z, gy, proud ? DY + 1.3 : top, 0.21, SEA, pn++);
        if (proud) capTop(built, x, DY + 1.3, z, 0.21, WOOD[pn & 3]);
        lss.push({ l: l, x: x, z: z, gy: gy });
        if (gy < SEA - 0.3) pierObs.push({ x: x, z: z, r: 0.3, kind: "piling" });
        if (proud) S._perches = (S._perches || []).concat([{ x: x, y: DY + 1.3, z: z }]);
      }
      if (lss.length < 2) continue;
      const lo = lss[0], hi = lss[lss.length - 1];
      // pile cap across the bent
      beam(built, px(b.s, lo.l - 0.25), top, pz(b.s, lo.l - 0.25), px(b.s, hi.l + 0.25), top, pz(b.s, hi.l + 0.25), 0.3, 0.3, WOOD[1]);
      // X bracing between neighbours, down to a metre and a half under the sea
      for (let i = 0; i + 1 < lss.length; i++) {
        const a = lss[i], c = lss[i + 1];
        const yb = Math.max(Math.max(a.gy, c.gy) + 0.4, SEA - 1.6);
        if (top - yb < 0.8) continue;
        beam(built, a.x, top - 0.25, a.z, c.x, yb, c.z, 0.08, 0.2, WOOD[3]);
        beam(built, c.x, top - 0.25, c.z, a.x, yb, a.z, 0.08, 0.2, WOOD[3]);
      }
    }
    // stringers under the walkway, then under the head
    for (const l of [-1.35, 0, 1.35]) {
      for (let s = 0; s < L - HEAD; s += 2) {
        const s1 = Math.min(L - HEAD, s + 2);
        beam(built, px(s, l), deckY(s) - 0.19, pz(s, l), px(s1, l), deckY(s1) - 0.19, pz(s1, l), 0.14, 0.24, WOOD[2]);
      }
    }
    for (let l = -HEADW; l <= HEADW + 0.01; l += 1.75) {
      beam(built, px(L - HEAD - 0.2, l), DY - 0.19, pz(L - HEAD - 0.2, l), px(L + 0.2, l), DY - 0.19, pz(L + 0.2, l), 0.14, 0.24, WOOD[2]);
    }
    // deck planks, 0.26 m boards with a 4 cm gap, three tones
    let pk = 0;
    for (let s = 0.15; s < L - HEAD; s += 0.3) {
      block(built, px(s, 0), deckY(s) - 0.04, pz(s, 0), yaw, 0.26, 0.08, 3.5, WOOD[(pk++ * 7 + (h01(pk, 3) * 3 | 0)) & 3]);
    }
    for (let s = L - HEAD - 0.15; s < L + 0.2; s += 0.3) {
      block(built, px(s, 0), DY - 0.04, pz(s, 0), yaw, 0.26, 0.08, HEADW * 2 + 0.5, WOOD[(pk++ * 7 + (h01(pk, 5) * 3 | 0)) & 3]);
    }
    // railings: posts every 2.25 m, a top and a mid rail
    function railRun(s0, l0, s1, l1, yA, yB, n) {
      for (let i = 0; i <= n; i++) {
        const f = i / n, s = s0 + (s1 - s0) * f, l = l0 + (l1 - l0) * f, y = yA + (yB - yA) * f;
        beam(built, px(s, l), y, pz(s, l), px(s, l), y + 1.1, pz(s, l), 0.11, 0.11, WOOD_DRY);
      }
      for (const hgt of [0.55, 1.08]) {
        beam(built, px(s0, l0), yA + hgt, pz(s0, l0), px(s1, l1), yB + hgt, pz(s1, l1), 0.07, 0.09, WOOD_DRY);
      }
    }
    for (const side of [-1, 1]) {
      for (let s = 2; s < L - HEAD - 0.1; s += 4.5) {
        const s1 = Math.min(L - HEAD, s + 4.5);
        railRun(s, 1.7 * side, s1, 1.7 * side, deckY(s), deckY(s1), 2);
      }
      railRun(L + 0.1, 0, L + 0.1, HEADW * side, DY, DY, 3);               // seaward edge
      railRun(L - HEAD, HEADW * side, L + 0.1, HEADW * side, DY, DY, 3);   // the ends
    }
    railRun(L - HEAD, 1.7, L - HEAD, HEADW, DY, DY, 2);                    // landward edge, north half
    // (the south half is open: that is where the gangway goes down)

    // lamp posts on the head, and on the walkway every 18 m
    function lamp(s, l) {
      const x = px(s, l), z = pz(s, l), y = deckY(s);
      post(built, x, y, z, y + 3.6, 0.07, STEEL);
      beam(built, x, y + 3.55, z, x + vx * -Math.sign(l || 1) * 0.5, y + 3.55, z + vz * -Math.sign(l || 1) * 0.5, 0.06, 0.06, STEEL);
      block(built, x + vx * -Math.sign(l || 1) * 0.55, y + 3.45, z + vz * -Math.sign(l || 1) * 0.55, yaw, 0.28, 0.22, 0.28, 0xd8d0b0);
    }
    for (let s = 14; s < L - HEAD; s += 18) lamp(s, 1.7);
    lamp(L - 0.2, HEADW - 0.1); lamp(L - 0.2, -HEADW + 0.1);
    // benches facing out to sea
    for (const l of [-3.8, 3.8]) {
      const s = L - 1.2, x = px(s, l), z = pz(s, l);
      block(built, x, DY + 0.45, z, yaw, 0.45, 0.06, 1.8, WOOD_DRY);
      block(built, x - ux * 0.22, DY + 0.75, z - uz * 0.22, yaw, 0.06, 0.4, 1.8, WOOD_DRY);
      for (const e of [-0.8, 0.8]) block(built, x + vx * e, DY + 0.22, z + vz * e, yaw, 0.4, 0.44, 0.07, STEEL);
    }
    // a life ring on the head's north rail, a fish-cleaning table
    {
      const s = L - HEAD + 3, l = HEADW + 0.08, x = px(s, l), z = pz(s, l);
      const ring = new THREE.TorusGeometry(0.36, 0.09, 6, 14);
      _e.set(0, yaw, 0); _q.setFromEuler(_e); _s.set(1, 1, 1);
      _m4.compose(new THREE.Vector3(x, DY + 0.8, z), _q, _s);
      built.add(ring, _m4, function (qx, qy, qz, k) { return ((Math.atan2(qy - DY - 0.8, (qx - x) * ux + (qz - z) * uz) + 3.2) * 2 | 0) & 1 ? ORANGE : PAINT_W; });
      ring.dispose();
      const tx = px(L - HEAD + 1.2, 4.6), tz = pz(L - HEAD + 1.2, 4.6);
      block(built, tx, DY + 0.9, tz, yaw, 0.7, 0.07, 1.6, PAINT_W);
      for (const e of [-0.65, 0.65]) block(built, tx + vx * e, DY + 0.45, tz + vz * e, yaw, 0.6, 0.9, 0.06, STEEL);
    }
    // steps down off the landward end onto the grass
    for (let i = 0; i < 3; i++) block(built, px(-0.35 - i * 0.35, 0), g0 + 0.05, pz(-0.35 - i * 0.35, 0), yaw, 0.35, 0.1 + 0.001 * i, 3.2, WOOD[i & 3]);

    // the landing pontoon on the head's south side, and the gangway down to it
    const PS0 = L - HEAD - 6, PS1 = L + 2, PL = -HEADW - 1.9, PTOP = SEA + 0.42;
    block(built, px((PS0 + PS1) / 2, PL), PTOP - 0.22, pz((PS0 + PS1) / 2, PL), yaw, PS1 - PS0, 0.44, 2.6, 0x4a4a46);
    for (let s = PS0 + 0.2; s < PS1; s += 0.34) block(built, px(s, PL), PTOP + 0.01, pz(s, PL), yaw, 0.28, 0.05, 2.5, WOOD[(s * 3 | 0) & 3]);
    for (let s = PS0 + 1; s < PS1; s += 3.2) {             // cleats on the outer edge
      block(built, px(s, PL - 1.15), PTOP + 0.09, pz(s, PL - 1.15), yaw, 0.34, 0.08, 0.08, STEEL);
    }
    // black fenders along the outer edge
    for (let s = PS0 + 0.8; s < PS1; s += 2.4) block(built, px(s, PL - 1.36), PTOP - 0.18, pz(s, PL - 1.36), yaw, 0.7, 0.26, 0.14, BLACK);
    {
      const gs0 = L - HEAD + 0.4, gl0 = -3.2, gs1 = PS0 + 3.2, gl1 = PL + 0.5;
      beam(built, px(gs0, gl0), DY, pz(gs0, gl0), px(gs1, gl1), PTOP + 0.05, pz(gs1, gl1), 1.1, 0.08, 0x6a6a64);
      for (const e of [-0.55, 0.55]) {
        beam(built, px(gs0, gl0 + e), DY + 0.95, pz(gs0, gl0 + e), px(gs1, gl1 + e), PTOP + 1.0, pz(gs1, gl1 + e), 0.05, 0.05, STEEL);
      }
    }
    for (let s = PS0; s <= PS1 + 0.01; s += 2) pierObs.push({ x: px(s, PL), z: pz(s, PL), r: 1.4, kind: "pontoon" });
    obstacleGroup(pierObs);
    const moorings = CBZ.sharkSeaMoorings = [];
    const pierHeading = th;            // boats lie along the pier axis
    moorings.push({ x: px(PS0 + 2.5, PL - 3.4), z: pz(PS0 + 2.5, PL - 3.4), heading: pierHeading, kind: "pontoon", maxLoa: 8 });
    moorings.push({ x: px(PS1 - 2.5, PL - 3.4), z: pz(PS1 - 2.5, PL - 3.4), heading: pierHeading, kind: "pontoon", maxLoa: 8 });
    S.pier = { bearing: th, root: R0, length: L, waterline: WLp, deckY: DY,
      head: { x: px(L - HEAD / 2, 0), z: pz(L - HEAD / 2, 0) },
      mid: { x: px((WLp - R0 + L) / 2, 0), z: pz((WLp - R0 + L) / 2, 0) } };

    // ---- THE LIFEGUARD TOWER AND THE FLAGS ---------------------------------
    {
      const a = th - 0.2, WLt = waterlineAt(a), r = WLt - 9;
      const tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r, gy = ground(tx, tz);
      const tyaw = -a;
      const ox = Math.cos(a), oz = Math.sin(a), sx = -oz, sz = ox;
      const P = gy + 2.2;                 // platform height
      for (const e of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const lx = tx + ox * e[0] * 1.1 + sx * e[1] * 1.1, lz = tz + oz * e[0] * 1.1 + sz * e[1] * 1.1;
        beam(built, lx, gy - 0.3, lz, lx, P, lz, 0.16, 0.16, PAINT_W);
      }
      beam(built, tx + ox * 1.1 + sx * -1.1, gy + 0.3, tz + oz * 1.1 + sz * -1.1, tx + ox * 1.1 + sx * 1.1, P - 0.2, tz + oz * 1.1 + sz * 1.1, 0.08, 0.1, PAINT_W);
      beam(built, tx - ox * 1.1 + sx * -1.1, gy + 0.3, tz - oz * 1.1 + sz * -1.1, tx - ox * 1.1 + sx * 1.1, P - 0.2, tz - oz * 1.1 + sz * 1.1, 0.08, 0.1, PAINT_W);
      block(built, tx + ox * 0.6, P + 0.06, tz + oz * 0.6, tyaw, 3.8, 0.12, 2.8, PAINT_W);   // deck, overhanging seaward
      block(built, tx - ox * 0.2, P + 1.1, tz - oz * 0.2, tyaw, 2.2, 2.0, 2.4, TOWER);       // cabin
      block(built, tx + ox * 0.92, P + 1.35, tz + oz * 0.92, tyaw, 0.04, 0.8, 1.9, 0x1a2a33); // the window facing the sea
      beam(built, tx - ox * 1.6, P + 2.1, tz - oz * 1.6, tx + ox * 1.5, P + 2.45, tz + oz * 1.5, 3.0, 0.1, 0xd7d9d4); // roof
      beam(built, tx - ox * 1.3, P, tz - oz * 1.3, tx - ox * 4.4, gy + 0.05, tz - oz * 4.4, 1.0, 0.08, PAINT_W);        // ramp
      for (const e of [-1, 1]) {                                                            // deck rail
        const rx = tx + ox * 2.4 + sx * e * 1.35, rz = tz + oz * 2.4 + sz * e * 1.35;
        beam(built, rx, P + 1.0, rz, tx + ox * 1.1 + sx * e * 1.35, P + 1.0, tz + oz * 1.1 + sz * e * 1.35, 0.06, 0.06, PAINT_W);
        beam(built, rx, P, rz, rx, P + 1.0, rz, 0.07, 0.07, PAINT_W);
      }
      beam(built, tx + ox * 2.4 + sx * -1.35, P + 1.0, tz + oz * 2.4 + sz * -1.35, tx + ox * 2.4 + sx * 1.35, P + 1.0, tz + oz * 2.4 + sz * 1.35, 0.06, 0.06, PAINT_W);
      // a rescue board leaning on the legs
      beam(built, tx + sx * 1.3, gy + 0.1, tz + sz * 1.3, tx + sx * 1.35 + ox * 0.3, gy + 2.8, tz + sz * 1.35 + oz * 0.3, 0.55, 0.08, 0xc9a51f);
      // the flag pole: purple (dangerous marine life) over red (no swimming)
      const fx = tx + sx * 3.2 + ox * 1.5, fz = tz + sz * 3.2 + oz * 1.5;
      post(built, fx, gy - 0.4, fz, gy + 6.8, 0.045, PAINT_W);
      block(built, fx + sx * 0.62, gy + 6.35, fz + sz * 0.62, tyaw, 0.03, 0.75, 1.2, PURPLE);
      block(built, fx + sx * 0.62, gy + 5.45, fz + sz * 0.62, tyaw, 0.03, 0.75, 1.2, RED);
      S.tower = { x: tx, z: tz, y: P };
    }

    // ---- ROCK OUTCROPS + THE SEA STACK ------------------------------------
    // One jittered icosahedron per boulder. The jitter is hashed off the UNIT
    // vertex, so the copies of a vertex that three faces share all move the
    // same way and the rock stays watertight.
    const ICO = new THREE.IcosahedronGeometry(1, 2).toNonIndexed();
    function boulder(x, z, rw, top, salt, lean) {
      const bed = ground(x, z) - 1.2;
      const hgt = top - bed;
      // a rock standing in deep water gets a base to match, or it is a pencil
      rw = Math.max(rw, hgt * 0.26);
      const g = ICO.clone(), P = g.attributes.position.array;
      for (let i = 0; i < P.length; i += 3) {
        const k = Math.round(P[i] * 97) * 7 + Math.round(P[i + 1] * 97) * 131 + Math.round(P[i + 2] * 97) * 1009;
        // lumps, not crumples: low-frequency swell off the unit direction plus
        // a little per-vertex grit
        const ux0 = P[i], uy0 = P[i + 1], uz0 = P[i + 2], sp = salt * 0.37;
        const j = 0.86 + 0.13 * Math.sin(ux0 * 2.7 + sp) * Math.cos(uz0 * 2.3 - sp * 1.3) +
          0.09 * Math.sin(uy0 * 3.9 + ux0 * 1.7 + sp * 2.1) + (h01(k * 0.013 + salt, salt * 1.7) - 0.5) * 0.08;
        P[i] *= j; P[i + 2] *= j; P[i + 1] *= 0.9 + (j - 0.86) * 0.6;
        // a flatter top, a fuller foot
        if (P[i + 1] > 0.55) P[i + 1] = 0.55 + (P[i + 1] - 0.55) * 0.45;
        if (P[i + 1] < -0.3) { P[i] *= 1.15; P[i + 2] *= 1.15; }
      }
      g.computeVertexNormals();
      _e.set(lean || 0, h01(salt, 9) * 6.28, (lean || 0) * 0.6); _q.setFromEuler(_e);
      _s.set(rw, hgt / 1.55, rw * (0.75 + h01(salt, 4) * 0.4));
      // the scaled unit shape spans -1..0.55 in y after the flattening, so the
      // centre that puts its crown at `top` is top - 0.55 * sy
      const sy = hgt / 1.55;
      _m4.compose(new THREE.Vector3(x, top - 0.55 * sy, z), _q, _s);
      // for the birds: an ellipsoid round the lumps, capped at the flattened crown
      const rh = rw * 1.15 * Math.max(1, 0.75 + h01(salt, 4) * 0.4);
      airAdd({ k: 2, cx: x, cy: top - 0.55 * sy, cz: z, rh: rh, rv: sy * 1.05, top: top }, x - rh, x + rh, z - rh, z + rh);
      rocks.add(g, _m4, function (qx, qy, qz, k) {
        const d = qy - SEA;
        const n = h01(k * 0.71 + salt, qx * 0.3 + qz);
        if (d > 0.9) return d > 2.2 && n > 0.8 ? 0x55534b : (n > 0.5 ? 0x24211c : 0x1b1915);   // dry basalt, guano flecks up top
        if (d > -0.5) return n > 0.7 ? 0x3a3831 : 0x0e0f0d;                                   // the wet black band
        return d > -6 ? (n > 0.5 ? 0x16150d : 0x10120b) : 0x0b0d09;                           // weed, then dark
      });
      skinOf(g.attributes.position.array, _m4, x, z, bed, top);
      g.dispose();
      // its radius where it breaks the surface (the unit shape is ~a sphere
      // below the flattened crown), which is what a swimmer or a hull meets
      const yu = (SEA - (top - 0.55 * sy)) / sy;
      return rw * 0.92 * Math.sqrt(Math.max(0.04, 1 - yu * yu));
    }
    const OUTCROPS = [
      { a: th + 0.95, r: 18, n: 4, big: 3.4 },
      { a: th + 2.2, r: 26, n: 5, big: 4.2 },
      { a: th + 3.5, r: 14, n: 3, big: 3.0 },
      { a: th + 4.4, r: 30, n: 5, big: 4.6 },
      { a: th - 0.95, r: 22, n: 4, big: 3.6 },
    ];
    const perches = S._perches || [];
    OUTCROPS.forEach(function (O, oi) {
      const WLo = waterlineAt(O.a), obs = [];
      const bx = cx + Math.cos(O.a) * (WLo + O.r), bz = cz + Math.sin(O.a) * (WLo + O.r);
      for (let i = 0; i < O.n; i++) {
        const ang = h01(oi * 13 + i, 1) * 6.28, dist = i === 0 ? 0 : 2.5 + h01(oi * 13 + i, 2) * 5.5;
        const x = bx + Math.cos(ang) * dist, z = bz + Math.sin(ang) * dist;
        const rw = i === 0 ? O.big : 1.2 + h01(oi, i + 3) * 2.1;
        const top = SEA + (i === 0 ? 2.2 + h01(oi, 7) * 2.6 : -0.4 + h01(oi * 5 + i, 8) * 1.6);
        const rs = boulder(x, z, rw, top, oi * 17 + i * 3 + 1, (h01(oi, i + 11) - 0.5) * 0.4);
        obs.push({ x: x, z: z, r: Math.max(0.6, rs), kind: "rock", under: top < SEA - 0.2 });
        if (i === 0) perches.push({ x: x, y: top - 0.1, z: z });
      }
      obstacleGroup(obs);
    });
    // THE SEA STACK: a tall broken pillar with a skeletal beacon on top
    {
      const a = th + 0.62, WLs = waterlineAt(a), r = WLs + 44;
      const sx0 = cx + Math.cos(a) * r, sz0 = cz + Math.sin(a) * r;
      const top = SEA + 10;
      // a craggy column: a broad foot, a body, a crown, and two fallen blocks
      const r0 = boulder(sx0, sz0, 10, SEA + 2.2, 991, 0.05);
      boulder(sx0 + 0.8, sz0 - 0.6, 6.4, top - 2.5, 992, -0.06);
      boulder(sx0 - 0.4, sz0 + 0.3, 4.4, top + 1.2, 994, 0.08);
      const r1 = boulder(sx0 + 8, sz0 - 4, 4.2, SEA + 2.4, 993, -0.12);
      const r2 = boulder(sx0 - 7, sz0 + 6, 3.6, SEA + 0.8, 995, 0.2);
      obstacleGroup([
        { x: sx0, z: sz0, r: r0, kind: "stack" },
        { x: sx0 + 8, z: sz0 - 4, r: r1, kind: "rock" },
        { x: sx0 - 7, z: sz0 + 6, r: r2, kind: "rock" },
      ]);
      // beacon: a four-legged steel frame, a platform, a daymark and a lantern
      const by = top + 1.05, H = 5.5;
      for (const e of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        beam(built, sx0 + e[0] * 1.0, by - 0.4, sz0 + e[1] * 1.0, sx0 + e[0] * 0.35, by + H, sz0 + e[1] * 0.35, 0.12, 0.12, PAINT_W);
      }
      for (let k = 1; k < 4; k++) {
        const y = by + H * k / 4, w = 1.0 - 0.65 * k / 4;
        beam(built, sx0 - w, y, sz0 - w, sx0 + w, y, sz0 - w, 0.06, 0.06, PAINT_W);
        beam(built, sx0 - w, y, sz0 + w, sx0 + w, y, sz0 + w, 0.06, 0.06, PAINT_W);
        beam(built, sx0 - w, y, sz0 - w, sx0 - w, y, sz0 + w, 0.06, 0.06, PAINT_W);
        beam(built, sx0 + w, y, sz0 - w, sx0 + w, y, sz0 + w, 0.06, 0.06, PAINT_W);
      }
      block(built, sx0, by + H * 0.62, sz0, -a, 0.06, 1.4, 1.4, RED);                  // daymark
      block(built, sx0, by + H, sz0, 0, 1.1, 0.12, 1.1, STEEL);
      post(built, sx0, by + H, sz0, by + H + 0.9, 0.24, 0xd8d6c8);
      S.stack = { x: sx0, z: sz0, top: top, light: { x: sx0, y: by + H + 1.05, z: sz0 } };
      perches.push({ x: sx0 + 8, y: SEA + 2.3, z: sz0 - 4 });
      perches.push({ x: sx0 + 3.5, y: top - 2.6, z: sz0 - 3.5 });
    }
    // rubble and fallen boards around the pier's feet, under water
    for (let i = 0; i < 9; i++) {
      const s = WLp - R0 + 3 + h01(i, 21) * (L - (WLp - R0) - 2), l = (h01(i, 22) - 0.5) * 12;
      const x = px(s, l), z = pz(s, l), gy = ground(x, z);
      if (gy > SEA - 1.5) continue;
      boulder(x, z, 0.6 + h01(i, 23) * 0.9, gy + 0.5 + h01(i, 24) * 0.6, 501 + i * 7, 0.3);
    }
    ICO.dispose();

    const builtMesh = built.mesh(wood, "sea-scene-pier");
    builtMesh.castShadow = true; builtMesh.receiveShadow = true;
    root.add(builtMesh);
    const rockMesh = rocks.mesh(stone, "sea-scene-rocks");
    rockMesh.castShadow = true; rockMesh.receiveShadow = true;
    root.add(rockMesh);
    // a perch is where the drawn top really is under it (a rock's crown is
    // lumpy; a post's top is open), not where it was meant to be
    triBuild([built, rocks]);
    for (let i = 0; i < perches.length; i++) {
      const pc = perches[i], h = triHit(pc.x, pc.y + 1.2, pc.z, pc.x, pc.y - 1.5, pc.z), y = pc.y + 1.2 - 2.7 * h;
      if (h >= 0 && Math.abs(y - pc.y) < 0.9) pc.y = y;
    }

    // ============================================================
    //  THINGS THAT FLOAT — instanced, bobbed on the live sea
    // ============================================================
    function whiteColors(geo) {
      const n = geo.attributes.position.count;
      geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      return geo;
    }
    // ---- swim-zone floats + mooring balls: one sphere, many sizes -------------
    const fl = S.floatPts = [];
    {
      const a0 = th - 0.075, a1 = th - 0.42;
      const arcR = function (a) { return waterlineAt(a) + SWIM_R; };
      const corner = function (a) { return { x: cx + Math.cos(a) * arcR(a), z: cz + Math.sin(a) * arcR(a) }; };
      // one polyline: in from the shore, round the arc, back to the shore;
      // floats every 1.25 m along it, a red marker at each corner and every
      // tenth float
      const path = [];
      const inA = waterlineAt(a0) + 3, inB = waterlineAt(a1) + 3;
      path.push({ x: cx + Math.cos(a0) * inA, z: cz + Math.sin(a0) * inA, corner: true });
      const steps = 40;
      for (let i = 0; i <= steps; i++) { const p = corner(a0 + (a1 - a0) * i / steps); p.corner = i === 0 || i === steps; path.push(p); }
      path.push({ x: cx + Math.cos(a1) * inB, z: cz + Math.sin(a1) * inB, corner: true });
      let carry = 0, k = 0;
      for (let i = 0; i + 1 < path.length; i++) {
        const p0 = path[i], p1 = path[i + 1];
        const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        for (let d = carry; d < len; d += 1.25) {
          const f = d / len, marker = (p0.corner && d === carry && d < 0.01) || (k % 10) === 0;
          fl.push({ x: p0.x + (p1.x - p0.x) * f, z: p0.z + (p1.z - p0.z) * f,
            s: marker ? 0.34 : 0.19, sy: marker ? 0.9 : 0.72, sink: marker ? 0.12 : 0.07,
            col: marker ? RED : ((k & 1) ? 0xe2b21a : 0xd9d9d0) });
          k++;
          carry = d + 1.25 - len;
        }
        if (carry < 0) carry = 0;
      }
      S.swimZone = { a0: a0, a1: a1, r: SWIM_R };
    }
    // the mooring field: two staggered rows off the pier head, to the north
    const balls = [];
    for (let i = 0; i < 8; i++) {
      const a = th + 0.07 + (i % 4) * 0.075 + (i >= 4 ? 0.035 : 0);
      const r = WLp + 58 + (i >= 4 ? 26 : 0) + h01(i, 31) * 6;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      balls.push({ x: x, z: z });
      fl.push({ x: x, z: z, s: 0.46, sy: 0.9, col: 0xe8e8e4, sink: 0.2 });
      moorings.push({ x: x, z: z, heading: a + Math.PI / 2, kind: "ball", maxLoa: 16 });
    }
    {
      const geo = whiteColors(new THREE.SphereGeometry(1, 10, 7));
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
      mat.name = "sea-scene-floats";
      const im = new THREE.InstancedMesh(geo, mat, fl.length);
      for (let i = 0; i < fl.length; i++) im.setColorAt(i, _col.setHex(fl[i].col));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.name = "sea-scene-floats";
      im.frustumCulled = false;          // spread around the island; a static bound would be wrong
      root.add(im);
      S.floats = im;
    }
    // ---- channel buoys: red nuns to starboard coming in (IALA B), green cans ----
    const navs = S.navPts = [];
    {
      const aC = th + 0.035;              // the approach runs just north of the pier line
      const gates = [WLp + 62, WLp + 105, WLp + 150];
      gates.forEach(function (r, gi) {
        for (const side of [-1, 1]) {
          const a = aC + side * 14 / r;
          // coming IN (toward the island) starboard is the +bearing side
          navs.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, col: side > 0 ? RED : 0x1f7a3a, lamp: side > 0 ? 0xff3a2a : 0x3aff6a, ph: gi * 0.9 + (side > 0 ? 0 : 0.45) });
        }
      });
      // a yellow special mark on the swim zone's outer corner
      const ay = th - 0.42, ry = waterlineAt(ay) + SWIM_R + 6;
      navs.push({ x: cx + Math.cos(ay) * ry, z: cz + Math.sin(ay) * ry, col: 0xd9a615, lamp: 0xffd23a, ph: 0.2 });
      // one buoy geometry: a flared float, a cage column, a lantern cap
      const parts = new Soup();
      _q.identity();
      _s.set(1, 1, 1);
      const addG = function (geo, y, col) { _m4.compose(new THREE.Vector3(0, y, 0), _q, _s); parts.add(geo, _m4, col); geo.dispose(); };
      addG(new THREE.CylinderGeometry(0.75, 0.62, 0.9, 12), 0.05, 0xffffff);
      addG(new THREE.CylinderGeometry(0.42, 0.75, 0.3, 12), 0.65, 0xffffff);
      addG(new THREE.CylinderGeometry(0.16, 0.36, 1.9, 8), 1.75, 0xffffff);
      addG(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 8), 2.72, 0x444444);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(parts.p, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(parts.n, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(parts.c, 3));
      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
      mat.name = "sea-scene-navbuoys";
      const im = new THREE.InstancedMesh(geo, mat, navs.length);
      for (let i = 0; i < navs.length; i++) im.setColorAt(i, _col.setHex(navs[i].col));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.name = "sea-scene-navbuoys"; im.frustumCulled = false;
      root.add(im); S.navs = im;
      // lanterns: unlit, so they read as lights at dusk; they flash
      const lg = whiteColors(new THREE.SphereGeometry(0.17, 8, 6));
      const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true });
      lm.name = "sea-scene-lanterns";
      const li = new THREE.InstancedMesh(lg, lm, navs.length + 1);
      for (let i = 0; i < navs.length; i++) li.setColorAt(i, _col.setHex(navs[i].lamp));
      li.setColorAt(navs.length, _col.setHex(0xfff2c0));      // the stack's beacon
      if (li.instanceColor) li.instanceColor.needsUpdate = true;
      li.name = "sea-scene-lanterns"; li.frustumCulled = false;
      root.add(li); S.lamps = li;
      obstacleGroup(navs.map(function (n) { return { x: n.x, z: n.z, r: 0.8, kind: "buoy" }; }));
    }

    // ============================================================
    //  SEABIRDS — herring gulls from the bird kit at real size: 20 in the
    //  air (two orbits and a boat flock), the rest down on the posts and
    //  rocks, the water off the pier head and the stack, and the head's deck
    // ============================================================
    S.birdSt = [];
    if (CBZ.birdKit && CBZ.birdKit.flock && CBZ.loftKit && CBZ.loftKit.sweep) {
      const flocks = [
        { kind: "orbit", x: S.pier.head.x, z: S.pier.head.z, r: 19, h: 10, n: 7 },
        { kind: "orbit", x: S.stack.x, z: S.stack.z, r: 23, h: 15, n: 6 },
        { kind: "follow", r: 15, h: 8, n: 7, x: balls[2].x, z: balls[2].z },
      ];
      const spots = [];
      for (let i = 0; i < perches.length && i < 10; i++) spots.push({ kind: "perch", x: perches[i].x, y: perches[i].y, z: perches[i].z, by: null });
      for (let i = 0; i < 14; i++) {
        const c = i < 9 ? S.pier.head : S.stack;
        const a = h01(i, 61) * 6.283, d = (i < 9 ? 11 : 15) + h01(i, 62) * 16;
        const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
        if (blockedAt(x, z, 2.5) || ground(x, z) > SEA - 0.8) continue;
        spots.push({ kind: "float", x: x, y: SEA, z: z, by: null });
      }
      const bux = Math.cos(S.pier.bearing), buz = Math.sin(S.pier.bearing);
      // the head's deck in its own frame (along, across): the benches and the fish table kept clear
      S.gullDeck = { x: S.pier.head.x, z: S.pier.head.z, ux: bux, uz: buz, y: S.pier.deckY, a: 2.9, l: 6.2,
        avoid: [[2.3, 3.8], [2.3, -3.8], [-2.3, 4.6]] };
      for (let i = 0; i < 3; i++) spots.push({ kind: "walk", x: S.pier.head.x, y: S.pier.deckY, z: S.pier.head.z, by: null });
      // a spot is kept only if a gull standing there has a clear way up
      for (let i = spots.length - 1; i >= 0; i--) {
        const sp = spots[i];
        if (sp.kind === "walk") continue;
        const probe = { x: sp.x, y: sp.kind === "float" ? SEA - 0.15 : sp.y, z: sp.z, yaw: h01(i, 91) * 6.283 };
        if (!climbOut(probe, null, null)) spots.splice(i, 1);
      }
      S.gullSpots = spots; S.gullFlocks = flocks;
      const st = S.birdSt;
      flocks.forEach(function (F) { for (let i = 0; i < F.n; i++) { const g = newGull(st.length); joinFlock(g, F); st.push(g); } });
      spots.forEach(function (sp, i) {
        if ((sp.kind === "perch" && i % 4 === 3) || (sp.kind === "float" && i % 2)) return;   // leave some free
        const g = newGull(st.length);
        settle(g, sp);
        st.push(g);
      });
      const fl = CBZ.birdKit.flock("gull", st.length, { name: "sea-scene-gulls" });
      root.add(fl.mesh); root.add(fl.far);
      S.birds = fl;
    }

    AIR.on = false;
    A.root.add(root);
    S.group = root;
    S.built = true;
    root.visible = true;               // build() only ever runs inside a playing sharksim match
    tickFloats(0, true);
    tickBirds(0);
    return true;
  }

  // ============================================================
  //  ANIMATION
  // ============================================================
  const _p = new THREE.Vector3();
  function tickFloats(dt, force) {
    S.bobT -= dt;
    if (!force && S.bobT > 0) return;
    S.bobT = 1 / 20;
    const t = S.t;
    const cam = CBZ.camera && CBZ.camera.position;
    const fl = S.floatPts, im = S.floats;
    if (im) {
      for (let i = 0; i < fl.length; i++) {
        const f = fl[i];
        if (!force && cam) {
          const dx = cam.x - f.x, dz = cam.z - f.z;
          if (dx * dx + dz * dz > 360 * 360) continue;
        }
        const y = seaY(f.x, f.z);
        _e.set(Math.sin(t * 1.3 + i) * 0.12, 0, Math.cos(t * 1.1 + i * 0.7) * 0.12); _q.setFromEuler(_e);
        _s.set(f.s, f.s * f.sy, f.s);
        _m4.compose(_p.set(f.x, y + f.s * f.sy * 0.55 - f.sink, f.z), _q, _s);
        im.setMatrixAt(i, _m4);
      }
      im.instanceMatrix.needsUpdate = true;
    }
    const nv = S.navPts, nm = S.navs, lm = S.lamps;
    if (nm) {
      for (let i = 0; i < nv.length; i++) {
        const n = nv[i], y = seaY(n.x, n.z) - 0.35;
        const rx = Math.sin(t * 0.9 + n.ph * 3) * 0.09, rz = Math.cos(t * 0.8 + n.ph * 2) * 0.09;
        _e.set(rx, n.ph, rz); _q.setFromEuler(_e); _s.set(1, 1, 1);
        _m4.compose(_p.set(n.x, y, n.z), _q, _s);
        nm.setMatrixAt(i, _m4);
        // the lantern rides the top of the column; a 4 s cycle, 0.8 s on
        const on = ((t * 0.25 + n.ph) % 1) < 0.2;
        _s.setScalar(on ? 1.25 : 0.001);
        _m4.compose(_p.set(n.x + rz * -2.9, y + 2.95, n.z + rx * 2.9), _q.identity(), _s);
        lm.setMatrixAt(i, _m4);
      }
      nm.instanceMatrix.needsUpdate = true;
      if (S.stack) {
        const on = (t % 6) < 1.0 || ((t % 6) > 1.6 && (t % 6) < 2.4);   // group flash (2)
        _s.setScalar(on ? 2.4 : 0.001);
        _m4.compose(_p.set(S.stack.light.x, S.stack.light.y, S.stack.light.z), _q.identity(), _s);
        lm.setMatrixAt(nv.length, _m4);
      }
      lm.instanceMatrix.needsUpdate = true;
    }
  }
  function followTarget(F) {
    // a dead whale beats any boat there is (modes/shark_scent.js): from far off, the gulls over it are how you find it
    const W = CBZ.marineCarrion && CBZ.marineCarrion[0];
    if (W && W._carrion && W._carrion.food > 0) return W;
    // the flock goes to whatever boat is under way nearest its last spot
    const list = CBZ.seaCraft && CBZ.seaCraft.list ? CBZ.seaCraft.list() : null;
    let best = null, bd = 1e12;
    if (list) for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || r.dead || !r.pos) continue;
      const sp = Math.hypot(r.vx || 0, r.vz || 0) + Math.abs(r.v || 0);
      if (sp < 1.2) continue;
      const d = (r.pos.x - F.x) * (r.pos.x - F.x) + (r.pos.z - F.z) * (r.pos.z - F.z);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  }
  // ---- the gulls' lives --------------------------------------------------
  // modes: fly (an orbit), land (a curve down to a spot, the flare at the
  // end), perch, float, walk (the pier head), takeoff (hard beats, legs
  // down, climbing away)
  const GRAV = 9.81;
  function newGull(i) {
    return { i: i, F: null, mode: "fly", spot: null, dir: h01(i, 44) > 0.25 ? 1 : -1, ang: h01(i, 41) * 6.283,
      rr0: 15, rr: 15, hh0: 9, hh: 9, v: 7.5 + h01(i, 43) * 2.0, ph: h01(i, 46) * 6.283,
      x: 0, y: 0, z: 0, has: false, vx: 0, vy: 0, vz: 0, yaw: h01(i, 49) * 6.283, yawRate: 0, pitch: 0, roll: 0,
      clk: {}, P: {}, T: 0, next: 15 + h01(i, 47) * 60, sc: 0.93 + h01(i, 48) * 0.14, rs: 1 + i * 7919,
      look: 0, lk: 0, tilt: 0, tl: 0, lookT: 0, step: 0, wx: 0, wz: 0, wait: 0, peck: 0, L: null };
  }
  function rndOf(g) {
    return g.rnd || (g.rnd = function () { g.rs = (g.rs * 16807) % 2147483647; return (g.rs - 1) / 2147483646; });
  }
  function joinFlock(g, F) {
    g.F = F; g.mode = "fly";
    g.rr0 = F.r * (0.75 + h01(g.i, 42) * 0.5); g.hh0 = F.h + (h01(g.i, 45) - 0.5) * 5;
    if (!g.has) { g.rr = g.rr0; g.hh = g.hh0; return; }
    // carry on from where it is: the orbit through its position (its height
    // wobble included, so it does not drop), turning its way; what is under
    // its circle is read afresh on its first frame
    g.rr = Math.max(10, Math.hypot(g.x - F.x, g.z - F.z)); g.ang = Math.atan2(g.z - F.z, g.x - F.x);
    g.hh = g.y - seaY(g.x, g.z) - Math.sin(S.t * 0.31 + g.ph) * 2.0;
    g.flT = 0; g.topNow = null; g.topAhead = null; g.lift = 0;
    g.dir = (g.vx * -Math.sin(g.ang) + g.vz * Math.cos(g.ang)) >= 0 ? 1 : -1;
  }
  // the waterline sits a third of the way up a floating gull's body
  function draft(g) { return 0.15 * g.sc; }
  function deckPoint(k) {
    const D = S.gullDeck;
    for (let n = 0; n < 8; n++) {
      const a = (h01(k, 71 + n) * 2 - 1) * D.a, l = (h01(k, 81 + n) * 2 - 1) * D.l;
      let ok = true;
      for (const o of D.avoid) if (Math.hypot(a - o[0], l - o[1]) < 1.3) ok = false;
      if (ok) return { x: D.x + D.ux * a - D.uz * l, z: D.z + D.uz * a + D.ux * l };
    }
    return { x: D.x, z: D.z };
  }
  function settle(g, sp) {
    g.spot = sp; sp.by = g; g.F = null; g.L = null;
    g.mode = sp.kind;
    if (sp.kind === "walk" && !g.has) { const p = deckPoint(g.i * 7); sp.x = p.x; sp.z = p.z; }
    g.x = sp.x; g.z = sp.z;
    g.y = sp.kind === "float" ? seaY(sp.x, sp.z) - draft(g) : sp.y;
    g.wx = g.x; g.wz = g.z; g.wait = 0.5;
    g.vx = g.vy = g.vz = 0; g.pitch = 0; g.roll = 0; g.has = true;
    g.next = 20 + rndOf(g)() * 70;
  }
  // the k-th nearest free spot within 90 m
  function freeSpot(g, k) {
    const L = S.gullSpots, near = [];
    for (let j = 0; j < L.length; j++) {
      const s = L[j];
      if (s.by) continue;
      const d = s.kind === "walk" ? Math.hypot(S.gullDeck.x - g.x, S.gullDeck.z - g.z) : Math.hypot(s.x - g.x, s.z - g.z);
      if (d < 90) near.push({ s: s, d: d });
    }
    near.sort(function (a, b) { return a.d - b.d; });
    return near[k || 0] ? near[k || 0].s : null;
  }
  const _hp = { x: 0, y: 0, z: 0 };
  function herm(L, s, o) {
    const s2 = s * s, s3 = s2 * s;
    const a0 = 2 * s3 - 3 * s2 + 1, b0 = s3 - 2 * s2 + s, a1 = -2 * s3 + 3 * s2, b1 = s3 - s2;
    o.x = a0 * L.x0 + b0 * L.mx0 + a1 * L.x1 + b1 * L.mx1;
    o.y = a0 * L.y0 + b0 * L.my0 + a1 * L.y1 + b1 * L.my1;
    o.z = a0 * L.z0 + b0 * L.mz0 + a1 * L.z1 + b1 * L.mz1;
    return o;
  }
  // a Hermite curve from its velocity now onto the spot, arriving along the
  // run-in turned by `a` round the spot; steep: dropping onto it from above
  function landingCurve(g, x1, y1, z1, a, steep) {
    const dh = Math.hypot(x1 - g.x, z1 - g.z) || 1;
    const T = Math.max(2.5, Math.min(8, (dh + Math.abs(g.y - y1) * 0.5) / 6.5));
    let ux = (x1 - g.x) / dh, uz = (z1 - g.z) / dh;
    if (a) { const c = Math.cos(a), s = Math.sin(a), rx = ux * c - uz * s; uz = ux * s + uz * c; ux = rx; }
    const vin = steep ? 0.5 : 1.5;
    return { x0: g.x, y0: g.y, z0: g.z, mx0: g.vx * T, my0: g.vy * T, mz0: g.vz * T,
      x1: x1, y1: y1, z1: z1, mx1: ux * vin * T, my1: (steep ? -2.2 : -0.4) * T, mz1: uz * vin * T, t: 0, T: T };
  }
  // the curve flown by a gull: its body (0.15 m over its feet) kept a wing's
  // reach from everything; within 2 m of the spot only the body's own room,
  // and the surface it comes down on does not count
  function curveClear(L) {
    const n = Math.max(14, Math.ceil(Math.hypot(L.x1 - L.x0, L.y1 - L.y0, L.z1 - L.z0) * 1.4 / 0.3));
    let px = L.x0, py = L.y0 + 0.15, pz = L.z0;
    for (let i = 1; i <= n; i++) {
      herm(L, i / n, _hp);
      const dT = Math.hypot(_hp.x - L.x1, _hp.y - L.y1, _hp.z - L.z1);
      const c = dT > 2 ? 0.55 : 0.12 + 0.215 * dT;
      if (airHit(_hp.x, _hp.y + 0.15, _hp.z, c, dT < 1.5 ? L.y1 + 0.12 : -1e9)) return false;
      // and the body never crosses a drawn face, down to the touch
      if (triHit(px, py, pz, _hp.x, _hp.y + 0.15, _hp.z) >= 0) return false;
      px = _hp.x; py = _hp.y + 0.15; pz = _hp.z;
    }
    return true;
  }
  const SWING = [0, 0.6, -0.6, 1.2, -1.2, 2.0, -2.0, 3.14];
  function planLanding(g, sp) {
    for (let tries = 0; tries < (sp.kind === "walk" ? 4 : 1); tries++) {
      if (sp.kind === "walk") { const p = deckPoint(g.i * 31 + ((S.t * 7) | 0) + tries * 13); sp.x = p.x; sp.z = p.z; }
      const x1 = sp.x, z1 = sp.z, y1 = sp.kind === "float" ? seaY(x1, z1) - draft(g) : sp.y;
      for (let st = 0; st < 2; st++) {
        for (let k = 0; k < SWING.length; k++) {
          const L = landingCurve(g, x1, y1, z1, SWING[k], st === 1);
          if (curveClear(L)) return L;
        }
      }
    }
    return null;
  }
  function startLanding(g, sp) {
    const L = planLanding(g, sp);
    if (!L) return false;
    sp.by = g; g.spot = sp; g.mode = "land"; g.L = L;
    return true;
  }
  // the climb-out as stepGull flies it, clear of everything (the surface it
  // leaves aside); straight up first when nothing round it is
  // the climb-out's speeds at T s: hard beats away and up, or (up) a jump
  // straight up for 0.8 s first and then away
  const _cv = { sp: 0, vy: 0 };
  function climbV(up, T) {
    if (up && T < 0.8) { _cv.sp = 0.3; _cv.vy = 3.2; return _cv; }
    const t = up ? T - 0.8 : T;
    _cv.sp = Math.min(9, 1.2 + 5 * t); _cv.vy = Math.max(0.8, 2.6 - 0.6 * t);
    return _cv;
  }
  // the climb-out exactly as stepGull flies it (2.2 s), clear of everything;
  // within the first metre the surface it leaves is left out
  function climbClear(g, dx, dz, up) {
    let d = 0, h = 0, px = g.x, py = g.y + 0.15, pz = g.z;
    for (let i = 1; i <= 22; i++) {
      const v = climbV(up, (i - 0.5) * 0.1);
      d += v.sp * 0.1; h += v.vy * 0.1;
      const x = g.x + dx * d, y = g.y + 0.15 + h, z = g.z + dz * d;
      if (airHit(x, y, z, d < 0.8 ? 0.15 : 0.5, Math.hypot(d, h) < 1 ? g.y + 0.12 : -1e9) || triHit(px, py, pz, x, y, z) >= 0) return false;
      px = x; py = y; pz = z;
    }
    return true;
  }
  // a clear way up from where it stands: away from fx, fz if it can, else
  // round to one, else straight up first; false when it is boxed in
  function climbOut(g, fx, fz) {
    let dx = Math.cos(g.yaw), dz = -Math.sin(g.yaw);
    if (fx != null) { const ex = g.x - fx, ez = g.z - fz, el = Math.hypot(ex, ez); if (el > 0.1) { dx = ex / el; dz = ez / el; } }
    for (let up = 0; up < 2; up++) {
      for (let k = 0; k < SWING.length; k++) {
        const c = Math.cos(SWING[k]), s = Math.sin(SWING[k]), rx = dx * c - dz * s, rz = dx * s + dz * c;
        if (climbClear(g, rx, rz, up === 1)) { g.tdx = rx; g.tdz = rz; g.up = up === 1; return true; }
      }
    }
    return false;
  }
  function takeOff(g, fx, fz) {
    // boxed in (nothing clear round it): it stays put a while rather than fly through
    if ((g.boxT || 0) > S.t) return;
    if (!climbOut(g, fx, fz)) { g.boxT = S.t + 4; g.next = Math.max(g.next || 0, 4); return; }
    if (g.spot) { g.spot.by = null; g.spot = null; }
    g.mode = "takeoff"; g.T = 0;
    const dx = g.tdx, dz = g.tdz;
    g.vx = dx * 1.2; g.vz = dz * 1.2; g.vy = 2.0;
    g.clk.phase = 0; g.clk.flapping = true; g.clk.flap = 1; g.clk.boutT = 2;
  }
  function nearestFlock(g) {
    let best = S.gullFlocks[0], bd = 1e12;
    for (const F of S.gullFlocks) { const d = Math.hypot(F.x - g.x, F.z - g.z); if (d < bd) { bd = d; best = F; } }
    return best;
  }
  function turnTo(g, yaw, dt, rate) {
    let d = yaw - g.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    const m = rate * dt, k = d > m ? m : (d < -m ? -m : d);
    g.yaw += k; g.yawRate = dt > 1e-4 ? k / dt : 0;
  }
  // a flying move: velocity from the step, the nose turned along it
  function move(g, x, y, z, dt) {
    if (g.has && dt > 1e-4) { g.vx = (x - g.x) / dt; g.vy = (y - g.y) / dt; g.vz = (z - g.z) / dt; }
    g.x = x; g.y = y; g.z = z; g.has = true;
    if (Math.hypot(g.vx, g.vz) > 0.3) turnTo(g, Math.atan2(-g.vz, g.vx), dt, 4);
  }
  function look(g, dt, P) {
    g.lookT -= dt;
    if (g.lookT <= 0) { const r = rndOf(g); g.look = (r() - 0.5) * 1.6; g.tilt = (r() - 0.5) * 0.5; g.lookT = 0.8 + r() * 2.5; }
    // a bird's head moves in quick turns, then holds
    g.lk += (g.look - g.lk) * Math.min(1, dt * 9); g.tl += (g.tilt - g.tl) * Math.min(1, dt * 7);
    P.yaw = g.lk; P.tilt = g.tl;
  }
  function stepGull(g, dt, t) {
    const BK = CBZ.birdKit, P = g.P;
    if (g.mode === "fly") {
      const F = g.F;
      g.rr += (g.rr0 - g.rr) * Math.min(1, dt * 0.15); g.hh += (g.hh0 - g.hh) * Math.min(1, dt * (g.hh < g.hh0 ? 0.5 : 0.15));
      const rr = Math.max(10, g.rr * (1 + Math.sin(t * 0.23 + g.ph * 2) * 0.1));
      g.ang += g.dir * g.v / rr * dt;
      const x = F.x + Math.cos(g.ang) * rr, z = F.z + Math.sin(g.ang) * rr;
      let y = seaY(x, z) + g.hh + Math.sin(t * 0.31 + g.ph) * 2.0;
      // the tops of things under its circle, now and a second on, lift it
      // early (6 m/s at most); under it now, it is never below them
      g.flT = (g.flT || 0) - dt;
      if (g.flT <= 0) {
        g.flT = 0.2;
        g.topNow = airTop(x, z, 1.6);
        g.topAhead = g.topNow;
        for (let j = 1; j <= 5; j++) {
          const a1 = g.ang + g.dir * g.v / rr * j * 0.2;
          g.topAhead = Math.max(g.topAhead, airTop(F.x + Math.cos(a1) * rr, F.z + Math.sin(a1) * rr, 1.6));
        }
      }
      const want = Math.max(0, (g.topAhead == null ? -1e9 : g.topAhead) + 1.6 - y);
      g.lift = Math.max(Math.max(0, (g.topNow == null ? -1e9 : g.topNow) + 1.2 - y), Math.min(want, (g.lift || 0) + 6 * dt), (g.lift || 0) - 1.5 * dt);
      if (!(g.lift > 0)) g.lift = 0;
      move(g, x, y + g.lift, z, dt);
      // a coordinated turn banks into the centre: tan(bank) = v^2 / (g r)
      const hs = Math.hypot(g.vx, g.vz) || 1;
      const side = ((F.x - g.x) * -g.vz + (F.z - g.z) * g.vx) >= 0 ? 1 : -1;
      g.roll += (side * Math.atan(hs * hs / (GRAV * rr)) - g.roll) * Math.min(1, dt * 3);
      g.pitch += (Math.atan2(g.vy, hs) * 0.8 + 0.04 - g.pitch) * Math.min(1, dt * 3);
      BK.clock("gull", g.clk, dt, { climb: g.vy / hs, slow: hs < 7, rnd: rndOf(g) });
      BK.params("gull", "flap", g.clk.phase, P); P.flap = g.clk.flap;
      g.next -= dt;
      if (g.next <= 0) {
        // the nearest free spot it can reach on a clear line, else try again later
        let ok = false;
        for (let k = 0; k < 3 && !ok; k++) { const sp = freeSpot(g, k); if (!sp) break; ok = startLanding(g, sp); }
        if (!ok) g.next = 4 + rndOf(g)() * 8;
      }
      return;
    }
    if (g.mode === "land") {
      const L = g.L; L.t += dt;
      const s = Math.min(1, L.t / L.T), s2 = s * s, s3 = s2 * s;
      const a0 = 2 * s3 - 3 * s2 + 1, b0 = s3 - 2 * s2 + s, a1 = -2 * s3 + 3 * s2, b1 = s3 - s2;
      if (g.spot.kind === "float") L.y1 = seaY(L.x1, L.z1) - draft(g);
      move(g, a0 * L.x0 + b0 * L.mx0 + a1 * L.x1 + b1 * L.mx1, a0 * L.y0 + b0 * L.my0 + a1 * L.y1 + b1 * L.my1, a0 * L.z0 + b0 * L.mz0 + a1 * L.z1 + b1 * L.mz1, dt);
      const hs = Math.hypot(g.vx, g.vz), left = L.T - L.t;
      g.roll += (Math.max(-0.8, Math.min(0.8, -Math.atan(hs * g.yawRate / GRAV))) - g.roll) * Math.min(1, dt * 3);
      if (left < 0.9) {
        // the flare: wings up and forward, tail fanned and down, legs out, nose up, braking beats
        g.clk.phase += dt * 3.6;
        BK.params("gull", "land", g.clk.phase, P);
        g.pitch += (0.5 - g.pitch) * Math.min(1, dt * 5);
      } else {
        BK.clock("gull", g.clk, dt, { climb: g.vy / Math.max(1, hs), rnd: rndOf(g) });
        BK.params("gull", "flap", g.clk.phase, P); P.flap = g.clk.flap;
        g.pitch += (Math.atan2(g.vy, Math.max(1, hs)) * 0.6 + 0.08 - g.pitch) * Math.min(1, dt * 3);
      }
      if (s >= 1) settle(g, g.spot);
      return;
    }
    if (g.mode === "takeoff") {
      g.T += dt;
      const cv = climbV(g.up, g.T), sp = cv.sp, vy = cv.vy;
      move(g, g.x + g.tdx * sp * dt, g.y + vy * dt, g.z + g.tdz * sp * dt, dt);
      g.clk.phase += dt * 3.6;
      BK.params("gull", "flap", g.clk.phase, P); P.flap = 1;
      P.legs = Math.max(0, 1 - g.T / 0.6);                 // the legs trail, then tuck
      g.pitch += (0.3 - g.pitch) * Math.min(1, dt * 4); g.roll *= Math.max(0, 1 - dt * 3);
      if (g.T > 2.2) { joinFlock(g, nearestFlock(g)); g.next = 25 + rndOf(g)() * 60; }
      return;
    }
    // on a spot: perch, float, walk
    g.vx = g.vy = g.vz = 0;
    if (g.mode === "float") {
      // paddling slowly about its spot, riding the swell
      turnTo(g, g.yaw + Math.sin(t * 0.13 + g.ph) * 0.3, dt, 0.25);
      let x = g.x + Math.cos(g.yaw) * 0.08 * dt, z = g.z - Math.sin(g.yaw) * 0.08 * dt;
      const ex = x - g.spot.x, ez = z - g.spot.z, ed = Math.hypot(ex, ez);
      if (ed > 4) { x = g.spot.x + ex / ed * 4; z = g.spot.z + ez / ed * 4; g.yaw += dt * 0.5; }
      const e = 0.35, sx = (seaY(x + e, z) - seaY(x - e, z)) / (2 * e), sz = (seaY(x, z + e) - seaY(x, z - e)) / (2 * e);
      const fx = Math.cos(g.yaw), fz = -Math.sin(g.yaw);
      g.pitch = Math.atan(sx * fx + sz * fz); g.roll = -Math.atan(sx * -fz + sz * fx);
      g.x = x; g.z = z; g.y = seaY(x, z) - draft(g);
      g.step = (g.step + dt * 1.1) % 1;
      BK.params("gull", "float", g.step, P);
      look(g, dt, P);
    } else if (g.mode === "walk") {
      g.pitch = 0; g.roll = 0; g.y = S.gullDeck.y;
      const dx = g.wx - g.x, dz = g.wz - g.z, dd = Math.hypot(dx, dz);
      if (g.wait > 0 || dd < 0.12) {
        // standing: a look round, a peck at the boards
        if (g.wait <= 0) g.wait = 1 + rndOf(g)() * 4;
        g.wait -= dt;
        if (g.peck <= 0 && rndOf(g)() < dt * 0.6) g.peck = 1;
        g.peck = Math.max(0, g.peck - dt * 2.5);
        BK.params("gull", "perch", 0, P);
        look(g, dt, P);
        if (g.peck > 0) {
          const k = Math.sin(Math.PI * (1 - g.peck)), pk = BK.prep("gull").peck;
          P.pitch = pk.neck * k; P.head = pk.head * k; P.body = pk.body * k; P.yaw *= 1 - k;
        }
        if (g.wait <= 0) { const p = deckPoint(g.i * 97 + ((t * 3) | 0)); g.wx = p.x; g.wz = p.z; }
      } else {
        turnTo(g, Math.atan2(-dz, dx), dt, 2.5);
        const fx = Math.cos(g.yaw), fz = -Math.sin(g.yaw);
        const v = 0.45 * Math.max(0, (fx * dx + fz * dz) / dd);
        g.x += fx * v * dt; g.z += fz * v * dt;
        const w = Math.min(1, v / 0.45);
        g.step = (g.step + v * dt / BK.stride("gull", Math.max(0.05, w))) % 1;
        BK.params("gull", "walk", g.step, P); P.walk = w;
      }
    } else {
      g.pitch = 0; g.roll = 0;
      g.x = g.spot.x; g.y = g.spot.y; g.z = g.spot.z;
      BK.params("gull", "perch", 0, P);
      look(g, dt, P);
    }
    g.next -= dt;
    if (g.next <= 0) takeOff(g, null, null);
  }
  // what flushes a gull on the ground or the water: the player, a boat under way
  function flushers() {
    const out = [];
    const p = CBZ.player, q = p && (p.pos || (p.group && p.group.position) || p.position);
    if (q && isFinite(q.x)) out.push(q.x, q.y || 0, q.z, 6);
    const list = CBZ.seaCraft && CBZ.seaCraft.list ? CBZ.seaCraft.list() : null;
    if (list) for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r && !r.dead && r.pos && Math.hypot(r.vx || 0, r.vz || 0) + Math.abs(r.v || 0) > 1.2) out.push(r.pos.x, r.pos.y || 0, r.pos.z, 9);
    }
    return out;
  }
  const _gq = new THREE.Quaternion(), _ge = new THREE.Euler(0, 0, 0, "YZX"), _gm = new THREE.Matrix4(), _gs = new THREE.Vector3(), _gp = new THREE.Vector3();
  function tickBirds(dt) {
    const fl = S.birds; if (!fl || !fl.begin) return;
    const t = S.t, st = S.birdSt;
    // the following flock eases its centre onto its boat
    for (let i = 0; i < S.gullFlocks.length; i++) {
      const F = S.gullFlocks[i];
      if (F.kind !== "follow") continue;
      const b = followTarget(F);
      if (b) {
        const k = Math.min(1, dt * 0.8);
        // trail a little astern of the boat, the way gulls work a wake
        const h = b.heading || 0;
        F.x += (b.pos.x - Math.sin(h) * 6 - F.x) * k;
        F.z += (b.pos.z - Math.cos(h) * 6 - F.z) * k;
      }
    }
    const fls = dt > 0 ? flushers() : [];
    const cam = CBZ.camera && CBZ.camera.position;
    fl.begin();
    for (let i = 0; i < st.length; i++) {
      const g = st[i];
      if (g.spot && g.mode !== "land") {
        for (let k = 0; k < fls.length; k += 4) {
          if (Math.abs(fls[k + 1] - g.y) < 4 && Math.hypot(fls[k] - g.x, fls[k + 2] - g.z) < fls[k + 3]) { takeOff(g, fls[k], fls[k + 2]); break; }
        }
      }
      stepGull(g, dt, t);
      _ge.set(g.roll, g.yaw, g.pitch, "YZX"); _gq.setFromEuler(_ge); _gs.setScalar(g.sc);
      _gm.compose(_gp.set(g.x, g.y, g.z), _gq, _gs);
      const far = !!cam && (cam.x - g.x) * (cam.x - g.x) + (cam.y - g.y) * (cam.y - g.y) + (cam.z - g.z) * (cam.z - g.z) > 40 * 40;
      fl.add(_gm, g.P, far);
    }
    fl.end();
  }

  // ============================================================
  //  COLLISION — wrap the water field once, sharksim only
  // ============================================================
  function installNav() {
    const wf = CBZ.waterField;
    if (!wf || wf._seaSceneWrapped) return;
    // wrap ON TOP of water_survival.js's island navigator, never under it
    if (!wf._survNavWrapped || typeof wf.moveInWater !== "function" || typeof wf.isNavigableWater !== "function") return;
    wf._seaSceneWrapped = true;
    const nav = wf.isNavigableWater;
    wf.isNavigableWater = function (x, z, clearance) {
      const ok = nav.call(this, x, z, clearance);
      if (!ok || !live()) return ok;
      return !blockedAt(x, z, Math.max(0, +clearance || 0) * 0.35);
    };
    const mv = wf.moveInWater;
    wf.moveInWater = function (x, z, heading, distance, clearance, t, out) {
      const r = mv.call(this, x, z, heading, distance, clearance, t, out);
      if (!live() || !r || r.blocked) return r;
      const pad = Math.max(0, +clearance || 0) * 0.35;
      if (!blockedAt(r.x, r.z, pad)) return r;
      // slide round it: the shallowest turn that is clear wins
      const h0 = r.heading, d = Math.max(0.01, Math.hypot(r.x - x, r.z - z));
      for (let i = 1; i <= 4; i++) {
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          const h = h0 + sgn * i * 0.4;
          const nx = x + Math.cos(h) * d, nz = z + Math.sin(h) * d;
          if (!blockedAt(nx, nz, pad) && nav.call(wf, nx, nz, clearance)) {
            r.x = nx; r.z = nz; r.heading = h;
            S.slides = (S.slides || 0) + 1;
            return r;
          }
        }
      }
      r.x = x; r.z = z; r.blocked = true;
      return r;
    };
  }
  // boats: pushed out of the same circles after they move, probed at bow/mid/stern
  function pushCraft() {
    const list = CBZ.marineAllBoats ? CBZ.marineAllBoats()
      : (CBZ.seaCraft && CBZ.seaCraft.list ? CBZ.seaCraft.list() : null);
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || r.dead || !r.pos) continue;
      const spec = r._hullSpec || {};
      const pad = Math.max(0.6, (spec.beam || 2) * 0.48);
      const half = Math.max(0, (spec.loa || 4) * 0.34);
      const h = r.heading || 0, fx = Math.sin(h), fz = Math.cos(h);
      let pushX = 0, pushZ = 0, hitAny = false;
      for (let k = -1; k <= 1; k++) {
        const px = r.pos.x + fx * half * k, pz = r.pos.z + fz * half * k;
        const o = blockedAt(px, pz, pad);
        if (!o || o.under) continue;
        const dx = px - o.x, dz = pz - o.z, dl = Math.hypot(dx, dz) || 1;
        const want = o.r + pad;
        if (dl < want) {
          const push = Math.min(1.2, want - dl);
          pushX += (dx / dl) * push; pushZ += (dz / dl) * push;
          hitAny = true;
        }
      }
      if (!hitAny) continue;
      const pm = Math.hypot(pushX, pushZ) || 1;
      const sc = Math.min(1, 1.2 / pm);
      const nx = pushX / pm, nz = pushZ / pm;
      r.pos.x += pushX * sc; r.pos.z += pushZ * sc;
      if (r.group) { r.group.position.x = r.pos.x; r.group.position.z = r.pos.z; }
      const into = -((r.vx || 0) * nx + (r.vz || 0) * nz);
      if (into > 0) {
        r.vx = (r.vx || 0) + nx * into; r.vz = (r.vz || 0) + nz * into;
        if (typeof r.v === "number") r.v *= 0.68;
      }
      S.pushes = (S.pushes || 0) + 1;
    }
  }

  // Order 93: before shark_sim.js's setup/step (94), so the moorings exist the
  // frame the fleet is spawned.
  CBZ.onAlways(93, function (dt) {
    if (!dt || dt > 0.5) dt = 0.05;
    // Only inside a live sharksim match: never at boot or on the title card
    // (a ?mode=sharksim page sits in mode "sharksim" behind the title, and a
    // launch frame must not show anything from this file).
    const st = CBZ.game && CBZ.game.state;
    const on = CBZ.game && CBZ.game.mode === "sharksim" && (st === "playing" || st === "won" || st === "lost");
    if (!on) { if (S.group && S.group.visible) S.group.visible = false; return; }
    if (!S.built) { if (st !== "playing" || !build()) return; }
    if (S.group.parent !== (arena() && arena().root) && arena() && arena().root) arena().root.add(S.group);
    if (!S.group.visible) S.group.visible = true;
    installNav();
    S.t += dt;
    tickFloats(dt, false);
    tickBirds(dt);
    if (st === "playing") pushCraft();
  });
  if (CBZ.always && CBZ.always.sort) CBZ.always.sort(function (a, b) { return a.order - b.order; });
})();
