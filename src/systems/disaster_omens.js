/* ============================================================
   systems/disaster_omens.js — THE ISLAND KNOWS BEFORE YOU DO.

   Birds live here: crows working the grass and lining the crossarms of the
   power poles, gulls down on the beach. Most of a match they do nothing but
   that, get up when somebody walks into them, and settle somewhere else. And
   they hear what people do not, so what they do IS the warning, long before
   there is anything to see:

     earthquake       they go up all at once a few seconds ahead of the shaking,
                      stay on the wing while the ground moves, and come down
                      after it
     tsunami, flood   as the sea draws off they leave the beach and wheel over
                      the high ground until the water is gone
     eruption,        gone. They stream away from it, out over the sea, and
     hurricane,       there is not a bird on the island until it is over
     tornado
     thunderstorm,    into the trees, out of the wind, and quiet
     blizzard
     wildfire         they leave the smoke's side as it comes
     sinkhole         whoever stands on that piece of ground gets off it first:
                      it is already moving under their feet
     bolt, meteor,    everything within earshot goes up
     anything loud

   The dogs in the houses say the same thing their own way. Before a quake, an
   eruption or the sea they howl to each other across the town, and a house
   that has come down is silent. And when the birds have gone there is no bird
   sound: the quiet is part of it.

   Nothing is told to the player. The director publishes what is coming
   (CBZ.disasters.advice), this file only decides what an animal would do.

   One flock of crows and one of gulls from the bird kit (world/birdkit.js),
   four draws at most; a group decides, its birds fly themselves.
     CBZ.omens = { scare(x, z, r), groups(), reset(), audit() }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.omens || !window.THREE) return;
  const THREE = window.THREE, R = Math.random, TAU = Math.PI * 2;
  const PHONE = CBZ.deviceClass === "phone" || CBZ.deviceClass === "tablet";
  const DRAW = PHONE ? 130 : 260, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  let W = null, arenaOf = null, matchOf = null;         // the birds of this island, this match
  let clock = 0, headT = 0, callT = 6, dogT = 3, scan = 0;
  const A = () => CBZ.surv && CBZ.surv.arena;
  const n = { flushed: 0, wheels: 0, left: 0, roosts: 0, back: 0, howls: 0 };
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YZX"), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  function voice(k, x, z, o) { return CBZ.hazardVoice ? CBZ.hazardVoice(k, x, z, o) : false; }
  function sea() { return CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -1.35; }
  function gnd(x, z) { const a = A(); return a && a.groundHeightAt ? a.groundHeightAt(x, z) : 0; }

  // ---- where they live ---------------------------------------------------
  // clear, dry, open and level: a place a flock comes down on
  function openAt(x, z, r) {
    const a = A(), y = gnd(x, z); if (y < sea() + 0.4) return false;
    if (Math.abs(gnd(x + r, z) - y) + Math.abs(gnd(x, z + r) - y) + Math.abs(gnd(x - r, z) - y) > r * 0.8) return false;
    if (a.onRoad && a.onRoad(x, z)) return false;
    const B = a.fragile || [];
    for (let i = 0; i < B.length; i++) { const b = B[i]; if (!b.fallen && Math.abs(x - b.x) < b.w * 0.5 + r && Math.abs(z - b.z) < b.d * 0.5 + r) return false; }
    const T = a.flammable || [];
    for (let i = 0; i < T.length; i++) if (Math.abs(T[i].x - x) < 1.2 && Math.abs(T[i].z - z) < 1.2) return false;
    return true;
  }
  /* The places, once an island: a dozen patches of grass near the town, every
     second pole, the beach at sixteen bearings, and the crowns to hide in. */
  function places() {
    const a = A(), cx = a.center.x, cz = a.center.z, Rr = a.radius, out = { grass: [], pole: [], beach: [], crown: [] };
    const h = (i, s) => (CBZ.hash01 ? CBZ.hash01(cx + i * 7.13, cz - i * 3.7, s) : R());
    const B = a.fragile || [];
    for (let i = 0; i < 160 && out.grass.length < 14; i++) {
      const b = B.length ? B[(h(i, 601) * B.length) | 0] : { x: cx, z: cz }, q = h(i, 602) * TAU, d = 9 + 22 * h(i, 603), x = b.x + Math.cos(q) * d, z = b.z + Math.sin(q) * d;
      if (openAt(x, z, 2.4) && out.grass.every((g) => Math.hypot(g.x - x, g.z - z) > 20)) out.grass.push({ kind: "grass", x: x, z: z });
    }
    for (let i = 0; i < 16; i++) {
      const q = (i + h(i, 604) * 0.7) / 16 * TAU, ux = Math.cos(q), uz = Math.sin(q);
      let hit = null;
      for (let r = Rr * 1.12; r > Rr * 0.55; r -= 1.5) { const x = cx + ux * r, z = cz + uz * r, y = gnd(x, z); if (y > sea() + 0.35) { if (y < sea() + 1.6 && openAt(x, z, 1.6)) hit = { kind: "beach", x: x, z: z, ux: -uz, uz: ux }; break; } }
      if (hit) out.beach.push(hit);
    }
    const T = a.flammable || [];
    for (let i = 0; i < T.length; i += 5) if (Math.hypot(T[i].x - cx, T[i].z - cz) < Rr) out.crown.push({ kind: "crown", x: T[i].x, z: T[i].z, t: T[i] });
    return out;
  }
  function polePlaces() {                               // (they are stood up after the island: read when asked)
    const Q = CBZ.quake, L = Q && Q.poles ? Q.poles() : [], out = [];
    for (let i = 0; i < L.length; i++) if (!L[i].down && i % 2 === 0) out.push(L[i]._perch || (L[i]._perch = { kind: "pole", x: L[i].x, z: L[i].z, pole: L[i] }));
    return out;
  }
  // bird k of a group at its place: where its feet go
  const _f = { x: 0, y: 0, z: 0 };
  function footing(pl, k, seed) {
    const h = (s) => (CBZ.hash01 ? CBZ.hash01(pl.x + k * 3.1, pl.z - k * 5.7 + seed, s) : R());
    if (pl.kind === "pole") {
      const Q = CBZ.quake.ARM, yaw = pl.pole.g.rotation.y, o = [-0.78, 0.55, -0.42, 0.82, 0.2][k % 5] * Q.half;
      _f.x = pl.x + Math.cos(yaw) * o + Math.sin(yaw) * Q.z; _f.z = pl.z - Math.sin(yaw) * o + Math.cos(yaw) * Q.z; _f.y = pl.pole.y + Q.y;
    } else if (pl.kind === "crown") {
      const f = pl.t && pl.t.foliage; _f.x = pl.x + (h(1) - 0.5) * 0.9; _f.z = pl.z + (h(2) - 0.5) * 0.9; _f.y = (f && f.position ? f.position.y : gnd(pl.x, pl.z) + 3.4) + (h(3) - 0.4) * 0.8;
    } else {
      const q = h(1) * TAU, d = 0.5 + 3.4 * Math.sqrt(h(2));
      _f.x = pl.x + Math.cos(q) * d + (pl.ux || 0) * (h(4) - 0.5) * 9; _f.z = pl.z + Math.sin(q) * d * 0.8 + (pl.uz || 0) * (h(4) - 0.5) * 9; _f.y = gnd(_f.x, _f.z);
    }
    return _f;
  }

  // ---- birds and groups --------------------------------------------------
  function build() {
    const BK = CBZ.birdKit; if (!BK || !BK.flock || !CBZ.loftKit || !CBZ.loftKit.sweep) return null;
    const pl = places(), w = { pl: pl, groups: [], birds: [], fl: {}, dogs: [], mood: "calm", id: null };
    const plan = [["crow", "grass", 6], ["crow", "grass", 5], ["crow", "pole", 4], ["crow", "pole", 5], ["crow", "grass", 7], ["gull", "beach", 6], ["gull", "beach", 5], ["gull", "beach", 5]];
    const count = { crow: 0, gull: 0 };
    plan.forEach(function (d, gi) {
      if (PHONE && gi % 2) return;
      const G = { i: gi, kind: d[0], likes: d[1], birds: [], place: null, state: "home", t: 0, stay: 20 + R() * 40, cx: 0, cy: 0, cz: 0, dir: R() < 0.5 ? 1 : -1, seed: gi * 31, wait: 0 };
      for (let k = 0; k < d[2]; k++) {
        const b = { G: G, k: k, i: w.birds.length, mode: "sit", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: R() * TAU, pitch: 0, roll: 0, sc: 0.93 + R() * 0.14, clk: {}, P: {}, sx: 0, sy: 0, sz: 0,
          top: 0, topT: 0, delay: 0, L: null, peck: 0, step: 0, wait: R() * 3, wx: 0, wz: 0, look: 0, lookT: 0, ox: (R() - 0.5), oy: (R() - 0.5), oz: (R() - 0.5), sp: 0.92 + R() * 0.16, hop: 0 };
        G.birds.push(b); w.birds.push(b); count[d[0]]++;
      }
      w.groups.push(G);
    });
    for (const k in count) if (count[k]) { const f = BK.flock(k, count[k], { name: "island-" + k + "s" }); CBZ.scene.add(f.mesh); CBZ.scene.add(f.far); w.fl[k] = f; }
    const B = A().fragile || [];
    for (let i = 0; i < B.length && w.dogs.length < 7; i++) { const b = B[i]; if (b.h < 9 && (CBZ.hash01 ? CBZ.hash01(b.x, b.z, 611) : R()) < 0.14) w.dogs.push({ b: b, size: 0.7 + 0.6 * (CBZ.hash01 ? CBZ.hash01(b.x, b.z, 612) : R()), next: 0 }); }
    return w;
  }
  function pick(G, kind, fx, fz, near) {                // a place of that kind that nobody has, not where they were scared from
    const L = kind === "pole" ? polePlaces() : W.pl[kind]; if (!L || !L.length) return null;
    let best = null, bs = -1e9;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (W.groups.some((o) => o !== G && o.place === p)) continue;
      if (kind === "crown" && (p.t.burnt || p.t.burning > 0)) continue;
      if ((kind === "grass" || kind === "beach") && gnd(p.x, p.z) < sea() + 0.3) continue;
      const d = Math.hypot(p.x - G.cx, p.z - G.cz), away = fx != null ? Math.min(60, Math.hypot(p.x - fx, p.z - fz)) : 0;
      const s = (near ? -d : -Math.abs(d - 60)) + away * 1.4 + R() * 45; if (s > bs) { bs = s; best = p; }
    }
    return best;
  }
  function centre(G) { let x = 0, y = 0, z = 0; for (const b of G.birds) { x += b.x; y += b.y; z += b.z; } const m = G.birds.length; G.cx = x / m; G.cy = y / m; G.cz = z / m; }
  function seat(G, pl) {                                // there already (a match begins)
    G.place = pl; G.state = "home"; G.t = 0;
    for (const b of G.birds) { const f = footing(pl, b.k, G.seed); b.x = b.sx = f.x; b.y = b.sy = f.y; b.z = b.sz = f.z; b.mode = pl.kind === "crown" ? "hid" : "sit"; b.vx = b.vy = b.vz = 0; b.pitch = b.roll = 0; }
    centre(G);
  }

  /* UP. The one nearest the fright goes first and the rest follow it, a wing's
     breadth apart; that ripple and the clap of it is what people look up at. */
  function up(G, fx, fz) {
    centre(G);
    const near = G.state === "home" || G.state === "roost";
    for (const b of G.birds) {
      if (b.mode === "sit" || b.mode === "hid" || b.mode === "land") {
        const d = fx != null ? Math.hypot(b.x - fx, b.z - fz) : R() * 5;
        b.delay = Math.min(1.1, 0.03 + d * 0.035 + R() * 0.12);
        const a = fx != null && d > 0.2 ? Math.atan2(b.z - fz, b.x - fx) + (R() - 0.5) * 1.2 : R() * TAU;
        b.ux = Math.cos(a); b.uz = Math.sin(a); b.mode = b.mode === "hid" ? "burst" : "crouch"; b.L = null;
      }
    }
    if (!near) return;
    n.flushed += G.birds.length;
    voice("wings", G.cx, G.cz, { dur: 1.1 + G.birds.length * 0.08, y: G.cy });
    voice(G.kind === "crow" ? "caw" : "gull", G.cx, G.cz, { delay: 0.35, y: G.cy });
  }
  function goto(G, pl, fx, fz) { if (!pl) return wheel(G, null); up(G, fx, fz); G.place = pl; G.state = pl.kind === "crown" ? "roosting" : "going"; G.t = 0; G.seed++; G.stay = 25 + R() * 50; }
  function wheel(G, c) {                                // round and round up there, until it is over
    if (G.state !== "wheel") { up(G, null, null); G.state = "wheel"; G.t = 0; n.wheels++; }
    const a = A(), x = c ? c.x : G.cx, z = c ? c.z : G.cz;
    G.place = null; G.wx = x + ((G.i * 13) % 17) - 8; G.wz = z + ((G.i * 7) % 19) - 9; G.wr = 13 + (G.i * 5) % 11;
    G.wy = Math.max(gnd(x, z), a ? gnd(x + 10, z) : 0) + (c && c.h ? c.h : 26) + (G.i * 3) % 9;
  }
  function leave(G, fx, fz) {                           // away from it and out to sea
    if (G.state === "leave" || G.state === "away") return;
    const a = A(); up(G, fx, fz);
    let dx = G.cx - (fx != null ? fx : a.center.x), dz = G.cz - (fz != null ? fz : a.center.z), m = Math.hypot(dx, dz);
    if (m < 1) { dx = 1; dz = 0; m = 1; }
    G.state = "leave"; G.t = 0; G.place = null; G.lx = dx / m; G.lz = dz / m; G.ly = 24 + (G.i * 5) % 13; n.left++;
  }

  // ---- one bird ----------------------------------------------------------
  // steer to (tx, ty, tz) at v m/s, turning as hard as a banked wing turns it
  function steer(b, dt, tx, ty, tz, v, panic) {
    const dx = tx - b.x, dz = tz - b.z, hv = Math.hypot(b.vx, b.vz), cur = hv > 0.3 ? Math.atan2(b.vz, b.vx) : Math.atan2(dz, dx);
    const maxTurn = 9.81 * (panic ? 1.9 : 1.15) / Math.max(4, hv), turn = clamp(wrap(Math.atan2(dz, dx) - cur) / Math.max(dt, 0.02), -maxTurn, maxTurn);
    const a = cur + turn * dt, sp = hv + clamp(v - hv, -5 * dt, 7 * dt);
    b.vx = Math.cos(a) * sp; b.vz = Math.sin(a) * sp;
    // never into a wall: what stands where it will be in a second is a floor
    if ((b.topT -= dt) <= 0) { b.topT = 0.28 + R() * 0.1; const H = CBZ.hail; b.top = H ? Math.max(H.topAt(b.x + b.vx * 1.1, b.z + b.vz * 1.1).y, H.topAt(b.x + b.vx * 0.5, b.z + b.vz * 0.5).y) : gnd(b.x, b.z); }
    const wy = Math.max(ty, b.top + 2.2), vy = clamp((wy - b.y) * 0.9, -3.4, b.y < b.top + 1 ? 6 : 3.6);
    b.vy += (vy - b.vy) * Math.min(1, dt * 2.6);
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const BK = CBZ.birdKit;
    b.yaw = Math.atan2(-b.vz, b.vx); b.roll += (-BK.bank(sp, turn) - b.roll) * Math.min(1, dt * 5); b.pitch += (Math.atan2(b.vy, Math.max(2, sp)) * 0.7 - b.pitch) * Math.min(1, dt * 5);
    BK.clock(b.G.kind, b.clk, dt, { climb: b.vy / Math.max(1, sp), slow: sp < 6, panic: panic });
    BK.params(b.G.kind, "flap", b.clk.phase, b.P); b.P.flap = b.clk.flap;
  }
  const herm = (s, p0, m0, p1, m1) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * m0 + (3 * s2 - 2 * s3) * p1 + (s3 - s2) * m1; };
  function land(b, dt) {
    const L = b.L, BK = CBZ.birdKit; L.s += dt / L.T;
    const s = Math.min(1, L.s), x = herm(s, L.x0, L.mx0, b.sx, L.mx1), y = herm(s, L.y0, L.my0, b.sy, L.my1), z = herm(s, L.z0, L.mz0, b.sz, L.mz1);
    const vx = (x - b.x) / dt, vz = (z - b.z) / dt, hs = Math.hypot(vx, vz); b.vy = (y - b.y) / dt;
    if (hs > 0.4) b.yaw += wrap(Math.atan2(-vz, vx) - b.yaw) * Math.min(1, dt * 8);
    b.x = x; b.y = y; b.z = z; b.vx = vx; b.vz = vz;
    const fl = clamp((s - 0.72) / 0.18, 0, 1) * clamp((1.02 - s) / 0.06, 0, 1);       // tail and wings thrown forward for the last metre, and folded as the feet take it
    b.pitch += (0.55 * fl + Math.atan2(b.vy, Math.max(3, hs)) * 0.4 * (1 - fl) - b.pitch) * Math.min(1, dt * 9); b.roll *= 1 - Math.min(1, dt * 5);
    BK.clock(b.G.kind, b.clk, dt, { slow: s > 0.4 });
    if (fl > 0.02) { BK.params(b.G.kind, "land", b.clk.phase, b.P); b.P.flare = fl; b.P.flap = Math.max(0.35, b.clk.flap * (1 - fl) + 0.6 * fl); b.P.legs = Math.min(1, fl * 1.6); }
    else { BK.params(b.G.kind, "flap", b.clk.phase, b.P); b.P.flap = b.clk.flap; }
    if (s >= 1) { b.mode = b.G.place && b.G.place.kind === "crown" ? "hid" : "sit"; b.vx = b.vy = b.vz = 0; b.pitch = b.roll = 0; b.wait = 0.6 + R() * 2; b.wx = b.sx; b.wz = b.sz; b.L = null; }
  }
  function sit(b, dt) {
    const BK = CBZ.birdKit, K = b.G.kind, pl = b.G.place, P = b.P, walks = pl && (pl.kind === "grass" || pl.kind === "beach");
    b.lookT -= dt; if (b.lookT <= 0) { b.lookT = 0.5 + R() * 2.4; b.want = (R() - 0.5) * 1.9; }
    // when the thing is coming they stop feeding and stand with their heads up
    const uneasy = W.mood !== "calm";
    b.look += ((b.want || 0) - b.look) * Math.min(1, dt * (uneasy ? 14 : 7));
    if (!walks) {
      if (pl && pl.kind === "pole") { const f = footing(pl, b.k, b.G.seed); b.x = f.x; b.y = f.y; b.z = f.z; }
      BK.params(K, "perch", 0, P); P.yaw = b.look; b.roll = 0; b.pitch = 0;
      return;
    }
    const dx = b.wx - b.x, dz = b.wz - b.z, dd = Math.hypot(dx, dz);
    if (dd < 0.12 || uneasy) {
      b.wait -= dt;
      if (!uneasy && b.peck <= 0 && R() < dt * 0.9) b.peck = 1;
      b.peck = Math.max(0, b.peck - dt * 2.6);
      BK.params(K, "perch", 0, P); P.yaw = b.look;
      if (b.peck > 0) { const k = Math.sin(Math.PI * (1 - b.peck)), pk = BK.prep(K).peck; P.pitch = pk.neck * k; P.head = pk.head * k; P.body = pk.body * k; P.yaw *= 1 - k; }
      if (b.wait <= 0 && !uneasy) { b.wait = 0.8 + R() * 4; const q = R() * TAU, d = 0.5 + R() * 1.6, x = b.sx + Math.cos(q) * d, z = b.sz + Math.sin(q) * d; if (gnd(x, z) > sea() + 0.15) { b.wx = x; b.wz = z; } }
    } else {
      b.yaw += clamp(wrap(Math.atan2(-dz, dx) - b.yaw), -3 * dt, 3 * dt);
      const fx = Math.cos(b.yaw), fz = -Math.sin(b.yaw), v = 0.42 * Math.max(0, (fx * dx + fz * dz) / dd), w = Math.min(1, v / 0.42);
      b.x += fx * v * dt; b.z += fz * v * dt; b.step = (b.step + v * dt / BK.stride(K, Math.max(0.05, w))) % 1;
      BK.params(K, "walk", b.step, P); P.walk = w;
    }
    b.y = gnd(b.x, b.z);
  }
  function stepBird(b, dt) {
    const G = b.G;
    if (b.mode === "sit") return sit(b, dt);
    if (b.mode === "hid" || b.mode === "away") return;
    if (b.mode === "crouch" || b.mode === "burst") {     // it sinks, and springs
      b.delay -= dt;
      if (b.mode === "crouch") { CBZ.birdKit.params(G.kind, "perch", 0, b.P); if (b.delay < 0.14) { b.P.body = 0.25; b.P.sit = 0.5; } }
      if (b.delay > 0) return;
      b.mode = "fly"; b.clk = {}; b.vx = b.ux * 3.2; b.vz = b.uz * 3.2; b.vy = 4.4; b.topT = 0; b.top = b.y; b.air = 0;
      return;
    }
    if (b.mode === "land") return land(b, dt);
    b.air = (b.air || 0) + dt;
    const v = (G.kind === "gull" ? 10.5 : 11.5) * b.sp, spread = 5;
    if (b.air < 1.1) return steer(b, dt, b.x + b.ux * 20, b.y + 9, b.z + b.uz * 20, v, true);
    if (G.state === "wheel") {
      const a = Math.atan2(b.z - G.wz, b.x - G.wx) + G.dir * (0.75 + b.ox * 0.2), r = G.wr * (0.8 + 0.5 * (b.oz + 0.5));
      return steer(b, dt, G.wx + Math.cos(a) * r, G.wy + b.oy * 7 + Math.sin(clock * 0.5 + b.i) * 1.5, G.wz + Math.sin(a) * r, v * 0.92, G.t < 3);
    }
    if (G.state === "leave") {
      steer(b, dt, b.x + G.lx * 60 - G.lz * b.ox * 26, G.ly + b.oy * 9, b.z + G.lz * 60 + G.lx * b.ox * 26, v * 1.15, true);
      const a = A(); if (Math.hypot(b.x - a.center.x, b.z - a.center.z) > a.radius * 1.75) b.mode = "away";
      return;
    }
    // going somewhere: over the roofs to it, and down
    const d = Math.hypot(b.sx - b.x, b.sz - b.z);
    if (d < 15 + Math.max(0, b.y - b.sy) * 0.8 && b.air > 1.6) {
      const dh = Math.max(0.5, d), T = clamp((d + Math.abs(b.y - b.sy) * 0.6) / 7.2, 1.1, 5), ux = (b.sx - b.x) / dh, uz = (b.sz - b.z) / dh;
      b.L = { s: 0, T: T, x0: b.x, y0: b.y, z0: b.z, mx0: b.vx * T, my0: b.vy * T, mz0: b.vz * T, mx1: ux * 1.6 * T, my1: -1.4 * T, mz1: uz * 1.6 * T };
      b.mode = "land"; return;
    }
    steer(b, dt, b.sx + b.ox * spread, b.sy + clamp(d * 0.28, 4, 17) + b.oy * 4, b.sz + b.oz * spread, v, G.t < 2.5);
  }

  // ---- what they make of it ----------------------------------------------
  const HOMES = { crow: ["grass", "pole"], gull: ["beach", "grass"] };
  function settle(G, fx, fz) { const k = HOMES[G.kind], pl = pick(G, R() < 0.75 ? G.likes : k[(R() * 2) | 0], fx, fz) || pick(G, k[0], fx, fz) || pick(G, k[1], fx, fz); goto(G, pl, fx, fz); if (pl) aim(G); }
  function aim(G) { for (const b of G.birds) { const f = footing(G.place, b.k, G.seed); b.sx = f.x; b.sy = f.y; b.sz = f.z; } }
  function comeBack(G) {                                // in off the sea, a while after
    const a = A(), q = R() * TAU, r = a.radius * 1.6; G.cx = a.center.x + Math.cos(q) * r; G.cz = a.center.z + Math.sin(q) * r;
    for (const b of G.birds) { b.x = G.cx + b.ox * 14; b.z = G.cz + b.oz * 14; b.y = sea() + 26 + b.oy * 8; b.vx = -Math.cos(q) * 10; b.vz = -Math.sin(q) * 10; b.vy = 0; b.mode = "fly"; b.air = 9; b.clk = {}; b.top = sea(); }
    G.state = "coming"; n.back++; settle(G, null, null);
  }
  /* The one decision, four times a second. Which disaster it is and how long
     there is left of the quiet; an animal's answer to it, not the player's. */
  function mind() {
    const D = CBZ.disasters, adv = D && D.advice ? D.advice() : null, id = adv ? adv.id : null, t = adv ? adv.tLeft : 0, live = !!adv && adv.phase === "active", from = adv && adv.from;
    let mood = "calm";
    if (id === "quake") mood = live || t < 6.5 ? "wheel" : t < 10 ? "uneasy" : "calm";
    else if (id === "flood" || id === "flashflood") mood = live || t < (adv.warnSecs || 6) + 3 ? "high" : "uneasy";
    else if (id === "volcano" || id === "nuke") mood = id === "nuke" ? (live ? "leave" : "calm") : (live || t < (adv.warnSecs || 6) + 4 ? "leave" : "uneasy");
    else if (id === "hurricane" || id === "tornado") mood = live || t < (adv.warnSecs || 6) + 2 ? "leave" : "uneasy";
    else if (id === "storm" || id === "blizzard") mood = live || t < (adv.warnSecs || 6) * 0.8 ? "roost" : "uneasy";
    else if (id === "wildfire") mood = live || t < 5 ? "smoke" : "uneasy";
    if (id !== W.id) W.id = id;
    W.mood = mood; W.dread = mood !== "calm" && (id === "quake" || id === "volcano" || id === "flood" || id === "tornado") && !live;
    // the flank of the mountain that faces the town: high enough whatever comes in
    const H = (A().hills || [])[0], C = A().center;
    if (H && !W.high) { const m = Math.hypot(C.x - H.x, C.z - H.z) || 1; W.high = { x: H.x + (C.x - H.x) / m * H.r * 0.55, z: H.z + (C.z - H.z) / m * H.r * 0.55, h: 20 }; }
    const top = W.high;
    for (const G of W.groups) {
      if (G.wait > 0) { G.wait -= 0.25; continue; }
      const st = G.state;
      if (mood === "wheel") { if (st !== "wheel" && st !== "leave" && st !== "away") { wheel(G, { x: G.cx, z: G.cz, h: 24 }); } }
      else if (mood === "high") { if (st !== "wheel" && st !== "leave" && st !== "away" && top) wheel(G, top); }
      else if (mood === "leave") { if (st !== "leave" && st !== "away") { leave(G, from ? from.x : null, from ? from.z : null); G.wait = 0.4; } }
      else if (mood === "roost") { if (st === "home" || st === "going" || st === "wheel") { const pl = pick(G, "crown", null, null, true); if (pl) { goto(G, pl); aim(G); n.roosts++; G.wait = R(); } } }
      else if (mood === "smoke") {
        const WF = CBZ.wildfire, s = WF && WF.sources ? WF.sources() : null, f = s && s.length ? s[(R() * s.length) | 0] : null;
        if (f && st !== "leave" && st !== "away" && Math.hypot(f.x - G.cx, f.z - G.cz) < 85) leave(G, f.x, f.z);
      } else if (mood === "calm" && !live) {             // it is over: down again, back again, one group after another
        if (st === "wheel" && G.t > 4 && R() < 0.12) settle(G, null, null);
        else if (st === "roost" && G.t > 5 && R() < 0.06) settle(G, null, null);
        else if (st === "away" && G.t > 6 && R() < 0.05) comeBack(G);
      }
    }
  }
  // the ground a hazard is about to open, burn or fall on, and whoever walks up to them
  function frights() {
    const D = CBZ.disasters, P = CBZ.player, HZ = D && D.hazards && D.state && D.state() === "active" ? D.hazards() : null, B = CBZ.bots || [];
    for (const G of W.groups) {
      if (G.state !== "home") continue;
      let fx = null, fz = null;
      if (P && P.pos) { const d = Math.hypot(P.pos.x - G.cx, P.pos.z - G.cz), r = P.driving ? 13 : 3.6 + Math.min(6, (P.speed || 0) * 0.9); if (d < r + 2 && Math.abs(P.pos.y - G.cy) < 5) { fx = P.pos.x; fz = P.pos.z; } }
      for (let k = 0; k < 14 && fx == null && B.length; k++) { const b = B[scan = (scan + 1) % B.length]; if (b && !b.dead && b.pos && Math.abs(b.pos.y - G.cy) < 4 && Math.hypot(b.pos.x - G.cx, b.pos.z - G.cz) < 3.4) { fx = b.pos.x; fz = b.pos.z; } }
      if (HZ) for (let k = 0; k < HZ.length && fx == null; k++) { const h = HZ[k]; if (!h.line && h.fill !== false && Math.hypot(h.x - G.cx, h.z - G.cz) < (h.r || 4) + 13) { fx = h.x; fz = h.z; } }
      if (G.place && G.place.kind === "pole" && G.place.pole.down) { fx = G.cx; fz = G.cz; }
      if (fx == null && G.t > G.stay && W.mood === "calm") { fx = G.cx + (R() - 0.5) * 8; fz = G.cz + (R() - 0.5) * 8; }     // or simply enough of this patch
      if (fx != null) { if (W.mood === "roost") { const pl = pick(G, "crown", fx, fz); if (pl) { goto(G, pl, fx, fz); aim(G); } } else settle(G, fx, fz); }
    }
  }
  function scare(x, z, r) {                             // a bang, from outside
    if (!W) return 0; let k = 0;
    for (const G of W.groups) if ((G.state === "home" || G.state === "roost") && Math.hypot(x - G.cx, z - G.cz) < r) { if (W.mood === "roost") { G.state = "home"; const pl = pick(G, "crown", x, z); if (pl) { goto(G, pl, x, z); aim(G); } } else settle(G, x, z); k++; }
    return k;
  }

  // the sounds of a quiet street, and the dogs
  function sounds(dt) {
    const P = CBZ.player && CBZ.player.pos; if (!P) return;
    if ((callT -= dt) <= 0) {
      callT = 5 + R() * 13;
      const L = W.groups.filter((G) => (G.state === "home" || G.state === "wheel" || G.state === "going") && Math.hypot(G.cx - P.x, G.cz - P.z) < 150);
      if (L.length && W.mood !== "uneasy" && W.mood !== "roost") { const G = L[(R() * L.length) | 0]; voice(G.kind === "crow" ? "caw" : "gull", G.cx, G.cz, { gain: 0.7, y: G.cy }); }
    }
    if ((dogT -= dt) > 0) return;
    dogT = W.dread ? 0.7 + R() * 1.3 : 9 + R() * 16;
    const L = W.dogs.filter((d) => !d.b.fallen && d.next < clock && Math.hypot(d.b.x - P.x, d.b.z - P.z) < 190); if (!L.length) return;
    const d = L[(R() * L.length) | 0], far = Math.hypot(d.b.x - P.x, d.b.z - P.z);
    if (W.dread) {
      d.next = clock + 2.2 + R() * 3;
      if (R() < 0.62 || far > 110) { if (voice("howl", d.b.x, d.b.z, { v: d.size, gain: 0.8 })) n.howls++; }
      else if (CBZ.dogVoice) { CBZ.dogVoice(R() < 0.7 ? "bark" : "whine", d.b.x, d.b.z, d.size); d.next = clock + 0.8 + R(); }
    } else if (far < 26 && CBZ.dogVoice) { d.next = clock + 12; CBZ.dogVoice("bark", d.b.x, d.b.z, d.size); }           // somebody at the gate
  }

  function teardown() {
    if (!W) return;
    for (const k in W.fl) for (const m of [W.fl[k].mesh, W.fl[k].far]) { if (m.parent) m.parent.remove(m); if (m.dispose) m.dispose(); }
    W = null; arenaOf = null;
  }
  function start() {                                    // a new match: everybody where they live
    for (const G of W.groups) { G.place = null; G.cx = A().center.x; G.cz = A().center.z; }
    for (const G of W.groups) { const k = HOMES[G.kind], pl = pick(G, G.likes) || pick(G, k[0]) || pick(G, k[1]) || pick(G, "crown"); if (pl) { G.seed = G.i * 31; seat(G, pl); } else { G.state = "away"; for (const b of G.birds) b.mode = "away"; } G.stay = 15 + R() * 50; }
    W.mood = "calm"; callT = 4; dogT = 6; for (const k in n) n[k] = 0;
  }

  CBZ.onUpdate(41.6, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "survival" || !A()) { if (W) teardown(); return; }
    if (arenaOf !== A()) { teardown(); W = build(); arenaOf = A(); matchOf = null; }
    if (!W) return;
    if (matchOf !== CBZ.surv.stats) { matchOf = CBZ.surv.stats; start(); }        // (a new object is a new match)
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1); clock += dt;
    if ((headT -= dt) <= 0) { headT = 0.25; mind(); frights(); }
    sounds(dt);
    const cam = CBZ.camera.position;
    for (const k in W.fl) W.fl[k].begin();
    for (const G of W.groups) {
      G.t += dt;
      let sat = 0, gone = 0, hid = 0;
      for (const b of G.birds) {
        stepBird(b, dt);
        if (b.mode === "sit") sat++; else if (b.mode === "away") { gone++; continue; } else if (b.mode === "hid") { hid++; continue; }
        const dx = b.x - cam.x, dy = b.y - cam.y, dz = b.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > DRAW * DRAW) continue;
        _q.setFromEuler(_e.set(b.roll, b.yaw, b.pitch, "YZX")); _s.setScalar(b.sc);
        W.fl[G.kind].add(_m.compose(_p.set(b.x, b.y, b.z), _q, _s), b.P, d2 > 26 * 26);
      }
      centre(G);
      const m = G.birds.length;
      if (gone === m && G.state === "leave") { G.state = "away"; G.t = 0; }
      else if (hid === m && G.state === "roosting") { G.state = "roost"; G.t = 0; }
      else if (sat === m && G.state === "going") { G.state = "home"; G.t = 0; }
    }
    for (const k in W.fl) W.fl[k].end();
  });

  CBZ.omens = {
    scare: scare, reset: function () { if (W) start(); },
    mood: function () { return W ? W.mood : null; },
    groups: function () { return W ? W.groups.map((G) => ({ kind: G.kind, state: G.state, place: G.place ? G.place.kind : null, x: G.cx, y: G.cy, z: G.cz, n: G.birds.length })) : []; },
    audit: function () { return Object.assign({ on: !!W, mood: W ? W.mood : null, birds: W ? W.birds.length : 0, dogs: W ? W.dogs.length : 0, places: W ? { grass: W.pl.grass.length, beach: W.pl.beach.length, crown: W.pl.crown.length, pole: polePlaces().length } : null }, n); },
  };
})();
