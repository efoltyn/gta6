/* ============================================================
   systems/rockfall.js — THE MOUNTAIN LETS GO.

   When the ground shakes, when the volcano stirs, when a hill has had more
   rain than it can hold, stone comes down off the steep ground. Not a scripted
   drop: a boulder is let go where the slope is steep enough, after a crack and
   a second of grit running out from under it, and from there it is a rolling
   body on the island's own ground. Gravity takes it down the fall line, it
   bounds off what it hits, throws up earth, takes the bark off a tree and
   turns, goes into a wall and costs the wall what its weight and speed are
   worth, caves in a parked car. It runs out on the flat and it STAYS: for the
   rest of the match it is a rock with sides you hide behind and a top you
   climb on.

   What sets it off is read here, off the thing itself: the quake's own ground
   motion (main shock and aftershocks), an eruption under way (the volcano
   only, and a trickle of stones while it is still warning), a flash flood's
   rain. The hills are the only places it happens, so the foot of a mountain is
   the wrong place to stand in an earthquake, and that can be seen in time: the
   crack, the dust high up, and a couple of seconds of it coming.

     CBZ.rockfall = { drop(hill?, r?), threat(x, z), dodge(x, z), moving(),
                      clear(), audit() }
   One instanced draw for all of it.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.rockfall || !window.THREE) return;
  const THREE = window.THREE, R = Math.random, G = 9.81;
  const PHONE = CBZ.deviceClass === "phone" || CBZ.deviceClass === "tablet";
  const BIG = PHONE ? 10 : 24, GRIT = PHONE ? 34 : 104, N = BIG + GRIT;      // the first BIG slots are boulders, the rest is the scree that runs with them
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  let mesh = null, S = null, arenaOf = null, sites = null, dirty = false, moving = 0;
  let rate = 0, only = -1, acc = 0, gritAt = 0, bigAt = 0, matchOf = null;
  const n = { released: 0, grit: 0, walls: 0, cars: 0, trees: 0, hurt: 0, atRest: 0, sunk: 0 };
  const loose = [];                                      // slabs working loose: { x, z, t, hill, r }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3();
  const A = () => CBZ.surv && CBZ.surv.arena;
  const gnd = (x, z) => { const a = arenaOf; return a.groundHeightAt(x, z); };
  const voice = (k, x, z, o) => (CBZ.hazardVoice ? CBZ.hazardVoice(k, x, z, o) : false);

  function pool() {
    if (mesh) return mesh;
    // one split block; every stone is it, squashed and turned its own way
    const geo = CBZ.makeRock ? CBZ.makeRock(1, 0x2F17, 1, { scrapes: 11, depthMin: 0.08, depthMax: 0.36 }) : new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: !!(geo.attributes && geo.attributes.color), flatShading: true });
    mesh = new THREE.InstancedMesh(geo, mat, N);
    const z = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
    for (let i = 0; i < N; i++) { mesh.setMatrixAt(i, z); const k = 0.40 + 0.24 * ((i * 37) % 11) / 11; mesh.setColorAt(i, c.setRGB(k, k * 0.95, k * 0.88)); }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.visible = false;
    mesh.name = "rockfall"; mesh.userData.dynamic = true; CBZ.scene.add(mesh);
    S = [];
    for (let i = 0; i < N; i++) S.push({ i: i, st: 0, r: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), sx: 1, sy: 1, sz: 1, nx: 0, ny: 1, nz: 0, nt: 0, t: 0, still: 0, air: false, dust: 0, col: null, plat: null, said: 0, hitB: null });
    return mesh;
  }
  /* WHERE IT CAN START: steep ground on every hill, found once an island. The
     upper third of a flank that runs down to somewhere, never the crater. */
  function findSites() {
    const a = arenaOf, H = a.hills || []; sites = [];
    for (let h = 0; h < H.length; h++) for (let i = 0; i < 40; i++) {
      const q = (i + 0.5) / 40 * Math.PI * 2, L = H[h];
      for (let f = 0.34; f < 0.86; f += 0.13) {
        const x = L.x + Math.cos(q) * L.r * f, z = L.z + Math.sin(q) * L.r * f, y = gnd(x, z), d = 3, low = gnd(x + Math.cos(q) * d, z + Math.sin(q) * d), s = (y - low) / d;
        if (s > 0.36 && y > 5) { sites.push({ x: x, z: z, h: h, s: s, ox: Math.cos(q), oz: Math.sin(q) }); }
      }
    }
  }

  function stone(big, x, y, z, r) {
    let b;
    if (big) { for (let k = 0; k < BIG; k++) { const c = S[(bigAt + k) % BIG]; if (c.st === 0) { b = c; bigAt = (c.i + 1) % BIG; break; } } if (!b) return null; }   // every boulder is lying somewhere: enough
    else { b = S[BIG + gritAt]; gritAt = (gritAt + 1) % GRIT; }
    b.st = 1; b.r = r; b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; b.t = 0; b.still = 0; b.nt = 0; b.air = false; b.dust = 0; b.said = 0; b.hitB = b.hitC = null;
    b.sx = 0.86 + R() * 0.3; b.sy = 0.78 + R() * 0.25; b.sz = 0.86 + R() * 0.3; b.q.setFromAxisAngle(_ax.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), R() * 6.28);
    return b;
  }
  // a slab works loose: the crack, the grit, and only then the stone
  function drop(hill, r) {
    if (!ready() || !sites.length || loose.length > 5) return false;
    const P = CBZ.player && CBZ.player.pos; let best = null, bs = -1e9;
    for (let k = 0; k < 9; k++) {
      const s = sites[(R() * sites.length) | 0]; if (hill != null && hill >= 0 && s.h !== hill) continue;
      // of a handful, the side of the mountain where somebody is (that it falls at all is the shaking's doing, not his)
      const d = P ? Math.hypot(s.x - P.x, s.z - P.z) : 100, q = s.s * 30 + R() * 40 - Math.min(140, d) * 0.35; if (q > bs) { bs = q; best = s; }
    }
    if (!best) return false;
    loose.push({ x: best.x + (R() - 0.5) * 3, z: best.z + (R() - 0.5) * 3, ox: best.ox, oz: best.oz, t: 1.1 + R() * 0.7, r: r || 0.45 + 1.15 * Math.pow(R(), 1.7), g: 0 });
    voice("icecrack", best.x, best.z, { gain: 1.1, y: gnd(best.x, best.z) });
    return true;
  }
  function working(dt) {
    for (let i = loose.length - 1; i >= 0; i--) {
      const L = loose[i]; L.t -= dt;
      const y = gnd(L.x, L.z);
      if ((L.g -= dt) <= 0) {
        L.g = 0.12;
        const s = stone(false, L.x + (R() - 0.5) * L.r * 3, y + 0.2, L.z + (R() - 0.5) * L.r * 3, 0.06 + R() * 0.16); if (s) { s.vx = L.ox * (1 + R() * 2); s.vz = L.oz * (1 + R() * 2); n.grit++; }
        if (CBZ.gpuParticles) CBZ.gpuParticles.emit("dust", { x: L.x, y: y + 0.4, z: L.z, n: 1, r: L.r, vx: L.ox * 2, vz: L.oz * 2, vy: 0.5, size: 0.9, grow: 3, life: 2.4, color: 0x7d7466, op: 0.35, ground: y });
      }
      if (L.t > 0) continue;
      loose.splice(i, 1);
      const b = stone(true, L.x, y + L.r * 0.8, L.z, L.r); if (!b) continue;
      b.vx = L.ox * 2.4; b.vz = L.oz * 2.4; b.vy = 0.8; n.released++;
      voice("rockslide", L.x, L.z, { dur: 2.6, y: y, gain: 0.7 + 0.4 * L.r });
      for (let k = 0; k < (PHONE ? 5 : 12); k++) { const s = stone(false, L.x + (R() - 0.5) * 2.4, y + 0.3 + R(), L.z + (R() - 0.5) * 2.4, 0.07 + R() * R() * 0.3); if (s) { s.vx = L.ox * (2 + R() * 4) + (R() - 0.5) * 2; s.vz = L.oz * (2 + R() * 4) + (R() - 0.5) * 2; s.vy = R() * 2.5; n.grit++; } }
      if (CBZ.gpuParticles) CBZ.gpuParticles.emit("dust", { x: L.x, y: y + 0.6, z: L.z, n: PHONE ? 4 : 9, r: L.r * 1.6, vx: L.ox * 4, vz: L.oz * 4, vy: 1, vr: 1.6, size: 1.6, grow: 5, life: 4, color: 0x7d7466, op: 0.5, ground: y });
    }
  }

  // ---- the roll ----------------------------------------------------------
  function thump(b, sp) {
    if (b.i >= BIG || sp < 2.4) return;
    if (CBZ.sfxAt && b.t - b.said > 0.22) { b.said = b.t; CBZ.sfxAt(sp > 6 ? "collapse" : "thud", b.x, b.z, { volume: clamp(0.12 + sp * 0.045 * b.r, 0.1, 0.9) }); }
    if (CBZ.gpuParticles) CBZ.gpuParticles.emit("dust", { x: b.x, y: b.y - b.r * 0.6, z: b.z, n: 2, r: b.r * 0.7, vx: b.vx * 0.3, vz: b.vz * 0.3, vy: 1.1, vr: 1.5, size: 0.7 * b.r + 0.3, grow: 2.6, life: 1.9, color: 0x7d7262, op: 0.45, ground: b.y - b.r });
    if (CBZ.debris && CBZ.debris.bit && sp > 5) CBZ.debris.bit(b.x, b.y - b.r * 0.7, b.z, { shape: "clod", kind: "earth", color: 0x54432d, count: PHONE ? 2 : 5, size: 0.12, exact: false, spread: 2.2, vel: { x: b.vx * 0.35, y: 2.6, z: b.vz * 0.35 }, owner: "fx" });
    if (CBZ.shake) { const c = CBZ.camera.position, d = Math.hypot(c.x - b.x, c.z - b.z); if (d < 26) CBZ.shake(0.02 * b.r * sp * 0.3 * (1 - d / 26)); }
  }
  function strikes(b, dt) {                             // what stands in its way
    const a = arenaOf, sp = Math.hypot(b.vx, b.vz), mass = 11000 * b.r * b.r * b.r;
    const B = a.fragile || [];
    for (let i = 0; i < B.length; i++) {
      const f = B[i]; if (f.fallen) continue;
      const hx = f.w * 0.5 + b.r * 0.8, hz = f.d * 0.5 + b.r * 0.8, dx = b.x - f.x, dz = b.z - f.z;
      if (Math.abs(dx) > hx || Math.abs(dz) > hz || b.y - b.r > (f.gy || 0) + f.h) continue;
      const px = hx - Math.abs(dx), pz = hz - Math.abs(dz), onX = px < pz;
      const into = onX ? -b.vx * Math.sign(dx) : -b.vz * Math.sign(dz);
      if (onX) { b.x = f.x + Math.sign(dx) * hx; if (into > 0) b.vx *= -0.18; b.vz *= 0.6; } else { b.z = f.z + Math.sign(dz) * hz; if (into > 0) b.vz *= -0.18; b.vx *= 0.6; }
      if (into > 2 && b.hitB !== f) {
        b.hitB = f; n.walls++;
        const e = 0.5 * mass * into * into, amt = clamp(e / 1.1e6, 0.06, 0.75);         // eleven tons at fourteen metres a second takes a wall of it down
        const D = CBZ.disasters; if (D && D.hit) { try { D.hit(f, amt, { kind: "rockfall", dirx: b.vx, dirz: b.vz }); } catch (er) {} }
        if (CBZ.shatterGlass) CBZ.shatterGlass(b.x, b.z, 1.6 + b.r);
        if (CBZ.quake && CBZ.quake.shed && amt > 0.2 && !f.fallen) CBZ.quake.shed(f, { count: 1, sev: amt });
        if (CBZ.sfxAt) CBZ.sfxAt("crash", b.x, b.z, { volume: clamp(0.4 + amt, 0, 1) });
        if (CBZ.carAlarm) CBZ.carAlarm.shake(b.x, b.z, 22, 0.6);
        thump(b, into * 2);
      }
      return;
    }
    const T = a.flammable || [];
    for (let i = 0; i < T.length; i++) {
      const t = T[i], dx = b.x - t.x, dz = b.z - t.z, m = b.r + 0.24, d2 = dx * dx + dz * dz; if (d2 > m * m || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, into = -(b.vx * nx + b.vz * nz); if (into <= 0) continue;
      const k = b.r > 1 ? 0.9 : 1.35; b.vx += nx * into * k; b.vz += nz * into * k; b.vx *= 0.72; b.vz *= 0.72;      // a big one brushes past, a small one is turned
      if (into > 3) { n.trees++; voice("snap", t.x, t.z, { gain: 0.6 }); if (CBZ.debris && CBZ.debris.bit) { CBZ.debris.bit(t.x, b.y + 0.4, t.z, { shape: "plank", kind: "wood", color: 0x6a4d31, count: 4, size: 0.16, exact: false, spread: 2, vel: { x: b.vx * 0.4, y: 2.4, z: b.vz * 0.4 }, owner: "fx" }); CBZ.debris.bit(t.x, gnd(t.x, t.z) + 3.4, t.z, { shape: "flake", kind: "wood", color: 0x4d7a30, count: 6, size: 0.1, exact: false, spread: 1.7, vel: { x: 0, y: -0.4, z: 0 }, owner: "fx" }); } }
      break;
    }
    const C = a.cars || [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (!c || !c.group || c.flung) continue;
      const p = c.group.position, h = c.group.rotation.y, dx = b.x - p.x, dz = b.z - p.z; if (dx * dx + dz * dz > 14) continue;
      const al = dx * Math.sin(h) + dz * Math.cos(h), sd = dx * Math.cos(h) - dz * Math.sin(h); if (Math.abs(al) > 2.2 + b.r * 0.8 || Math.abs(sd) > 0.9 + b.r * 0.8 || b.y - b.r > p.y + 1.6) continue;
      if (b.hitC === c) { b.vx *= 0.9; b.vz *= 0.9; break; }
      b.hitC = c; n.cars++;
      const l = Math.max(0.1, sp), dir = { x: b.vx / l, y: -0.15, z: b.vz / l };
      if (CBZ.cityCarImpact) { try { CBZ.cityCarImpact(c, { x: b.x - dir.x * b.r * 0.4 + dir.x * b.r, y: p.y + 0.7, z: b.z - dir.z * b.r * 0.4 + dir.z * b.r }, dir, clamp(sp * b.r * 3.2, 4, 38), { vel: { x: b.vx, z: b.vz } }); } catch (er) {} }
      if (CBZ.cityDamageCar) { try { CBZ.cityDamageCar(c, clamp(sp * b.r * 9, 10, 90), { crash: true, cause: "rockfall" }); } catch (er) {} }
      if (CBZ.carGlass && sp * b.r > 4) { try { CBZ.carGlass.blast(c, {}); } catch (er) {} }
      if (CBZ.carAlarm) CBZ.carAlarm.trip(c);
      if (CBZ.sfxAt) CBZ.sfxAt("crash", b.x, b.z, { volume: 0.9 });
      b.vx *= 0.42; b.vz *= 0.42; b.vy += 1.6;
      break;
    }
    if (sp > 1.8) {
      const U = CBZ.surv, L = U && U.actors ? U.actors() : [];
      for (let i = 0; i < L.length; i++) {
        const p = L[i]; if (p.dead || p._rockT > b.t && p._rockB === b) continue;
        const dx = p.pos.x - b.x, dz = p.pos.z - b.z, m = b.r * 0.9 + 0.34; if (dx * dx + dz * dz > m * m || p.pos.y > b.y + b.r * 0.9 || p.pos.y + 1.7 < b.y - b.r) continue;
        p._rockB = b; p._rockT = b.t + 0.8;
        const dmg = clamp(6 * sp * b.r * b.r, 6, 400); n.hurt++;
        U.hurt(p, dmg, { cause: "run down by a boulder off the mountain", fromX: b.x, fromZ: b.z, dir: { x: b.vx / sp, z: b.vz / sp }, fling: dmg > 70 ? 0.9 : 0 });
        if (!p.dead && CBZ.body && CBZ.body.hit) { try { CBZ.body.hit(p, { dir: { x: b.vx / sp, z: b.vz / sp }, force: clamp(sp * b.r, 2, 9), knockdown: clamp(sp * b.r * 0.35, 0.9, 2.4) }); } catch (er) {} }
        if (CBZ.sfxAt) CBZ.sfxAt("thud", b.x, b.z, { volume: 0.8 });
      }
    }
  }
  function rest(b) {
    b.st = 2; b.vx = b.vy = b.vz = 0; n.atRest++;
    if (b.i >= BIG || b.r < 0.5) return;
    // from here on it is a rock: sides, and a top to stand on
    const k = b.r * 0.78, top = b.y + b.r * 0.72;
    b.col = { minX: b.x - k, maxX: b.x + k, minZ: b.z - k, maxZ: b.z + k, y0: b.y - b.r, y1: top - 0.06 };
    if (CBZ.colliderAdd) CBZ.colliderAdd(b.col); else if (CBZ.colliders) { CBZ.colliders.push(b.col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    if (CBZ.platforms) { b.plat = { minX: b.x - k, maxX: b.x + k, minZ: b.z - k, maxZ: b.z + k, top: top }; CBZ.platforms.push(b.plat); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); }
  }
  function unseat(b) {
    if (b.col) { if (CBZ.colliderRemove) CBZ.colliderRemove(b.col); else { const i = CBZ.colliders.indexOf(b.col); if (i >= 0) CBZ.colliders.splice(i, 1); } b.col = null; }
    if (b.plat) { const i = CBZ.platforms.indexOf(b.plat); if (i >= 0) CBZ.platforms.splice(i, 1); b.plat = null; if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); }
  }
  function roll(b, dt, sea) {
    const big = b.i < BIG;
    b.t += dt; b.vy -= G * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const y = gnd(b.x, b.z), feet = b.y - b.r * 0.86;
    if (feet <= y + 0.02) {
      // the lie of the ground under it; the scree looks less often
      if (--b.nt <= 0) { b.nt = big ? 1 : 4; const e = Math.max(0.5, b.r * 0.8), gx = (gnd(b.x + e, b.z) - gnd(b.x - e, b.z)) / (2 * e), gz = (gnd(b.x, b.z + e) - gnd(b.x, b.z - e)) / (2 * e), m = 1 / Math.hypot(gx, 1, gz); b.nx = -gx * m; b.ny = m; b.nz = -gz * m; }
      const vn = b.vx * b.nx + b.vy * b.ny + b.vz * b.nz, was = b.air; b.air = false;
      b.y = y + b.r * 0.86;
      if (vn < 0) {
        const e = vn < -2 ? 0.26 + 0.12 * R() : 0; b.vx -= (1 + e) * vn * b.nx; b.vy -= (1 + e) * vn * b.ny; b.vz -= (1 + e) * vn * b.nz;
        if (was && vn < -1.6) thump(b, -vn * 1.4);
      }
      const sp = Math.hypot(b.vx, b.vy, b.vz);
      // rolling: it gives two sevenths of the slope to its spin, soft ground holds it back, and at speed the bumps throw it
      const hold = (big ? 1.25 : 2.6) + (b.ny > 0.985 ? 4.4 : b.ny > 0.96 ? 1.8 : 0) + sp * 0.05; if (sp > 0) { const k = Math.max(0, 1 - hold * dt / Math.max(0.35, sp)); b.vx *= k; b.vy *= k; b.vz *= k; }
      if (sp > 5.5 && R() < dt * 3.4) { const k = 0.7 + R() * sp * 0.17; b.vx += b.nx * k + (R() - 0.5) * 1.2; b.vy += b.ny * k; b.vz += b.nz * k + (R() - 0.5) * 1.2; }
      if (big && sp > 3 && (b.dust -= dt) <= 0 && CBZ.gpuParticles) { b.dust = PHONE ? 0.22 : 0.09; CBZ.gpuParticles.emit("dust", { x: b.x, y: y + 0.3, z: b.z, n: 1, r: b.r * 0.8, vx: b.vx * 0.2, vz: b.vz * 0.2, vy: 0.7, size: 0.8 * b.r, grow: 2.6, life: 2.3, color: 0x82786a, op: 0.35, ground: y }); }
      if (sp < 0.45 && b.ny > 0.9) { b.still += dt; if (b.still > 0.5) { rest(b); } } else b.still = 0;
    } else if (feet > y + 0.12) b.air = true;
    const hs = Math.hypot(b.vx, b.vz);
    if (hs > 24) { b.vx *= 24 / hs; b.vz *= 24 / hs; }
    if (hs > 0.05) { _ax.set(b.vz / hs, 0, -b.vx / hs); _q.setFromAxisAngle(_ax, hs / b.r * dt * (b.air ? 0.7 : 1)); b.q.premultiply(_q); }
    if (big) strikes(b, dt);
    if (b.y < sea - 0.6 && y < sea - 0.8) {               // into the sea: a column of water, and gone
      n.sunk++; b.st = 0;
      if (big) { if (CBZ.sfxAt) CBZ.sfxAt("water", b.x, b.z, { volume: 0.7 }); if (CBZ.gpuParticles) CBZ.gpuParticles.emit("dust", { x: b.x, y: sea + 0.3, z: b.z, n: 9, r: b.r, vy: 5 + b.r * 2, vr: 2.4, size: 0.7, grow: 2, life: 1.3, buoy: -7, color: 0xe4eef2, wet: true, op: 0.6 }); }
      return;
    }
    if (b.t > 40) rest(b);                               // wedged somewhere it cannot settle
  }

  function ready() {
    const a = A(); if (!a || !a.groundHeightAt || !CBZ.game || CBZ.game.mode !== "survival") return false;
    if (arenaOf !== a) { arenaOf = a; clear(); findSites(); }
    pool(); return true;
  }
  /* how hard the island is letting go right now: boulders a second */
  function cause() {
    rate = 0; only = -1;
    const Q = CBZ.quake, D = CBZ.disasters;
    if (Q && Q.eventActive && Q.eventActive()) { const m = Q.eventSample(), g = m ? m.pga01 || 0 : 0; if (g > 0.1) rate = 0.15 + g * 1.7; return; }
    const id = D && D.currentId ? D.currentId() : null, st = D && D.state ? D.state() : null;
    if (id === "volcano") { rate = st === "active" ? 0.16 : 0.24; only = 0; }          // (unrest shakes more loose than the eruption itself)
    else if (id === "flashflood" && st === "active") rate = 0.10;
  }
  let look = 0;
  CBZ.onUpdate(28.36, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "survival") { if (S && (moving || loose.length || n.atRest)) clear(); return; }
    if (matchOf !== (CBZ.surv && CBZ.surv.stats)) { matchOf = CBZ.surv && CBZ.surv.stats; if (S) clear(); }
    if ((look -= dt) <= 0) { look = 0.2; cause(); }
    if (rate > 0) { acc += dt * rate; if (acc >= 1) { acc = R() * 0.5; drop(only); } } else acc = 0;
    if (!S || (!moving && !loose.length)) return;
    if (!ready()) return;
    dt = Math.min(dt, 0.1);
    working(dt);
    const sea = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -1.35, k = dt > 0.034 ? 2 : 1;
    moving = 0;
    for (let i = 0; i < N; i++) {
      const b = S[i]; if (b.st !== 1) continue;
      for (let j = 0; j < k && b.st === 1; j++) roll(b, dt / k, sea);
      if (b.st === 1) moving++;
      if (b.st === 0) _m.makeScale(0, 0, 0); else _m.compose(_p.set(b.x, b.y, b.z), b.q, _s.set(b.r * b.sx, b.r * b.sy, b.r * b.sz));
      mesh.setMatrixAt(i, _m); dirty = true;
    }
    if (dirty) { mesh.visible = true; mesh.instanceMatrix.needsUpdate = true; dirty = false; }
    if (loose.length) moving = Math.max(moving, 1);
  });

  // one coming at (x, z): how near, 0..1
  function threat(x, z) {
    if (!S || !moving) return 0; let t = 0;
    for (let i = 0; i < BIG; i++) { const b = S[i]; if (b.st !== 1) continue; const sp = Math.hypot(b.vx, b.vz); if (sp < 1.5) continue; const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), ahead = (dx * b.vx + dz * b.vz) / Math.max(0.5, d) / sp; if (d < 8 + sp * 1.6 && ahead > 0.6) t = Math.max(t, 1 - d / (8 + sp * 1.6)); }
    return t;
  }
  // and which way out of its line
  function dodge(x, z) {
    let best = null, bd = 1e9; if (!S || !moving) return null;
    for (let i = 0; i < BIG; i++) { const b = S[i]; if (b.st !== 1) continue; const d = Math.hypot(x - b.x, z - b.z); if (d < bd) { bd = d; best = b; } }
    if (!best || bd > 40) return null;
    const side = (x - best.x) * -best.vz + (z - best.z) * best.vx >= 0 ? 1 : -1, sp = Math.hypot(best.vx, best.vz) || 1;
    return { x: -best.vz / sp * side, z: best.vx / sp * side };
  }
  function clear() {
    loose.length = 0; acc = 0; rate = 0; moving = 0; n.atRest = 0;
    if (!S) return;
    _m.makeScale(0, 0, 0);
    for (const b of S) { unseat(b); b.st = 0; b.hitB = b.hitC = null; mesh.setMatrixAt(b.i, _m); }
    mesh.visible = false; mesh.instanceMatrix.needsUpdate = true;
  }
  CBZ.rockfall = {
    drop: function (h, r) { const ok = drop(h, r); if (ok && !moving) moving = 1; return ok; },
    threat: threat, dodge: dodge, clear: clear,
    moving: function () { const o = []; if (S && moving) for (let i = 0; i < BIG; i++) { const b = S[i]; if (b.st === 1 && b.vx * b.vx + b.vz * b.vz > 4) o.push({ x: b.x, z: b.z, r: b.r + 2 }); } return o; },
    audit: function () { return Object.assign({ sites: sites ? sites.length : 0, moving: moving, loose: loose.length, rate: rate, lying: S ? S.filter((b) => b.st === 2 && b.i < BIG).length : 0 }, n); },
  };
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "rockfall", order: 64, ready: function () { return !!CBZ.game && CBZ.game.mode === "survival"; }, make: function () { return [pool()]; } });
})();
