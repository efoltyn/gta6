/* ============================================================
   systems/hail.js — ICE FALLING OUT OF A STORM. One pool for every storm
   that has a hail core (the thunderstorm's, systems/stormcell.js, and the
   tornado's forward flank, systems/tornado.js).

   CBZ.hail.fall({ k, r, wx, wz, zone, cause, ground })
     said once a frame by whoever has hail where the CAMERA is:
       k       0..1 how hard it comes down here
       r       radius of a common stone, m (0.008 pea .. 0.035 baseball)
       wx, wz  the wind carrying it, m/s
       zone    { x, z, r }: the core on the ground. Given, the ice is a hazard:
               it hits people with nothing over them, dents and glazes cars,
               takes the panes out of windward walls and strips the trees.
               Left out it is only seen and heard.
       cause   the kill feed's words
       ground  (x, z) => y, for a world that is not the island
   CBZ.hail.clear()

   A stone is aimed before it is dropped: the spot it will land on is chosen,
   what is over that spot (a roof, a car, the street, the sea) is looked up
   once, and it is let go up the wind so that it arrives there. So hail never
   falls through a roof into a room, it rings on a car, it is gone in the
   water, and on the street it kicks up and rolls to a stop. The ones that lie
   go into a second pool whose melting is the vertex shader's: a street white
   with ice costs nothing a frame.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.hail || !window.THREE) return;
  const THREE = window.THREE;
  const R = Math.random, PHONE = CBZ.deviceClass === "phone" || CBZ.deviceClass === "tablet";
  const AIR = PHONE ? 90 : 240, LIE = PHONE ? 260 : 900, REACH = 26, G = 9.8;
  const MELT = 20;                                      // s a lying stone lasts (a big one half as long again)
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  let F = null, L = null, req = null, acc = 0, sndT = 0, landed = 0, carHits = 0, hurtT = 0, carT = 0, paneT = 0, slot = 0;
  const uT = { value: 0 };
  const st = { stones: 0, lying: 0, knocks: 0, dents: 0, screens: 0, panes: 0, alarms: 0 };
  const dented = new Map();                             // car -> how often this storm has had it
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _yaw = new THREE.Quaternion();
  let lieOn = null;                                     // another world's ground (a tornado in the city)

  function iceMat(lying) {
    const m = new THREE.MeshLambertMaterial({ color: lying ? 0xdfe8ee : 0xe8eef2, emissive: 0x28323a });
    if (lying) {
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uHailT = uT;
        // every stone of the handful melts about its own middle, the last of them last
        sh.vertexShader = "attribute vec2 aIce;\nattribute vec4 aMid;\nuniform float uHailT;\n" + sh.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\n  transformed = aMid.xyz + ( transformed - aMid.xyz ) * clamp( ( aIce.x + aIce.y * aMid.w - uHailT ) / ( aIce.y * 0.6 ), 0.0, 1.0 );");
      };
      m.customProgramCacheKey = function () { return "hail-lying"; };
    }
    return m;
  }
  /* WHAT LIES is drawn a handful at a time: the stones you see come down are
     one in several of the ones that do, and a street that has been hailed on is
     white, not dotted. Nine stones round the one that landed, in units of its
     radius, flat to the ground. */
  function handful() {
    const one = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), P = one.attributes.position, K = 9, n = P.count;
    const pos = new Float32Array(n * K * 3), nor = new Float32Array(n * K * 3), mid = new Float32Array(n * K * 4);
    for (let k = 0, o = 0; k < K; k++) {
      const a = k * 2.4, d = k ? 7 + 24 * Math.sqrt(k / K) : 0, x = Math.cos(a) * d, z = Math.sin(a) * d, q = k ? 0.5 + 0.55 * ((k * 5) % 7) / 6 : 1, w = 0.62 + 0.38 * ((k * 4) % 9) / 8;
      for (let i = 0; i < n; i++, o++) {
        const px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
        pos[o * 3] = x + px * q; pos[o * 3 + 1] = (q - 1) + py * q; pos[o * 3 + 2] = z + pz * q;
        nor[o * 3] = px; nor[o * 3 + 1] = py; nor[o * 3 + 2] = pz;                  // round, not faceted: ice
        mid[o * 4] = x; mid[o * 4 + 1] = q - 1; mid[o * 4 + 2] = z; mid[o * 4 + 3] = w;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("aMid", new THREE.BufferAttribute(mid, 4));
    one.dispose(); return g;
  }
  function pools() {
    if (F) return;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mk = (n, mat, name) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.count = 0; im.frustumCulled = false; im.name = name; im.userData.dynamic = true;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); CBZ.scene.add(im); return im;
    };
    const lie = handful(); lie.setAttribute("aIce", new THREE.InstancedBufferAttribute(new Float32Array(LIE * 2), 2).setUsage(THREE.DynamicDrawUsage));
    F = { im: mk(AIR, iceMat(false), "hail-air"), x: new Float32Array(AIR), y: new Float32Array(AIR), z: new Float32Array(AIR), vx: new Float32Array(AIR), vy: new Float32Array(AIR), vz: new Float32Array(AIR),
      r: new Float32Array(AIR), top: new Float32Array(AIR), on: new Uint8Array(AIR), st: new Uint8Array(AIR), next: 0, live: 0 };
    L = { im: mk(LIE, iceMat(true), "hail-lying"), ice: lie.attributes.aIce, next: 0, lo: LIE, hi: -1, until: 0 };
    L.im.geometry = lie; L.im.receiveShadow = true;
  }

  /* WHAT IS OVER THAT SPOT. on: 0 the street or the grass, 1 a roof, 2 a car,
     3 the water. The island's buildings and cars are asked straight; another
     world (a tornado in the city) answers with its ground. */
  let topOn = 0;
  function topAt(x, z, ground) {
    const A = CBZ.surv && CBZ.surv.arena, isle = !ground && A && A.fragile && CBZ.game && CBZ.game.mode === "survival";
    let y = ground ? ground(x, z) : isle && A.groundHeightAt ? A.groundHeightAt(x, z) : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
    topOn = 0;
    if (!isle) return y;
    const B = A.fragile;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (b.fallen || Math.abs(x - b.x) > b.w * 0.5 || Math.abs(z - b.z) > b.d * 0.5) continue;
      const ry = b.roofY != null ? b.roofY : (b.gy || 0) + b.h;
      if (ry > y) { y = ry; topOn = 1; }
    }
    if (!topOn) {
      const C = A.cars || [];
      for (let i = 0; i < C.length; i++) {
        const c = C[i]; if (!c || !c.group || c.flung) continue;
        const dx = x - c.group.position.x, dz = z - c.group.position.z; if (dx * dx + dz * dz > 7) continue;
        const h = c.group.rotation.y, a = Math.abs(dx * Math.sin(h) + dz * Math.cos(h)), s = Math.abs(dx * Math.cos(h) - dz * Math.sin(h));
        if (a > 2.1 || s > 0.85) continue;
        y = c.group.position.y + (a < 1.0 ? (c.roofH || 1.45) : 0.95); topOn = 2; break;
      }
    }
    if (!topOn) {
      const sea = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -1e9;
      if (y < sea) { y = sea; topOn = 3; }
    }
    return y;
  }

  function drop(c, o) {
    const i = F.next; F.next = (F.next + 1) % AIR;
    const r = o.r * (0.55 + R() * R() * 1.1), vt = 9 * Math.sqrt(r * 200);          // terminal speed goes with the root of the diameter
    // more of them near the eye, none on top of it
    const a = R() * 6.2832, d = 1.2 + REACH * Math.pow(R(), 0.62), lx = c.x + Math.cos(a) * d, lz = c.z + Math.sin(a) * d;
    const top = topAt(lx, lz, o.ground), h = Math.max(6, c.y - top + 5) + R() * 14, t = h / vt;
    F.r[i] = r; F.top[i] = top + r; F.on[i] = topOn; F.st[i] = 1;
    F.vx[i] = o.wx || 0; F.vy[i] = -vt; F.vz[i] = o.wz || 0;
    F.x[i] = lx - F.vx[i] * t; F.y[i] = top + h; F.z[i] = lz - F.vz[i] * t;
    st.stones++;
  }
  function lie(x, y, z, r) {
    const i = L.next; L.next = (L.next + 1) % LIE;
    // laid to the slope, and turned so no two handfuls match
    const A = CBZ.surv && CBZ.surv.arena, h = lieOn || (A && A.groundHeightAt);
    if (h) _d.set(h(x - 0.4, z) - h(x + 0.4, z), 0.8, h(x, z - 0.4) - h(x, z + 0.4)).normalize(); else _d.copy(_up);
    if (_d.y < 0.75) _d.copy(_up);                        // a kerb or a wall foot is not a slope
    _q.setFromUnitVectors(_up, _d).multiply(_yaw.setFromAxisAngle(_up, R() * 6.2832));
    _s.set(r, r * 0.85, r); _m.compose(_p.set(x, y - r * 0.25, z), _q, _s); L.im.setMatrixAt(i, _m);
    const life = MELT * (0.7 + 0.6 * R()) * (r > 0.018 ? 1.5 : 1);
    L.ice.setXY(i, uT.value, life);
    if (uT.value + life > L.until) L.until = uT.value + life;
    if (i < L.lo) L.lo = i; if (i > L.hi) L.hi = i;
    if (L.im.count < i + 1) L.im.count = i + 1;
    st.lying++;
  }

  function over(x, z, y) {                              // anything over his head: a floor, a roof, a car round him
    const P = CBZ.platforms, head = y + 1.9; if (!P) return false;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.top > head && x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ) return true; }
    return false;
  }
  function underTree(x, z) {
    const T = CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.flammable; if (!T) return false;
    for (let i = 0; i < T.length; i++) { const t = T[i]; if (!t.burnt && Math.abs(t.x - x) < 2 && Math.abs(t.z - z) < 2) return true; }
    return false;
  }
  /* A STONE ON THE HEAD. One knock at a time, each one felt: a big stone is a
     cut scalp and a stumble, a small one only stings. A tree takes most of
     them. Doors are never far: half a minute in the open is what kills. */
  function knock(dt, o) {
    hurtT -= dt; if (hurtT > 0) return;
    hurtT = 0.2; slot = (slot + 1) % 4;
    const S = CBZ.surv, Z = o.zone, big = o.r / 0.02; if (!S || !S.actors) return;
    const L0 = S.actors(), p0 = 0.24 * (o.kz != null ? o.kz : 1) * Math.min(1.4, big);
    for (let i = 0; i < L0.length; i++) {
      const a = L0[i];
      if (a.dead || (!a.isPlayer && i % 4 !== slot)) continue;
      const x = a.pos.x, z = a.pos.z, d = Math.hypot(x - Z.x, z - Z.z); if (d > Z.r) continue;
      if (R() > p0 * (a.isPlayer ? 1 : 2.4) * clamp01((Z.r - d) / (Z.r * 0.3))) continue;
      if (over(x, z, a.pos.y) || (a.isPlayer && CBZ.player && CBZ.player.driving) || (underTree(x, z) && R() < 0.75)) continue;
      const dmg = (2.5 + 4 * R()) * Math.pow(big, 1.5);
      if (dmg < 2) continue;
      st.knocks++;
      S.hurt(a, dmg, { cause: o.cause || "beaten down by the hail", fromX: x - (o.wx || 0), fromZ: z - (o.wz || 0) });
      if (!a.dead && dmg > 9 && CBZ.body && CBZ.body.hit) { try { CBZ.body.hit(a, { dir: { x: o.wx || 0.1, z: o.wz || 0 }, force: 2.2, knockdown: dmg > 15 ? 1.4 : 0 }); } catch (e) {} }
      if (a.isPlayer && CBZ.sfx) CBZ.sfx("thud", { volume: 0.35 + 0.3 * R() });
    }
  }
  /* CARS. The roof and the hood dimple (city/crashdeform.js folds the real
     metal, so it wakes the car's own body: a handful of cars a storm, the ones
     somebody can see), the screens star and then go, and the blows set the
     alarm off. */
  function cars(dt, o, c) {
    carT -= dt; if (carT > 0) return;
    carT = 0.28 + 0.3 * R();
    const A = CBZ.surv && CBZ.surv.arena, C = A && A.cars, Z = o.zone; if (!C || !C.length) return;
    let car = null, bd = 60 * 60;
    for (let n = 0; n < 6; n++) {
      const k = C[(R() * C.length) | 0]; if (!k || !k.group || k.dead || k.flung) continue;
      const g = k.group.position, d2 = (g.x - c.x) * (g.x - c.x) + (g.z - c.z) * (g.z - c.z);
      if (d2 > bd || Math.hypot(g.x - Z.x, g.z - Z.z) > Z.r || over(g.x, g.z, g.y)) continue;
      if (!dented.has(k) && dented.size >= (PHONE ? 3 : 7)) continue;
      bd = d2; car = k;
    }
    if (!car) return;
    const n = (dented.get(car) || 0) + 1; dented.set(car, n); if (n > 14) return;
    const g = car.group, h = g.rotation.y, hood = R() < 0.45, along = hood ? 1.35 + R() * 0.5 : -0.9 + R() * 1.1, side = (R() - 0.5) * 1.2;
    const x = g.position.x + Math.sin(h) * along + Math.cos(h) * side, z = g.position.z + Math.cos(h) * along - Math.sin(h) * side;
    const y = g.position.y + (hood ? 0.93 : (car.roofH || 1.45) - 0.03);
    if (n % 5 === 4 && CBZ.carGlass && o.r > 0.014) {
      const front = R() < 0.6, sx = g.position.x + Math.sin(h) * (front ? 0.95 : -1.35), sz = g.position.z + Math.cos(h) * (front ? 0.95 : -1.35);
      try { const q = CBZ.carGlass.hit(car, { point: { x: sx, y: g.position.y + 1.15, z: sz }, dir: { x: 0, y: -1, z: 0 }, normal: { x: Math.sin(h) * (front ? 0.6 : -0.6), y: 0.8, z: Math.cos(h) * (front ? 0.6 : -0.6) }, cal: o.r > 0.022 ? 1.5 : 0.8, dist: Math.sqrt(bd) }); if (q) st.screens++; } catch (e) {}
    } else if (CBZ.cityCarImpact) {
      try { CBZ.cityCarImpact(car, { x: x, y: y, z: z }, { x: 0, y: -1, z: 0 }, 1.3 + 40 * o.r, { r: 0.10 + o.r * 3, vel: { x: 0, z: 0 } }); st.dents++; } catch (e) {}
    }
    if (CBZ.sfxAt) CBZ.sfxAt(R() < 0.6 ? "metal_hit" : "car_metal", x, z, { volume: 0.25 + 9 * o.r });
    if (o.r > 0.012 && R() < 0.4 && CBZ.carAlarm && CBZ.carAlarm.trip(car)) st.alarms++;
  }
  // the windows of the wall the wind drives it at, and the leaves it strips
  function panes(dt, o, c) {
    paneT -= dt; if (paneT > 0) return;
    paneT = 0.5 + R() * 0.7;
    const A = CBZ.surv && CBZ.surv.arena; if (!A) return;
    const wm = Math.hypot(o.wx || 0, o.wz || 0) || 1, ux = (o.wx || 0) / wm, uz = (o.wz || 0) / wm;
    if (o.r > 0.02 && CBZ.shatterGlass && A.fragile && A.fragile.length) {
      const b = A.fragile[(R() * A.fragile.length) | 0];
      if (b && !b.fallen && Math.hypot(b.x - o.zone.x, b.z - o.zone.z) < o.zone.r && Math.hypot(b.x - c.x, b.z - c.z) < 70) {
        const alongX = Math.abs(ux) * b.d > Math.abs(uz) * b.w;          // the face with the most wind on it
        const x = alongX ? b.x - Math.sign(ux) * b.w * 0.5 : b.x + (R() - 0.5) * b.w * 0.8, z = alongX ? b.z + (R() - 0.5) * b.d * 0.8 : b.z - Math.sign(uz) * b.d * 0.5;
        try { if (CBZ.shatterGlass(x, z, 0.7) > 0) { st.panes++; if (CBZ.sfxAt) CBZ.sfxAt("glass", x, z, { volume: 0.6 }); } } catch (e) {}
      }
    }
    const T = A.flammable;
    if (T && T.length && CBZ.debris && CBZ.debris.bit) for (let n = 0; n < 5; n++) {
      const t = T[(R() * T.length) | 0]; if (t.burnt || Math.hypot(t.x - c.x, t.z - c.z) > 40) continue;
      const y = (A.groundHeightAt ? A.groundHeightAt(t.x, t.z) : 0) + 3.4;
      CBZ.debris.bit(t.x + (R() - 0.5) * 2.4, y, t.z + (R() - 0.5) * 2.4, { shape: "flake", kind: "wood", color: 0x4d7a30, count: PHONE ? 2 : 4, size: 0.09, exact: false, spread: 1.6, vel: { x: (o.wx || 0) * 0.4, y: -1, z: (o.wz || 0) * 0.4 }, owner: "fx" });
    }
  }

  function step(dt) {
    const o = req, c = CBZ.camera && CBZ.camera.position; req = null;
    if (!F && !o) return;
    pools();
    if (o) lieOn = o.ground || null;
    uT.value += dt;
    if (o && c && o.k > 0.01) {
      acc = Math.min(12, acc + dt * o.k * (PHONE ? 42 : 135));
      while (acc >= 1) { acc -= 1; drop(c, o); }
    } else acc = 0;
    let live = 0, hi = 0;
    for (let i = 0; i < AIR; i++) {
      if (!F.st[i]) { if (i < F.im.count) { _m.makeScale(0, 0, 0); F.im.setMatrixAt(i, _m); } continue; }
      live++; hi = i + 1;
      if (F.st[i] === 2) F.vy[i] -= G * dt;
      F.x[i] += F.vx[i] * dt; F.y[i] += F.vy[i] * dt; F.z[i] += F.vz[i] * dt;
      if (F.y[i] <= F.top[i]) {
        F.y[i] = F.top[i];
        if (F.on[i] === 3) { F.st[i] = 0; continue; }
        if (F.st[i] === 1) {                              // it kicks up off what it hit, and off a car or a roof it leaves sideways
          landed++; if (F.on[i] === 2) carHits++;
          F.st[i] = 2; F.vy[i] = -F.vy[i] * (0.14 + 0.16 * R()); F.vx[i] = F.vx[i] * 0.2 + (R() - 0.5) * 2.4; F.vz[i] = F.vz[i] * 0.2 + (R() - 0.5) * 2.4;
        } else { if (F.on[i] === 0) lie(F.x[i], F.top[i], F.z[i], F.r[i]); F.st[i] = 0; continue; }
      }
      // a falling stone is a streak as long as the eye holds it; a bounced one is a ball
      const v = F.st[i] === 1 ? Math.hypot(F.vx[i], F.vy[i], F.vz[i]) : 0, r = F.r[i];
      if (v > 0) { _d.set(F.vx[i] / v, F.vy[i] / v, F.vz[i] / v); _q.setFromUnitVectors(_up, _d); _s.set(r * 0.8, r + v * 0.007, r * 0.8); }
      else { _q.identity(); _s.set(r, r, r); }
      F.im.setMatrixAt(i, _m.compose(_p.set(F.x[i], F.y[i], F.z[i]), _q, _s));
    }
    if (live || F.im.count) F.im.instanceMatrix.needsUpdate = true;
    F.im.count = hi; F.im.visible = hi > 0; F.live = live;
    if (L.hi >= L.lo) {
      const M = L.im.instanceMatrix, n = L.hi - L.lo + 1;
      // three clears these once they are uploaded; several steps can pass between two drawn frames
      if (M.addUpdateRange) { if (M.updateRanges.length > 8) { M.clearUpdateRanges(); L.ice.clearUpdateRanges(); M.addUpdateRange(0, L.im.count * 16); L.ice.addUpdateRange(0, L.im.count * 2); } else { M.addUpdateRange(L.lo * 16, n * 16); L.ice.addUpdateRange(L.lo * 2, n * 2); } }
      M.needsUpdate = true; L.ice.needsUpdate = true; L.lo = LIE; L.hi = -1;
    }
    if (L.im.count && uT.value > L.until) { L.im.count = 0; L.next = 0; }
    L.im.visible = L.im.count > 0;
    // the rattle: on the street, and the tin drum of it on a car
    sndT += dt;
    if (sndT > 0.14) {
      if (landed && CBZ.sfx) CBZ.sfx("hail", { volume: Math.min(1, 0.16 + landed * 0.045 * (o ? 0.7 + o.r * 20 : 1)) });
      if (carHits && CBZ.sfx && R() < 0.5) CBZ.sfx("metal_hit", { volume: 0.12 + 0.05 * carHits });
      sndT = 0; landed = 0; carHits = 0;
    }
    if (o && o.zone && CBZ.game && CBZ.game.mode === "survival") {
      knock(dt, o); if (c) { cars(dt, o, c); panes(dt, o, c); }
    }
  }
  CBZ.onUpdate(28.3, step);

  function clear() {
    req = null; acc = 0; dented.clear();
    if (!F) return;
    F.st.fill(0); F.im.count = 0; F.im.visible = false; L.im.count = 0; L.im.visible = false; L.next = 0; L.lo = LIE; L.hi = -1; L.until = 0;
  }
  CBZ.hail = {
    /* kz: how hard it is in the core itself when that is not where the camera
       is (people out there are hit whether or not you are watching). */
    fall: function (o) { if (o && (o.k > 0.01 || o.kz > 0.01)) req = o; },
    // a new storm: the cars it may have are its own
    begin: function () { dented.clear(); st.knocks = st.dents = st.screens = st.panes = st.alarms = 0; },
    clear: clear,
    topAt: function (x, z) { const y = topAt(x, z, null); return { y: y, on: topOn }; },
    stats: function () { return Object.assign({ air: F ? F.live : 0, down: L ? L.im.count : 0, cars: dented.size }, st); },
  };
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "hail", order: 62, ready: function () { return !!CBZ.game && CBZ.game.mode === "survival"; }, make: function () { pools(); return [F.im, L.im]; } });
})();
