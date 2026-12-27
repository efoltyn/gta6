/* ============================================================
   modes/shark_life.js: SHARK SIM'S SEALS AND STINGRAYS, and the rock the seals
   live on. Bodies: city/wildlife/reef_animals.js. They are ordinary wildlife
   actors (bitten, held, killed, hunted by the wild sharks through the same
   doors as everything else in the sea); only their lives are written here, as
   a species `seaMind` that city/wildlife.js calls in place of its own steering.

   THE SEALS haul out on a low skerry off the beach: they sleep, stretch,
   scratch, bicker, and one of them at a time keeps a look out. In ones and
   twos they heave down to the water, porpoise out to feed on the bottom, come
   up to breathe standing in the water with their heads out, and go home.
   WHAT A SEAL KNOWS IS WHAT IT HAS SEEN: a fin cutting the surface from fifty
   metres, a body beside it from twenty-five, and nearly nothing of what comes
   up from straight underneath out of the dark. A seal that has seen you and
   sees you idling keeps its distance and watches. One you rush throws itself
   through turns you cannot follow and shoots out onto the rock. Take one and
   the rest stay ashore a good while.

   THE STINGRAYS lie on the sand with the sand over them. Nothing shows but the
   eyes and, every few seconds, the breath that puffs the sand off the holes
   behind them. A shark feels what it cannot see: near one its head swings to
   it and the animal's own pulse comes up through the water, quicker the closer
   the nose is (a hammerhead reads twice as far). Come in slowly and it is a
   meal; rush it and it goes in a cloud of sand. Take it over the tail and it
   drives its spine into your mouth, and the spine stays there.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkLife || !CBZ.reefAnimals) return;
  const g = CBZ.game, PHONE = !!CBZ.isMobileDevice;
  const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot, R = Math.random;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - TAU * Math.round(a / TAU);
  const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), ez = (k, dt) => 1 - Math.exp(-k * dt);
  const H = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  const arena = () => CBZ.surv && CBZ.surv.arena;
  const seaY = (x, z) => (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8);
  const ground = (x, z) => { const A = arena(); return A ? A.groundHeightAt(x, z) : -40; };
  const Sm = () => CBZ.sharkSim, shark = () => { const S = CBZ.sharkSim; return S && S.on && S.shark && !S.shark.dead ? S.shark : null; };
  const M = CBZ.sharkMotes;
  const say = (name, x, z, o) => { if (CBZ.sfxAt) { try { CBZ.sfxAt(name, x, z, o); } catch (e) {} } };
  const splash = (x, z, speed, mass) => { if (CBZ.waterHit) { try { CBZ.waterHit(x, seaY(x, z), z, { speed: speed, mass: mass, kind: "drop" }); } catch (e) {} } };
  function lens(x, z) { const c = CBZ.camera && CBZ.camera.position; return c ? hyp(c.x - x, c.z - z) : 1e9; }

  // ============================================================
  //  THE SKERRY: a low back of rock, awash at its ends
  // ============================================================
  const RU = 7.6, RV = 4.9;                             // half axes at the foot of the ramp, along the shore and across it
  let rock = null;                                       // {x, z, sea, tx,tz (along), nx,nz (seaward), mesh}
  function vn(x, z, s) {
    const i = Math.floor(x), j = Math.floor(z), u = sm(x - i), v = sm(z - j);
    return (H(i, j, s) * (1 - u) + H(i + 1, j, s) * u) * (1 - v) + (H(i, j + 1, s) * (1 - u) + H(i + 1, j + 1, s) * u) * v;
  }
  // height over the mean sea at a point of the rock's own plan (u along, v seaward)
  function lift(u, v) {
    const d = hyp(u / RU, v / RV), n = vn(u * 0.7 + 31, v * 0.7 + 17, 401) - 0.5, f = vn(u * 2.1 + 9, v * 2.1 + 5, 402) - 0.5;
    let h = d < 0.55 ? 0.86 - 0.34 * (d / 0.55) * (d / 0.55) : d < 1.05 ? 0.52 - 1.35 * sm((d - 0.55) / 0.5) : -0.83 - (d - 1.05) * 8.5;
    return h + n * (d < 0.9 ? 0.26 : 0.5 + d) + f * 0.10;
  }
  function plan(x, z, o) { const dx = x - rock.x, dz = z - rock.z; o.u = dx * rock.tx + dz * rock.tz; o.v = dx * rock.nx + dz * rock.nz; o.d = hyp(o.u / RU, o.v / RV); return o; }
  const _pl = { u: 0, v: 0, d: 9 }, _pl2 = { u: 0, v: 0, d: 9 };
  function rockY(x, z) { if (!rock) return -1e3; plan(x, z, _pl2); return _pl2.d > 2.6 ? -1e3 : rock.sea + lift(_pl2.u, _pl2.v); }
  const floorAt = (x, z) => max(ground(x, z), rockY(x, z));
  function world(u, v, o) { o.x = rock.x + rock.tx * u + rock.nx * v; o.z = rock.z + rock.tz * u + rock.nz * v; return o; }

  function buildRock() {
    const S = CBZ.sharkSeaScene, A = arena();
    if (rock || !A || !S || !S.built || !S.waterlineAt || !S.addGroup) return !!rock;
    // the stretch of coast between two of sea_scene.js's outcrops, with its long side to the beach
    let a = 0.30 + 2.85, r = 0;
    for (let k = 0; k < 24; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.035, q = S.waterlineAt(b) + 17, x = A.center.x + cos(b) * q, z = A.center.z + sin(b) * q;
      if (!S.blockedAt(x, z, 13)) { a = b; r = q; break; }
    }
    if (!r) r = S.waterlineAt(a) + 17;
    const sea = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -0.8;
    rock = { x: A.center.x + cos(a) * r, z: A.center.z + sin(a) * r, sea: sea, nx: cos(a), nz: sin(a), tx: -sin(a), tz: cos(a), a: a };
    const rings = [0, 0.14, 0.28, 0.42, 0.55, 0.66, 0.76, 0.86, 0.95, 1.05, 1.2, 1.45, 1.8, 2.3], C = 44, V = [], K = [], I = [];
    const put = function (u, v, d) {
      const h = lift(u, v), x = rock.x + rock.tx * u + rock.nx * v, z = rock.z + rock.tz * u + rock.nz * v, y = max(sea + h, ground(x, z) - 0.4);
      V.push(x, y, z);
      const n = vn(u * 1.3, v * 1.3, 403), w = h > 0.42 ? 1 : 0;
      // dry stone gone pale where they lie, the black wet band, weed under it
      const c = w ? (n > 0.55 ? [0.30, 0.285, 0.25] : [0.165, 0.155, 0.135]) : h > -0.35 ? (n > 0.6 ? [0.10, 0.10, 0.075] : [0.055, 0.056, 0.05]) : h > -5 ? (n > 0.5 ? [0.085, 0.085, 0.045] : [0.06, 0.068, 0.04]) : [0.045, 0.05, 0.036];
      K.push(c[0], c[1], c[2]); void d;
    };
    put(0, 0, 0);
    for (let i = 1; i < rings.length; i++) for (let j = 0; j < C; j++) { const q = j / C * TAU, w = 1 + 0.10 * (vn(cos(q) * 2 + 40, sin(q) * 2 + 40, 404) - 0.5) * (i > 6 ? 2 : 1); put(cos(q) * rings[i] * RU * w, sin(q) * rings[i] * RV * w, rings[i]); }
    for (let j = 0; j < C; j++) I.push(0, 1 + j, 1 + (j + 1) % C);
    for (let i = 0; i + 2 < rings.length; i++) for (let j = 0; j < C; j++) { const p = 1 + i * C + j, q = 1 + i * C + (j + 1) % C; I.push(p, p + C, q, q, p + C, q + C); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(K, 3)); geo.setIndex(I); geo.computeVertexNormals();
    let mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.name = "seal rock";
    if (CBZ.waterCausticMaterial) mat = CBZ.waterCausticMaterial(mat) || mat;
    rock.mesh = new THREE.Mesh(geo, mat); rock.mesh.name = "seal rock"; rock.mesh.receiveShadow = true; rock.mesh.castShadow = true; rock.mesh.userData.terrain = true;
    S.group.add(rock.mesh);
    // what a shark or a hull meets: three circles along its back
    const o = {}, L = [];
    for (const u of [-3.1, 0, 3.1]) { world(u, 0, o); L.push({ x: o.x, z: o.z, r: u ? 3.0 : 3.9, kind: "rock" }); }
    S.addGroup(L);
    return true;
  }

  // ============================================================
  //  A BODY PUT WHERE IT IS (both animals)
  // ============================================================
  function place(a, s, dt) {
    const G = a.group;
    if (G.rotation.order !== "YZX") G.rotation.order = "YZX";                // roll about its own length, then pitch, then heading
    a.heading = a.faceH = wrap(s.h);
    G.rotation.y = -s.h; G.rotation.z = s.pitch; G.rotation.x = s.roll + (s.spin || 0);
    a._poseOwn = true;
    if (G.visible !== false && CBZ.animateSwim) CBZ.animateSwim(a, dt);
  }
  // ---- WHO MIGHT EAT IT. The player's shark and every wild one, looked up once a second
  const hunters = []; let huntT = 0;
  function listHunters(dt) {
    if ((huntT -= dt) > 0) return; huntT = 1;
    hunters.length = 0;
    const L = CBZ.cityWildlife || [];
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o && !o.dead && o.species && o.species.aquatic && (o.species.danger || 0) >= 0.5) hunters.push(o); }
  }
  const midY = (o) => o.pos.y + (CBZ.marineAxisUp ? CBZ.marineAxisUp(o) : 0);                  // the height its body is at (its pos is under it)
  const speedOf = (o) => (o.swim && o.swim.vS > 0 ? o.swim.vS * o.swim.len * (o.group.scale.x || 1) : 2);

  // ============================================================
  //  THE SEALS
  // ============================================================
  const COL = { list: [], fear: 0, t: 0, barkT: 4, watch: null, watchT: 0, arriveT: 20, taken: 0 };
  const WANT = PHONE ? 6 : 9;
  // places to lie, in the rock's own plan
  const BEDS = [[0.2, 0.3], [-1.9, 0.9], [2.1, 0.8], [-3.6, -0.3], [3.8, -0.4], [0.9, -1.4], [-1.4, -1.3], [-0.2, 1.9], [2.7, -1.6], [-2.9, 1.7]];
  const _w = { x: 0, z: 0 };
  function newSeal(ashore, x, z, i) {
    const a = CBZ.cityWildlifeSpawnAt(CBZ.reefAnimals.seal, x, z);
    if (!a) return null;
    const s = a._life = {
      mode: ashore ? "lie" : "home", t: 6 + R() * 50, h: R() * TAU, pitch: 0, roll: 0, v: 0, vy: 0, bed: -1, arch: 0.3, archW: 0.3, lookY: 0, lookW: 0, lookT: R() * 4, up: 0, upW: 0,
      ph: R() * TAU, know: 0, seen: null, sx: 0, sy: 0, sz: 0, seenT: 99, panic: 0, jinkT: 0, side: R() < 0.5 ? 1 : -1, air: false, dip: 1, breath: 14 + R() * 24, hp: a.hp, sT: R() * 0.15,
      legs: 0, tx: 0, ty: 0, tz: 0, wind: 1, jk: 0, jh: 0, slipT: 0, push2: 0, pushH: 0, spin: 0, act: "", actT: 3 + R() * 10, spreadT: 0, wary: 0, hop: null, seed: i, warm: R(), stuckT: 0,
    };
    if (ashore) { s.bed = takeBed(s); const b = BEDS[s.bed]; world(b[0], b[1], _w); a.pos.x = _w.x; a.pos.z = _w.z; a.pos.y = rockY(_w.x, _w.z) + 0.2; a._ashore = true; }
    COL.list.push(a);
    return a;
  }
  function takeBed(s) {
    for (let k = 0; k < BEDS.length; k++) { const q = (k + ((R() * BEDS.length) | 0)) % BEDS.length; if (!COL.list.some((o) => o._life !== s && !o.dead && o._life.bed === q)) return q; }
    return (R() * BEDS.length) | 0;
  }

  // ---- what it sees ---------------------------------------------------------
  const night = () => clamp(CBZ.nightAmount || 0, 0, 1);
  function sense(a, s, dt) {
    s.seenT += dt;
    if ((s.sT -= dt) > 0) return;
    const step = 0.15 - s.sT; s.sT = 0.15;
    const p = a.pos, ashore = a._ashore;
    let best = null, bk = 0, bd = 99;
    for (let i = 0; i < hunters.length; i++) {
      const o = hunters[i]; if (o.dead || !o.group || !o.group.parent) continue;
      const q = o.pos, dx = q.x - p.x, dz = q.z - p.z, d2 = hyp(dx, dz); if (d2 > 60) continue;
      const oy = midY(o), deep = seaY(q.x, q.z) - oy, big = clamp((o.swim ? o.swim.len * o.group.scale.x : 3) / 3, 0.8, 3), fast = clamp((speedOf(o) - 3) / 8, 0, 1);
      let r;
      if (ashore) r = deep < 1.6 ? (s.act === "sleep" ? 14 : 34 + 16 * big) : deep < 5 && s.act !== "sleep" ? 9 + 4 * big : 0;
      else {
        const dy = oy - p.y, d = hyp(d2, dy), below = -dy / max(1, d), ahead = (dx * cos(s.h) + dz * sin(s.h)) / max(1, d2);
        // straight down is dark water and a dark back: it is felt, late, by the rush of it
        r = below > 0.55 ? 5 + 7 * fast + big : ahead > -0.25 ? 17 + 7 * big + 5 * fast : 7 + 9 * fast + 2 * big;
        if (s.mode === "stand") r *= below > 0.55 ? 0.8 : 1.25;                // it is looking about, over the surface and under
      }
      r *= 1 - 0.42 * night();                                                 // eyes, not magic: after dark you can come much nearer
      const d = hyp(d2, oy - p.y);
      if (d < r) { const k = 1.6 + 5 * (1 - d / r); if (k > bk) { bk = k; best = o; bd = d; } }
    }
    if (best) {
      s.know = min(1.6, s.know + bk * step); s.seen = best;
      if (s.know >= 1) { s.sx = best.pos.x; s.sy = midY(best); s.sz = best.pos.z; s.seenT = 0; }
    } else s.know = max(0, s.know - 0.22 * step);
    if (s.know >= 1 && best) {
      const q = best.pos, hx = cos(best.heading), hz = sin(best.heading), v = speedOf(best), dx = p.x - q.x, dz = p.z - q.z, L = hyp(dx, dz) || 1, close = (hx * dx + hz * dz) / L * v;
      if (!ashore && (bd < 7 || (close > 4.5 && bd < 24) || (close > 2.5 && bd < 13))) fright(a, s, best);
      else if (ashore && s.act === "sleep" && bd < 30) { s.act = ""; s.actT = 0.4; }
      s.wary = max(s.wary, 0.6);
    }
  }
  function fright(a, s, by) {
    if (s.panic <= 0) {
      // the ones near it take it from its splash, a beat later: they did not see you, they saw it go
      for (const o of COL.list) { const q = o._life; if (o === a || o.dead || o._ashore || q.panic > 0) continue; if (hyp(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 20) q.spreadT = 0.15 + R() * 0.55; }
      s.jinkT = 0;
      if (a.pos.y > seaY(a.pos.x, a.pos.z) - 1.2) splash(a.pos.x, a.pos.z, 4.5, 60);
    }
    s.panic = 7; s.seen = by || s.seen; s.wary = 1; if (s.mode !== "hop") s.mode = "home"; s.up = s.upW = 0;      // (one already in the air to the rock is going the right way)
    COL.fear = max(COL.fear, 0.55);
  }

  // ---- ashore ---------------------------------------------------------------
  function ground3(a, s, dt) {                                                 // set down on the stone, along its slope
    const p = a.pos, hx = cos(s.h), hz = sin(s.h), y = rockY(p.x, p.z), f = rockY(p.x + hx * 0.55, p.z + hz * 0.55), b = rockY(p.x - hx * 0.55, p.z - hz * 0.55);
    const l = rockY(p.x + hz * 0.25, p.z - hx * 0.25), r = rockY(p.x - hz * 0.25, p.z + hx * 0.25);
    const y0 = max(y, (f + b) * 0.5) + 0.195;
    p.y += (y0 + s.lift - p.y) * ez(16, dt);
    s.pitch += (Math.atan2(f - b, 1.1) + s.nose - s.pitch) * ez(9, dt);
    s.slope = Math.atan2(r - l, 0.5) * 0.7;
  }
  const lookAtSea = () => (rock ? rock.a : 0);
  function lie(a, s, dt) {
    a._ashore = true; s.lift = 0; s.nose = 0; s.v = 0;
    s.t -= dt * (1 + 1.6 * night()); s.actT -= dt;                             // (they fish by night)
    const aware = s.know >= 1 && s.seenT < 3.5, on = COL.watch === a;
    if (aware) {
      // a fin on the water: up on its chest, face to it, and it does not take its eyes off
      if (s.act !== "stare") { s.act = "stare"; if (R() < 0.5) bark(a, 1.35); }
      s.archW = 0.95; s.rollW = 0; s.lookW = clamp(wrap(Math.atan2(s.sz - a.pos.z, s.sx - a.pos.x) - s.h), -1.15, 1.15);
      if (abs(wrap(Math.atan2(s.sz - a.pos.z, s.sx - a.pos.x) - s.h)) > 1.2) heave(a, s, dt, s.h + 1.6 * Math.sign(wrap(Math.atan2(s.sz - a.pos.z, s.sx - a.pos.x) - s.h)), 0.12);
      s.actT = 2 + R() * 3; s.t = max(s.t, 14);
    } else if (s.actT <= 0) {
      const q = R();
      if (on) { s.act = "watch"; s.actT = 2.5 + R() * 3; }
      else if (q < 0.46) { s.act = "sleep"; s.actT = 9 + R() * 18; s.rollW = R() < 0.55 ? (R() < 0.5 ? -1 : 1) * (0.7 + R() * 0.7) : 0; }
      else if (q < 0.62) { s.act = "scratch"; s.actT = 2.2 + R() * 1.6; s.rollW = 0.75 * s.side; }
      else if (q < 0.74) { s.act = "yawn"; s.actT = 2.1; }
      else if (q < 0.86) { s.act = "stretch"; s.actT = 4.5 + R() * 3; s.rollW = 0; }
      else { s.act = "watch"; s.actT = 3 + R() * 3; s.rollW = 0; }
    }
    const A = s.act;
    if (A === "sleep") { s.archW = 0.02; if (R() < dt * 0.2) s.lookW = (R() - 0.5) * 0.5; }
    else if (A === "scratch") { s.archW = 0.35; s.lookW = -0.5 * s.side; }
    else if (A === "yawn") { s.archW = 0.7; s.rollW = 0; }
    else if (A === "stretch") s.archW = 1.05;                                  // the banana: head and hind flippers both up out of the wet
    else if (A === "watch") {
      s.archW = 0.85; s.rollW = 0;
      if ((s.lookT -= dt) <= 0) { s.lookT = 0.8 + R() * 1.8; s.lookW = clamp(wrap(lookAtSea() + (R() - 0.5) * 2.2 - s.h), -1.2, 1.2); }
    }
    ground3(a, s, dt);
    // off for a swim: not while anything is about, and never the first out after a kill
    if (s.t <= 0 && !aware) {
      if (COL.fear > 0.3 || s.wary > 0.45) s.t = 9 + R() * 16;
      else {
        go(a, s);
        for (const o of COL.list) { const q = o._life; if (o !== a && !o.dead && q.mode === "lie" && q.act !== "sleep" && hyp(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 3.4 && R() < 0.55) q.t = 1 + R() * 2.5; }
      }
    }
  }
  function go(a, s) {
    s.mode = "down"; s.act = ""; s.bed = -1; s.rollW = 0;
    plan(a.pos.x, a.pos.z, _pl);
    // the nearest edge, leaning to the sea
    const q = Math.atan2(_pl.v / RV + 0.55, _pl.u / RU + (R() - 0.5) * 0.5);
    world(cos(q) * RU * 1.02, sin(q) * RV * 1.02, _w); s.tx = _w.x; s.tz = _w.z;
  }
  /* A SEAL ON LAND HAS NO LEGS TO USE. It throws its chest up and forward onto
     its fore flippers, then arches and drags the rest of itself up to them, about
     twice a second; the ground only goes by in the first half of that. */
  function heave(a, s, dt, want, sp) {
    const d = wrap(want - s.h); s.h += clamp(d, -1.7 * dt, 1.7 * dt);
    s.ph += dt * TAU * (1.15 + sp * 0.45);
    const k = sin(s.ph), f = max(0, k), v = sp * (0.12 + 2.3 * f * f);
    a.pos.x += cos(s.h) * v * dt; a.pos.z += sin(s.h) * v * dt;
    s.v = v; s.lift = 0.10 * f; s.nose = 0.20 * sin(s.ph + 0.7); s.hump = 0.62 * sin(s.ph - 1.25); s.push = f;
    if (k < 0 && s.k0 >= 0 && sp > 0.5) { say("thud", a.pos.x, a.pos.z, { volume: 0.10, rate: 1.5 }); }
    s.k0 = k;
    return abs(d);
  }
  function crawl(a, s, dt) {                                                   // up from the edge to its place, or down off it
    a._ashore = true; s.archW = 0.5; s.rollW = 0; s.lookW = 0;
    const down = s.mode === "down", p = a.pos;
    if (!down && s.bed < 0) s.bed = takeBed(s);
    if (!down) { const b = BEDS[s.bed]; world(b[0], b[1], _w); s.tx = _w.x; s.tz = _w.z; }
    const dx = s.tx - p.x, dz = s.tz - p.z, d = hyp(dx, dz);
    // it changes its mind at the edge if there is a fin there
    if (down && s.know >= 1 && s.seenT < 1) { s.mode = "up"; bark(a, 1.2); return; }
    // somebody is lying in the way: both of them have something to say about it
    if ((s.rowT = (s.rowT || 0) - dt) <= 0) {
      s.rowT = 0.6;
      for (const o of COL.list) { const q = o._life; if (o === a || o.dead || q.mode !== "lie" || hyp(o.pos.x - p.x, o.pos.z - p.z) > 1.3) continue; q.act = "gape"; q.actT = 1.6; q.archW = 0.9; q.rollW = 0; q.lookW = clamp(wrap(Math.atan2(p.z - o.pos.z, p.x - o.pos.x) - q.h), -1.2, 1.2); if (R() < 0.6) bark(o, 1.5); s.h += 0.5 * s.side; s.rowT = 1.8; break; }
    }
    heave(a, s, dt, Math.atan2(dz, dx), s.panic > 0 ? 1.7 : down ? 1.0 : 0.8);
    ground3(a, s, dt);
    if (down && p.y < seaY(p.x, p.z) + 0.10) {                                  // afloat: it lets go of the rock and slides under
      a._ashore = false; s.mode = "out"; s.v = 2.2; s.vy = -0.6; s.legs = 3 + ((R() * 3) | 0); s.breath = 24 + R() * 20; s.dip = 1.2; s.lift = s.nose = s.hump = 0;
      const q = rock.a + (R() - 0.5) * 1.5, r = 26 + R() * 34; s.tx = rock.x + cos(q) * r; s.tz = rock.z + sin(q) * r; s.ty = -99;
      splash(p.x, p.z, 3, 60); return;
    }
    if (!down && d < 0.7) { s.mode = "lie"; s.t = 28 + R() * 60; s.actT = 1.5; s.act = "watch"; s.hump = 0; s.turnTo = R() * TAU; }
  }

  // ---- in the water ---------------------------------------------------------
  // every way round a rock, the pier's piles, its own skerry and the bottom
  function blocked(x, z, y, own) { const S = CBZ.sharkSeaScene; return (own ? ground(x, z) : floorAt(x, z)) > y - 0.25 || !!(S && S.blockedAt && S.blockedAt(x, z, 0.35) && !(rock && plan(x, z, _pl).d < 1.6)); }
  function swim(a, s, tx, ty, tz, sp, turn, dt) {
    const p = a.pos, surf = seaY(p.x, p.z);
    let want = Math.atan2(tz - p.z, tx - p.x);
    const look = 1.6 + s.v * 0.55, own = s.mode === "home";                      // (going home, the skerry is where it is going, not something in the way)
    if (blocked(p.x + cos(s.h) * look, p.z + sin(s.h) * look, p.y, own)) {
      if (!(s.turnT > 0)) { const l = blocked(p.x + cos(s.h + 0.9) * look, p.z + sin(s.h + 0.9) * look, p.y, own); s.side = l ? -1 : 1; s.turnT = 0.7; }
      want = s.h + 1.5 * s.side; turn = max(turn, 3);
    }
    s.turnT = max(0, (s.turnT || 0) - dt);
    const d = wrap(want - s.h), st = clamp(d * (turn > 4 ? 7 : 4), -turn, turn);
    s.w = (s.w || 0) + (st - (s.w || 0)) * ez(turn > 4 ? 17 : 9, dt); s.h += s.w * dt;
    s.v += (sp * (1 - 0.25 * min(1, abs(d))) - s.v) * ez(sp > s.v ? (s.panic > 0 ? 4.6 : 2.6) : 1.5, dt);
    const nx = p.x + cos(s.h) * s.v * cos(s.pitch) * dt, nz = p.z + sin(s.h) * s.v * cos(s.pitch) * dt;
    if (!blocked(nx, nz, max(p.y, surf - 1.0), own) || blocked(p.x, p.z, max(p.y, surf - 1.0), own)) { p.x = nx; p.z = nz; }
    else { s.v *= 0.9; s.h += 2.4 * s.side * dt; }
    if (s.air) {                                                               // out of the water: nothing but weight
      s.vy -= 9.8 * dt; p.y += s.vy * dt; s.pitch += (Math.atan2(s.vy, max(2, s.v)) - s.pitch) * ez(12, dt); s.roll += (0 - s.roll) * ez(4, dt);
      if (s.vy < 0 && p.y < surf - 0.12) { s.air = false; s.dip = 0.55 + R() * 0.45; s.vy *= 0.7; splash(p.x, p.z, 4.2, 60); }
      return;
    }
    const lo = floorAt(p.x, p.z) + 0.32, hi = surf - 0.24, y = clamp(ty, min(lo, hi), hi);
    const wvy = clamp((y - p.y) * 1.8, -min(4, 0.7 + s.v * 0.75), min(4, 0.7 + s.v * 0.75));
    s.vy += (wvy - s.vy) * ez(5, dt); p.y = clamp(p.y + s.vy * dt, min(lo, hi), hi + 0.14);
    if (s.mode !== "stand") s.pitch += (clamp(Math.atan2(s.vy, max(1.2, s.v)), -1.1, 1.1) - s.pitch) * ez(5, dt);
    s.roll += (clamp(s.w * 0.30, -1.1, 1.1) - s.roll) * ez(5, dt);
  }
  // running at the top: under, up, clear out of the water, under again
  function porpoise(a, s, tx, tz, sp, turn, dt) {
    const p = a.pos, surf = seaY(p.x, p.z);
    let ty = surf - 1.05;
    if (!s.air) {
      s.dip -= dt;
      if (s.dip < 0.3) ty = surf + 0.5;
      if (s.dip <= 0 && s.v > 3.2 && p.y > surf - 0.55 && abs(s.w || 0) < 2) { s.air = true; s.vy = 2.7 + R() * 0.9 + (s.panic > 0 ? 0.5 : 0); splash(p.x, p.z, 2.6, 40); if (M) for (let k = 0; k < 5; k++) M.put(p.x, surf + 0.1, p.z, cos(s.h) * s.v * 0.6 + R() - 0.5, 1.6 + R() * 1.6, sin(s.h) * s.v * 0.6 + R() - 0.5, 0.5 + R() * 0.3, 0.09, 0.9, 0.95, 1, 0.8, DROP); }
    }
    s.breath = max(s.breath, 8);                                               // it breathes on the way through
    swim(a, s, tx, ty, tz, sp, turn, dt);
  }
  const DROP = { drag: 0.15, fall: 60, grow: 0.8 }, BUB = { drag: 1.4, fall: -0.9, grow: 1.3 };
  function awayFrom(a, s, o, far) { const dx = a.pos.x - o.pos.x, dz = a.pos.z - o.pos.z, L = hyp(dx, dz) || 1; s.tx = a.pos.x + dx / L * far; s.tz = a.pos.z + dz / L * far; }

  function out(a, s, dt) {                                                     // to where it feeds, and the feeding
    a._ashore = false; s.archW = 0; s.rollW = 0;
    const p = a.pos, d = hyp(s.tx - p.x, s.tz - p.z), surf = seaY(p.x, p.z);
    s.breath -= dt;
    if (s.know >= 1 && s.seenT < 2 && s.seen && !s.seen.dead) { s.mode = "eye"; s.t = 10 + R() * 8; return; }
    if (s.breath <= 0) { s.mode = "stand"; s.t = 3.5 + R() * 4; s.upW = 1; return; }
    if (s.ty === -99) { porpoise(a, s, s.tx, s.tz, 4.4, 2.2, dt); if (d < 5) { s.ty = 0; s.legs++; nextLeg(a, s); } return; }
    // along the bottom, nose down, in short bursts after what it finds there
    swim(a, s, s.tx, s.ty, s.tz, 2.4 + 1.5 * max(0, sin(s.ph += dt * 1.4)), 2.8, dt);
    if (d < 2.5) nextLeg(a, s);
  }
  function nextLeg(a, s) {
    if (--s.legs <= 0) { s.mode = "home"; return; }
    const q = s.h + (R() - 0.5) * 2.6, r = 7 + R() * 10; s.tx = a.pos.x + cos(q) * r; s.tz = a.pos.z + sin(q) * r;
    s.ty = max(floorAt(s.tx, s.tz) + 0.6, seaY(s.tx, s.tz) - 15 - R() * 4);
    if (hyp(s.tx - rock.x, s.tz - rock.z) > 75) { s.tx = rock.x + (s.tx - rock.x) * 0.6; s.tz = rock.z + (s.tz - rock.z) * 0.6; }
  }
  // up for air: upright in the water, only the head out, looking round
  function stand(a, s, dt) {
    const p = a.pos, surf = seaY(p.x, p.z), near = p.y > surf - 1.7;
    s.t -= near ? dt : dt * 0.2;
    if (!near) { s.pitch += (1.1 - s.pitch) * ez(3, dt); swim(a, s, p.x + cos(s.h) * 3, surf - 0.6, p.z + sin(s.h) * 3, 1.6, 1.5, dt); s.up += (0.3 - s.up) * ez(2, dt); return; }
    s.v += (0 - s.v) * ez(2, dt); s.vy = 0; s.w = 0;
    if ((s.lookT -= dt) <= 0) { s.lookT = 0.9 + R() * 1.6; s.turnTo = s.know > 0.5 && s.seenT < 8 ? Math.atan2(s.sz - p.z, s.sx - p.x) : s.h + (R() - 0.5) * 2.6; }
    s.h += clamp(wrap((s.turnTo == null ? s.h : s.turnTo) - s.h), -1.5 * dt, 1.5 * dt);
    s.up += (1 - s.up) * ez(4, dt); s.pitch += (1.38 - s.pitch) * ez(4, dt); s.roll += (0 - s.roll) * ez(4, dt);
    s.ph += dt * 1.6; p.y += (surf - 0.70 + 0.05 * sin(s.ph) - p.y) * ez(5, dt);
    if (s.t <= 0) {
      s.breath = 22 + R() * 26; s.upW = 0; s.mode = s.know >= 1 && s.seenT < 4 && s.seen && !s.seen.dead ? "eye" : s.legs > 0 ? "out" : "home"; s.t = 9;
      if (s.mode === "out" && s.ty !== -99) { s.legs++; nextLeg(a, s); }
      s.vy = -1; s.v = 1.2;                                                     // the head goes back and it sinks straight down
    }
  }
  // it has seen you and you are not after it: outside your reach, always facing you
  function eye(a, s, dt) {
    const p = a.pos, o = s.seen;
    s.t -= dt; s.breath -= dt * 0.6;
    if (!o || o.dead || s.seenT > 5 || s.t <= 0) { s.mode = "home"; return; }
    if (s.breath <= 0) { s.mode = "stand"; s.t = 3 + R() * 2; s.upW = 1; return; }
    const dx = p.x - o.pos.x, dz = p.z - o.pos.z, d = hyp(dx, dz) || 1, keep = 17 + 3 * s.warm, q = Math.atan2(dz, dx) + 0.35 * s.side;
    s.tx = o.pos.x + cos(q) * keep; s.tz = o.pos.z + sin(q) * keep;
    const far = hyp(s.tx - p.x, s.tz - p.z);
    if (far > 2.4) swim(a, s, s.tx, clamp(midY(o) + 0.6, -20, seaY(p.x, p.z) - 0.6), s.tz, d < keep ? 4.6 : 3.0, 3, dt);
    else { swim(a, s, o.pos.x, clamp(midY(o) + 0.6, -20, seaY(p.x, p.z) - 0.6), o.pos.z, 0.5, 2.6, dt); }
  }
  function home(a, s, dt) {
    a._ashore = false; s.archW = 0; s.rollW = 0;
    const p = a.pos; plan(p.x, p.z, _pl);
    const run = s.panic > 0, o = s.seen; let sp = run ? 6.3 + 2.9 * s.wind : 4.2; if (run) s.wind = max(0, s.wind - dt / 11);
    let q = Math.atan2(_pl.v / RV, _pl.u / RU);
    if (!run && s.breath <= 0) { s.mode = "stand"; s.t = 3; s.upW = 1; return; }
    s.breath -= dt * 0.5;
    world(cos(q) * RU * 0.95, sin(q) * RV * 0.95, _w);
    let tx = _w.x, tz = _w.z, turn = run ? 3.4 : 2.2;
    const dR = hyp(tx - p.x, tz - p.z);
    if (run && o && !o.dead && o.pos) {
      const LO = (o.swim ? o.swim.len * o.group.scale.x : 3) * 0.5, hx = cos(o.heading), hz = sin(o.heading), dx = p.x - o.pos.x, dz = p.z - o.pos.z, up = p.y - midY(o), on = (hx * dx + hz * dz) / max(0.5, hyp(dx, dz)), vO = speedOf(o);
      const mx = dx - hx * LO, mz = dz - hz * LO, m = hyp(mx, up, mz);            // from its mouth
      s.jinkT -= dt;
      /* THE TURN. A shark carries ten times the weight and needs three times the
         room. With the jaws a breath behind it the seal goes hard over and
         across, and while the shark is coming round it runs for the rock. Each
         one costs it wind: the fourth is not as sharp as the first. */
      if (s.jinkT <= 0 && !s.air && on > 0.35 && m < 0.9 + max(1, vO - s.v * cos(s.h - o.heading)) * 0.30) {
        const side = hx * dz - hz * dx; s.side = abs(side) > 0.8 ? Math.sign(side) : sin(s.h - o.heading) >= 0 ? 1 : -1;
        s.jh = o.heading + s.side * (1.5 + R() * 0.6); s.jk = 0.6; s.wind = max(0, s.wind - 0.12); s.jinkT = 0.5;
        if (M) for (let k = 0; k < 6; k++) M.put(p.x, p.y, p.z, R() - 0.5, R() * 0.8, R() - 0.5, 0.8 + R() * 0.5, 0.05 + R() * 0.06, 0.85, 0.95, 1, 0.6, BUB);
      }
      /* OFF THE NOSE. The water a shark pushes in front of it goes round its
         snout, and a seal that still has its wind lets it take it: it rolls
         right over off the pressure and the jaws shut beside it. */
      s.slipT -= dt;
      if (s.slipT <= 0 && !s.air && on > 0.4 && m < 1.0 + vO * 0.11) {
        s.slipT = 0.9;
        if (R() < 0.15 + 0.7 * s.wind) {
          s.side = sin(s.h - o.heading) >= 0 ? 1 : -1; s.push2 = 9.5;      // (the way it is already going across)
          s.pushH = o.heading + s.side * 1.75; s.spin = s.side * TAU; s.jh = o.heading + s.side * 2.0; s.jk = 0.6; s.wind = max(0, s.wind - 0.16);
          if (M) for (let k = 0; k < 9; k++) M.put(p.x, p.y, p.z, (R() - 0.5) * 3, R(), (R() - 0.5) * 3, 0.7 + R() * 0.6, 0.05 + R() * 0.08, 0.85, 0.95, 1, 0.65, BUB);
        }
      }
      if (s.jk > 0) { s.jk -= dt; if (on < -0.15) s.jk = 0; turn = 4.6 + 5 * s.wind; sp += 1.4; tx = p.x + cos(s.jh) * 8; tz = p.z + sin(s.jh) * 8; }
      else if (dR > 12) {
        // it is between me and home: round it, not through it
        const ax = tx - p.x, az = tz - p.z, along = -(dx * ax + dz * az) / (dR * dR);
        if (along > 0 && along < 1) { const off = abs(dx * az - dz * ax) / dR; if (off < 9) { const sd = (dx * az - dz * ax) >= 0 ? 1 : -1; tx += -az / dR * 14 * sd; tz += ax / dR * 14 * sd; } }
      }
      if ((s.jk > 0 || m < 3) && !s.air) { swim(a, s, tx, p.y + (up > 0.2 ? 0.9 : -1.8), tz, sp, turn, dt); }
      else porpoise(a, s, tx, tz, sp, turn, dt);
    } else porpoise(a, s, tx, tz, sp, turn, dt);
    // onto the rock: at a run it comes clean out of the water and lands on its chest
    plan(p.x, p.z, _pl);
    if (_pl.d < 1.42 && s.v > 1.4) {
      q = Math.atan2(_pl.v / RV, _pl.u / RU); const e = s.v > 4 ? 0.62 : 0.86;
      world(cos(q) * RU * e, sin(q) * RV * e, _w);
      s.hop = { t: 0, T: clamp(hyp(_w.x - p.x, _w.z - p.z) / max(3, s.v), 0.38, 0.8), x0: p.x, y0: p.y, z0: p.z, x1: _w.x, z1: _w.z, y1: rockY(_w.x, _w.z) + 0.2, up: s.v > 4 ? 0.75 : 0.25, h: Math.atan2(_w.z - p.z, _w.x - p.x), hard: s.v > 4 };
      s.mode = "hop"; s.air = false; splash(p.x, p.z, s.v > 4 ? 6 : 3, 70);
    }
  }
  // the shove off the nose, spent over a third of a second, and the roll that goes with it
  function thrown(a, s, dt) {
    const v = s.push2 * dt, p = a.pos, nx = p.x + cos(s.pushH) * v, nz = p.z + sin(s.pushH) * v; if (!blocked(nx, nz, p.y)) { p.x = nx; p.z = nz; }
    s.push2 *= 1 - ez(4.2, dt); if (s.push2 < 0.2) s.push2 = 0;
  }
  function hop(a, s, dt) {
    const J = s.hop, p = a.pos; J.t += dt; const k = min(1, J.t / J.T), y0 = p.y;
    p.x = J.x0 + (J.x1 - J.x0) * k; p.z = J.z0 + (J.z1 - J.z0) * k; p.y = J.y0 + (J.y1 - J.y0) * k + J.up * 4 * k * (1 - k);
    s.h += wrap(J.h - s.h) * ez(9, dt); s.w = 0; s.roll += (0 - s.roll) * ez(8, dt);
    s.pitch += (clamp(Math.atan2(p.y - y0, max(0.01, J.hard ? 5 * dt : 3 * dt)), -0.7, 0.9) - s.pitch) * ez(12, dt);
    s.archW = 0.7;
    if (M && R() < dt * 40) M.put(p.x, p.y, p.z, R() - 0.5, 0.4, R() - 0.5, 0.6, 0.07, 0.9, 0.95, 1, 0.8, DROP);
    if (k >= 1) { s.mode = "up"; s.v = 0; s.bed = -1; a._ashore = true; s.lift = 0; s.nose = 0; s.pitch -= J.hard ? 0.25 : 0; if (J.hard) { say("thud", p.x, p.z, { volume: 0.32 }); if (R() < 0.6) bark(a, 1.3); } s.panic = min(s.panic, 1.6); }
  }
  function bark(a, size) { if (CBZ.dogVoice) { try { CBZ.dogVoice(R() < 0.75 ? "bark" : "growl", a.pos.x, a.pos.z, size); } catch (e) {} } a._life.gape = 0.5; }

  /* THE BODY OVER ITS OWN STROKE. In the water the rig swims it (the hind
     flippers sweep, the fore ones trim). On stone the sweep stops and the same
     spine bends the other way: chest and tail up, the hump of a heave running
     down it, the neck turning to look. */
  const _e = new THREE.Euler();
  // the lower jaw hangs off the neck, so whatever turns the head has to turn it too
  function nod(rig, y, z) { const h = rig.chain[0].bone.rotation, m = rig.marine, j = m && m.bones[m.ix.jaw]; h.y += y; h.z += z; if (j) { j.rotation.y += y; j.rotation.z += z; } }
  function sealBody(a, s, dt) {
    const rig = a.swim; if (!rig || !rig.chain || a.group.visible === false) return;
    s.arch += (s.archW - s.arch) * ez(3.2, dt); s.lookY += (s.lookW - s.lookY) * ez(4.5, dt); s.up += (s.upW - s.up) * ez(3, dt);
    s.gape = max(0, (s.gape || 0) - dt * 1.3);
    const C = rig.chain, dry = a._ashore || s.mode === "hop", w = s.wet = (s.wet == null ? (dry ? 0 : 1) : s.wet) + ((dry ? 0 : 1) - (s.wet == null ? 0 : s.wet)) * ez(6, dt), ar = s.arch, hump = dry ? s.hump || 0 : 0, u = s.up;
    s.breatheP = (s.breatheP || 0) + dt * 1.5;
    const br = dry ? 0.012 * sin(s.breatheP) : 0;
    if (s.act === "yawn" && s.mode === "lie") { const t = clamp((2.1 - s.actT) / 2.1, 0, 1); s.gape = max(s.gape, sin(t * PI)); }
    if (s.act === "gape" && s.mode === "lie") s.gape = max(s.gape, 0.75);
    if (CBZ.swimJaw) CBZ.swimJaw(a, s.gape);                                    // (before the head is turned: it writes the head's lift)
    for (let k = 0; k < C.length; k++) {
      const b = C[k].bone, q = b.rotation;
      if (k === 0) { nod(rig, q.y * (w - 1) + s.lookY * 0.55 * (dry ? 1 : u), 0.34 * ar - 0.62 * u - 0.12 * hump); continue; }
      q.y *= w;
      if (k === 1) { q.z = 0.52 * ar - 0.55 * u - 0.22 * hump + br; q.y += s.lookY * 0.5 * (dry ? 1 : u); }
      else if (k === 2) q.z = 0;
      else q.z = -(k === C.length - 1 ? 0.30 : 0.10) * ar + hump * (k === 3 ? 0.42 : k === 4 ? 0.05 : -0.24) + 0.05 * u;
    }
    if (dry || u > 0.3) for (let k = 0; k < rig.pecs.length; k++) {
      const P = rig.pecs[k], sd = P.s; let f = 0.15, o = 0.2, y = 0;
      if (s.mode === "up" || s.mode === "down") { f = 0.75 * (s.push || 0) - 0.25; o = -0.35; }
      else if (s.act === "scratch" && sd === (s.side > 0 ? -1 : 1)) { f = 0.9 + 0.35 * sin(s.breatheP * 9); o = -0.9; }
      else if (u > 0.3) { f = 0.3 * sin(s.ph * 2); o = -0.7; y = 0.4; }
      P.bone.quaternion.setFromEuler(_e.set(-o * sd, y * sd, -f, "YXZ"));
    }
  }
  const SEALS = { lie: lie, up: crawl, down: crawl, out: out, stand: stand, eye: eye, home: home, hop: hop };
  CBZ.reefAnimals.seal.seaMind = function (a, dt) {
    const s = a._life; if (!s || !rock) return false;
    if (!(dt > 0)) return true; dt = min(dt, 0.05);
    sense(a, s, dt);
    s.panic = max(0, s.panic - dt); s.wary = max(0, s.wary - dt / 70); if (s.panic <= 0) s.wind = min(1, s.wind + dt / 14);
    if (s.spreadT > 0 && (s.spreadT -= dt) <= 0) { fright(a, s, s.seen || shark()); }
    if (a.hp < s.hp) { s.hp = a.hp; if (!a._ashore) { s.know = 1.6; fright(a, s, shark()); s.jinkT = 0; } if (CBZ.marineBleed) { try { CBZ.marineBleed(a, 0.8); } catch (e) {} } }
    if (s.panic > 0 && !a._ashore && s.mode !== "home" && s.mode !== "hop") s.mode = "home";
    if (s.mode !== "stand") s.upW = 0;
    SEALS[s.mode](a, s, dt);
    if (s.push2 > 0 && s.mode === "home") thrown(a, s, dt);
    if (s.spin) { const w = s.spin * ez(7, dt); s.spin -= w; if (abs(s.spin) < 0.03) s.spin = 0; }
    if (a._ashore) { if (s.turnTo != null && s.mode === "lie" && s.act !== "stare") { const d = wrap(s.turnTo - s.h); if (abs(d) > 0.12) { heave(a, s, dt, s.turnTo, 0.10); } else { s.turnTo = null; s.hump = 0; } } else if (s.mode === "lie") { s.hump = (s.hump || 0) * (1 - ez(5, dt)); } s.roll += ((s.rollW || 0) + (s.slope || 0) - s.roll) * ez(2.4, dt); }
    place(a, s, dt); sealBody(a, s, dt);
    return true;
  };
  CBZ.reefAnimals.seal.onHit = function (a) { if (a.hp <= 0) { COL.fear = 1; COL.taken++; for (const o of COL.list) if (o !== a && !o.dead) { o._life.wary = 1; if (!o._ashore && hyp(o.pos.x - a.pos.x, o.pos.z - a.pos.z) < 32) o._life.spreadT = 0.2 + R() * 0.6; } } };

  function colony(dt) {
    COL.fear = max(0, COL.fear - dt / 80);
    for (let i = COL.list.length - 1; i >= 0; i--) if (COL.list[i].dead || COL.list[i]._despawned) COL.list.splice(i, 1);
    // one of those awake keeps the watch, and it goes round
    if ((COL.watchT -= dt) <= 0) { COL.watchT = 12 + R() * 14; const L = COL.list.filter((o) => o._life.mode === "lie"); COL.watch = L.length ? L[(R() * L.length) | 0] : null; if (COL.watch) COL.watch._life.actT = 0; }
    if ((COL.barkT -= dt) <= 0) { COL.barkT = 5 + R() * 14; const L = COL.list.filter((o) => o._ashore && o._life.act !== "sleep"); if (L.length) bark(L[(R() * L.length) | 0], 1.25 + R() * 0.3); }
    // the rock fills up again from the open sea
    if (COL.list.length < WANT && (COL.arriveT -= dt) <= 0) {
      COL.arriveT = 22 + R() * 20;
      for (let k = 0; k < 6; k++) { const q = rock.a + (R() - 0.5) * 1.8, r = 85 + R() * 30, x = rock.x + cos(q) * r, z = rock.z + sin(q) * r; if (lens(x, z) > 60 && !blocked(x, z, seaY(x, z) - 1)) { newSeal(false, x, z, COL.list.length); break; } }
    }
  }

  // ============================================================
  //  THE STINGRAYS
  // ============================================================
  const RAYS = { list: [], n: PHONE ? 7 : 12, addT: 8 };
  const DEPTH = 0.062;                                   // how far under the sand its keel lies
  function flat(x, z) {                                  // sand a ray would have: water of two to thirteen metres, no rock in it
    const d = seaY(x, z) - ground(x, z), S = CBZ.sharkSeaScene;
    if (d < 1.7 || d > 13.5) return false;
    if (rock && plan(x, z, _pl).d < 2.8) return false;
    if (CBZ.sharkFloor && CBZ.sharkFloor.zoneAt) { const q = CBZ.sharkFloor.zoneAt(x, z); if (q === "reef" || q === "kelp") return false; }
    return !(S && S.blockedAt && S.blockedAt(x, z, 1.4));
  }
  function sandNear(x, z, r0, r1, o) {
    for (let k = 0; k < 26; k++) { const q = R() * TAU, r = r0 + R() * (r1 - r0), px = x + cos(q) * r, pz = z + sin(q) * r; if (flat(px, pz)) { o.x = px; o.z = pz; return true; } }
    return false;
  }
  function sandAnywhere(o) {
    const A = arena(), S = CBZ.sharkSeaScene;
    for (let k = 0; k < 40; k++) { const q = R() * TAU, r = S.waterlineAt(q) + 5 + R() * 13, px = A.center.x + cos(q) * r, pz = A.center.z + sin(q) * r; if (flat(px, pz)) { o.x = px; o.z = pz; return true; } }
    return false;
  }
  function newRay(x, z) {
    const a = CBZ.cityWildlifeSpawnAt(CBZ.reefAnimals.stingray, x, z); if (!a) return null;
    const s = a._life = { mode: "lie", h: R() * TAU, pitch: 0, roll: 0, v: 0, vy: 0, t: 30 + R() * 90, puff: R() * 3, ph: R() * TAU, w: 0, amp: 0, hz: 1, up: 0, tail: 0, tailW: 0, fear: 0, sT: R() * 0.12, seen: null, tx: 0, tz: 0, hp: a.hp, under: 1 };
    a.pos.x = x; a.pos.z = z; a.pos.y = ground(x, z) - DEPTH; a._ashore = true; a._life.py = a.pos.y;
    RAYS.list.push(a);
    return a;
  }
  // lying along the bottom, whatever way the bottom tilts
  function lieOn(a, s, k, dt) {
    const p = a.pos, e = 0.35, hx = cos(s.h), hz = sin(s.h), f = ground(p.x + hx * e, p.z + hz * e), b = ground(p.x - hx * e, p.z - hz * e), l = ground(p.x + hz * e, p.z - hx * e), r = ground(p.x - hz * e, p.z + hx * e);
    s.pitch += (Math.atan2(f - b, 2 * e) - s.pitch) * ez(k, dt); s.roll += (Math.atan2(l - r, 2 * e) - s.roll) * ez(k, dt);
  }
  function rayLift(a, s, by) {
    const p = a.pos, q = by && by.pos ? Math.atan2(p.z - by.pos.z, p.x - by.pos.x) + (R() - 0.5) * 0.9 : R() * TAU;
    s.mode = "burst"; s.t = 1.5 + R() * 0.7; s.h0 = q; s.v = 1.5; s.vy = 1.7; s.under = 0; a._ashore = false; s.tailW = 0;
    if (M) M.sand(p.x, ground(p.x, p.z) + 0.05, p.z, 46, 0.75, 1.0);
    say("splash", p.x, p.z, { volume: 0.12, rate: 0.6, y: p.y });
    if (!sandNear(p.x + cos(q) * 30, p.z + sin(q) * 30, 0, 16, _w)) { if (!sandNear(p.x, p.z, 14, 44, _w)) { _w.x = p.x; _w.z = p.z; } }
    s.tx = _w.x; s.tz = _w.z;
  }
  const RAYM = {
    lie: function (a, s, dt) {
      const p = a.pos; s.v = 0; s.amp = 0.03; s.hz = 0.4;
      lieOn(a, s, 8, dt); p.y += (ground(p.x, p.z) - DEPTH * s.under - p.y) * ez(8, dt);
      // the breath: drawn in behind the eyes, blown out under it, the sand stirring over both
      if ((s.puff -= dt) <= 0) { s.puff = 1.9 + R() * 1.3; s.up = 1; if (M && lens(p.x, p.z) < 34) for (let k = 0; k < 7; k++) M.put(p.x + cos(s.h) * (0.22 + R() * 0.08) + (R() - 0.5) * 0.14, ground(p.x, p.z) + 0.05, p.z + sin(s.h) * (0.22 + R() * 0.08) + (R() - 0.5) * 0.14, (R() - 0.5) * 0.12, 0.20 + R() * 0.22, (R() - 0.5) * 0.12, 1.1 + R() * 0.8, 0.10 + R() * 0.10, 0.62, 0.54, 0.40, 0.42, PUFF); }
      // a hammerhead finds it whatever it is under: for one of those it is there to be had
      a._ashore = true;
      if ((s.sT -= dt) <= 0) {
        s.sT = 0.12;
        for (let i = 0; i < hunters.length; i++) {
          const o = hunters[i]; if (o.dead) continue; const d = hyp(o.pos.x - p.x, o.pos.z - p.z, midY(o) - p.y), hammer = /hammer/.test(o.species.id);
          if (hammer && !o.ridden && d < 20) a._ashore = false;
          const L = o.swim ? o.swim.len * o.group.scale.x * 0.5 : 1.4, v = speedOf(o);
          // it trusts the sand till the push of water over it is a body coming down on it
          if (d - L < 0.5 + clamp((v - 2.2) * 0.42, 0, 3.6)) { s.fear += 0.12; if (s.fear > 0.22) { s.fear = 0; rayLift(a, s, o); return; } }
        }
        s.fear = max(0, s.fear - 0.03);
      }
      if ((s.t -= dt * (1 + 2 * night())) <= 0) { s.t = 40 + R() * 90; if (R() < 0.7 && !(hunters.some((o) => hyp(o.pos.x - p.x, o.pos.z - p.z) < 25))) { rayLift(a, s, null); s.mode = "cruise"; s.v = 0.6; } }
    },
    burst: function (a, s, dt) { s.t -= dt; s.amp = 0.62; s.hz = 3.1; fly(a, s, a.pos.x + cos(s.h0) * 6, a.pos.z + sin(s.h0) * 6, 6.9, 5.5, 1.5, dt); if (s.t <= 0) s.mode = "cruise"; },
    cruise: function (a, s, dt) {
      const p = a.pos, d = hyp(s.tx - p.x, s.tz - p.z);
      // the edge of the disc is the engine: a wave running back along it, faster as it hurries
      s.amp = 0.20 + 0.05 * s.v; s.hz = 0.9 + 0.35 * s.v;
      let near = null, nd = 9; for (let i = 0; i < hunters.length; i++) { const o = hunters[i]; const q = hyp(o.pos.x - p.x, o.pos.z - p.z, midY(o) - p.y); if (!o.dead && q < nd) { nd = q; near = o; } }
      if (near && nd < 6.5 && speedOf(near) > 2) { s.mode = "burst"; s.t = 1.1; s.h0 = Math.atan2(p.z - near.pos.z, p.x - near.pos.x) + (R() - 0.5); return; }
      fly(a, s, s.tx, s.tz, clamp(d * 0.5, 0.7, 2.6), 1.7, 0.5 + 0.03 * d, dt);
      if (d < 1.2) { s.mode = "bury"; s.t = 2.6; }
    },
    // down flat, and the whole rim beats the sand up until it falls back over it
    bury: function (a, s, dt) {
      const p = a.pos; s.t -= dt; s.v *= 1 - ez(4, dt); s.amp = s.t > 0.7 ? 0.34 : 0.05; s.hz = 5.2; s.w = 0;
      const down = s.t < 2.0; lieOn(a, s, 5, dt); s.under += ((down ? 1 : -1.2) - s.under) * ez(down ? 1.8 : 3, dt);
      p.y += (ground(p.x, p.z) - DEPTH * s.under - p.y) * ez(5, dt);
      if (M && down && s.t > 0.6 && R() < dt * 26) { const q = R() * TAU; M.sand(p.x + cos(q) * 0.5, ground(p.x, p.z) + 0.05, p.z + sin(q) * 0.5, 3, 0.35, 0.5); }
      if (s.t <= 0) { s.mode = "lie"; s.t = 45 + R() * 90; s.under = 1; }
    },
  };
  const PUFF = { drag: 1.1, fall: 0.03, grow: 2.2 };
  function fly(a, s, tx, tz, sp, turn, up, dt) {
    const p = a.pos; let want = Math.atan2(tz - p.z, tx - p.x); const S = CBZ.sharkSeaScene, look = 1.5 + s.v * 0.5, ax = p.x + cos(s.h) * look, az = p.z + sin(s.h) * look, d = seaY(ax, az) - floorAt(ax, az);
    if (d < 1.1 || (S && S.blockedAt && S.blockedAt(ax, az, 0.7))) { if (!(s.turnT > 0)) { s.side = R() < 0.5 ? 1 : -1; s.turnT = 1; } want = d < 1.1 ? Math.atan2(p.z - (arena().center.z), p.x - arena().center.x) : s.h + 1.6 * s.side; turn = max(turn, 3); }
    s.turnT = max(0, (s.turnT || 0) - dt);
    s.w += (clamp(wrap(want - s.h) * 3, -turn, turn) - s.w) * ez(7, dt); s.h += s.w * dt; s.v += (sp - s.v) * ez(sp > s.v ? 3.4 : 1.2, dt);
    p.x += cos(s.h) * s.v * dt; p.z += sin(s.h) * s.v * dt;
    const f = floorAt(p.x, p.z), y = clamp(f + up, f + 0.12, seaY(p.x, p.z) - 0.4);
    s.vy += (clamp((y - p.y) * 2.2, -3.5, 3.5) - s.vy) * ez(5, dt); p.y = max(f + 0.06, p.y + s.vy * dt);
    s.pitch += (clamp(Math.atan2(s.vy, max(1, s.v)), -0.7, 0.7) - s.pitch) * ez(5, dt); s.roll += (clamp(s.w * 0.34, -0.9, 0.9) - s.roll) * ez(4, dt);
  }
  function rayBody(a, s, dt) {
    const rig = a.swim, mb = rig && rig.marine; if (!mb || a.group.visible === false) return;
    s.ph += dt * TAU * s.hz; s.up = max(0, s.up - dt * 1.4); s.aS = (s.aS || 0) + (s.amp - (s.aS || 0)) * ez(7, dt); s.tail += (s.tailW - s.tail) * ez(s.tailW > s.tail ? 16 : 5, dt); if (s.tail > 0.92) s.tailW = 0;
    const B = mb.bones, ix = mb.ix, big = s.mode === "burst";
    for (let d = 0; d < 2; d++) { const sg = d ? -1 : 1, N = d ? WL : WR; for (let q = 0; q < 3; q++) { const b = B[ix[N[q]]]; if (b) b.rotation.set(-(s.aS * (big ? [0.62, 0.40, 0.34][q] : [0.20, 0.55, 0.95][q]) * sin(s.ph - q * (big ? 0.55 : 1.15)) - (s.mode === "lie" ? 0.02 : 0)) * sg, 0, 0); } }
    const C = rig.chain, lash = s.tail; for (let k = 3; k < C.length; k++) { C[k].bone.rotation.z = -(k === 3 ? 0.55 : k === 4 ? 0.85 : 0.75) * lash; if (s.mode === "lie") C[k].bone.rotation.y *= 0.15; }
    if (C[0]) C[0].bone.rotation.z += 0.05 * s.up;                               // the crown lifts with the breath
  }
  const WR = ["wR1", "wR2", "wR3"], WL = ["wL1", "wL2", "wL3"];
  CBZ.reefAnimals.stingray.seaMind = function (a, dt) {
    const s = a._life; if (!s) return false; if (!(dt > 0)) return true; dt = min(dt, 0.05);
    if (a.hp < s.hp) { s.hp = a.hp; if (s.mode === "lie" || s.mode === "bury") rayLift(a, s, shark()); else { s.mode = "burst"; s.t = 1.4; } }
    RAYM[s.mode](a, s, dt); place(a, s, dt); rayBody(a, s, dt);
    return true;
  };

  /* ---- THE SPINE -----------------------------------------------------------
     It strikes up and forward over its own back, so what decides it is where
     the mouth came from: over the tail it is in reach, over the head it is not.
     A sting hurts, the head jerks off it, and the spine breaks off in the lip.
     Old hammerheads carry fifty. */
  const barbs = []; let barbGeo = null, barbMat = null;
  CBZ.reefAnimals.stingray.onHit = function (a, dmg, by) {
    const s = a._life; if (!s || !by || !by.pos || by.dead || s.stung) return;
    const p = a.pos, q = Math.atan2(by.pos.z - p.z, by.pos.x - p.x), back = cos(wrap(q - s.h));            // -1: the shark came up behind it
    s.tailW = 1; s.tail = max(s.tail, 0.5);
    const odds = back < -0.2 ? 0.95 : back < 0.45 ? 0.45 : 0.06;
    if (R() > odds) return;
    s.stung = true;
    const hurt = max(2, Math.round((by.maxHp || 100) * (by.species.id === "hammerhead_shark" ? 0.03 : 0.08)));
    // a sting is never what kills you
    if (by.hp > hurt + 2 && CBZ.cityWildlifeHit) { try { CBZ.cityWildlifeHit(by, { x: p.x, z: p.z }, { damage: hurt, cause: "stung by a ray", by: a }); } catch (e) {} }
    if (by === shark()) { stingT = 0.55; if (CBZ.shake) CBZ.shake(0.3); say("hit", p.x, p.z, { volume: 0.3 }); }
    lodge(by);
  };
  let stingT = 0;
  function lodge(o) {
    const mb = o.group && o.group.userData && o.group.userData.marineBody; if (!mb || !mb.tpl || !CBZ.marineBodyKit) return;
    if (!barbGeo) { barbGeo = new THREE.ConeGeometry(0.011, 0.13, 5); barbGeo.translate(0, 0.045, 0); barbMat = new THREE.MeshLambertMaterial({ color: 0xcfc3a2 }); barbMat.name = "ray spine"; }
    const old = barbs.filter((b) => b.o === o); if (old.length >= 7) return;
    const spec = mb.tpl.spec, K = CBZ.marineBodyKit, sec = K.sectionAt(spec, K.makeProfile(spec), 0.035 + R() * 0.07), al = (R() < 0.5 ? -1 : 1) * (0.5 + R() * 1.0), P = K.ringPoint(sec, al), bone = mb.ix.head, bp = mb.tpl.bones[bone].p;
    const m = new THREE.Mesh(barbGeo, barbMat), k = 1 / (o.group.scale.x || 1);
    m.position.set(P[0] - bp[0], P[1] - bp[1], P[2] - bp[2]); m.scale.setScalar(k);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.35 + R() * 0.3, P[1] - sec.yc, P[2]).normalize());
    mb.bones[bone].add(m); barbs.push({ o: o, m: m });
  }

  // ============================================================
  //  WHAT THE SHARK FEELS UNDER THE SAND
  // ============================================================
  // (scent: modes/shark_scent.js puts here where the smell is strongest)
  const _nose = { x: 0, y: 0, z: 0 };
  let beatT = 0, leanY = 0, leanZ = 0; const FEEL = { ray: null, k: 0, d: 0, scent: { x: 0, y: 0, z: 0, k: 0 } };
  function feel(dt) {
    const S = shark(); FEEL.ray = null; FEEL.k = 0;
    if (!S || !S.swim) return;
    const N = CBZ.marineNoseWorld(S, _nose), nx = N.x, ny = N.y, nz = N.z, reach = S.species.id === "hammerhead_shark" ? 26 : 13;
    let bd = reach;
    for (let i = 0; i < RAYS.list.length; i++) { const a = RAYS.list[i]; if (a.dead || a._life.mode !== "lie") continue; const d = hyp(a.pos.x - nx, a.pos.y - ny, a.pos.z - nz); if (d < bd) { bd = d; FEEL.ray = a; } }
    let wy = 0, wz = 0;
    if (FEEL.ray) {
      const p = FEEL.ray.pos, q = wrap(Math.atan2(p.z - nz, p.x - nx) - S.heading), on = 0.55 + 0.45 * cos(q); FEEL.k = clamp((1 - bd / reach) * on * 1.25, 0, 1); FEEL.d = bd;
      wy = clamp(-q, -1, 1) * 0.30 * min(1, FEEL.k * 3); wz = clamp((p.y - ny) / max(2, bd), -1, 0.3) * 0.22 * min(1, FEEL.k * 3);
      if ((beatT -= dt) <= 0) { beatT = 1.15 - 0.75 * FEEL.k; if (CBZ.heartbeat) CBZ.heartbeat(0.05 + 0.75 * FEEL.k * FEEL.k); }
    }
    else if (FEEL.scent.k > 0) { const q = wrap(Math.atan2(FEEL.scent.z - nz, FEEL.scent.x - nx) - S.heading); if (abs(q) < 2.2) wy = clamp(-q, -1, 1) * 0.20 * FEEL.scent.k; }
    leanY += (wy - leanY) * ez(3.5, dt); leanZ += (wz - leanZ) * ez(3.5, dt);
    // the head is the instrument: it swings to what it feels (the rig writes these bones fresh every frame)
    const C = S.swim.chain; if (!C || !C[1]) return;
    if (stingT > 0) { stingT -= dt; const k = clamp(stingT / 0.55, 0, 1), w = sin(stingT * 38) * k; if (CBZ.swimJaw) CBZ.swimJaw(S, k); nod(S.swim, 0.34 * w, 0); C[1].bone.rotation.y -= 0.18 * w; }
    if (abs(leanY) > 0.004 || abs(leanZ) > 0.004) { C[1].bone.rotation.y += leanY * 0.45; nod(S.swim, leanY * 0.55, leanZ); }
  }

  /* AFTER DARK THE WATER BURNS WHERE IT IS STIRRED. Every body that swims hard
     leaves cold sparks off its nose, its fins and its tail, and that is how you
     see at night: your own strokes, and somebody else's, coming. */
  let glowT = 0;
  function burn(dt) {
    const k = (night() - 0.45) / 0.55; if (!M || k <= 0 || (glowT -= dt) > 0) return; glowT = PHONE ? 0.07 : 0.045;
    for (let i = 0; i < hunters.length; i++) {
      const o = hunters[i]; if (o.dead || !o.swim || !o.group || o.group.visible === false) continue;
      const v = speedOf(o), d = lens(o.pos.x, o.pos.z); if (v < 2.2 || d > 58) continue;
      const L = o.swim.len * o.group.scale.x, hx = cos(o.heading), hz = sin(o.heading), n = o.ridden ? 5 : d < 30 ? 2 : 1;
      const oy = midY(o); if (seaY(o.pos.x, o.pos.z) < oy - 0.2) continue;
      for (let q = 0; q < n; q++) {
        const w = R(), f = w < 0.5 ? -0.42 - R() * 0.08 : w < 0.8 ? 0.12 : 0.46, s = f > 0.4 ? (R() - 0.5) * 0.08 : f > 0 ? (R() < 0.5 ? -1 : 1) * 0.17 : (R() - 0.5) * 0.10, b = (0.35 + 0.65 * R()) * k * clamp(v / 7, 0.35, 1);
        M.put(o.pos.x + (hx * f - hz * s) * L, oy + (R() - 0.5) * (f < 0 ? 0.24 : 0.06) * L, o.pos.z + (hz * f + hx * s) * L, hx * v * 0.10 + (R() - 0.5) * 0.7, (R() - 0.5) * 0.7, hz * v * 0.10 + (R() - 0.5) * 0.7, 0.8 + R() * 1.5, 0.05 + 0.05 * R() + 0.012 * L, 0.18 * b, 0.85 * b, 0.95 * b, 0.95, GLOW);
      }
    }
  }
  const GLOW = { glow: 1, drag: 1.5, fall: 0, grow: 0.7 };

  // ============================================================
  //  ONE RUN'S WORTH OF THEM
  // ============================================================
  let match = -1, me = null;
  function clearAll() {
    me = null;
    for (const L of [COL.list, RAYS.list]) { for (const a of L) if (!a.dead && CBZ.cityWildlifeFree) { a._seizing = a._seizedBy = null; CBZ.cityWildlifeFree(a); } L.length = 0; }
    for (const b of barbs) if (b.m.parent) b.m.parent.remove(b.m); barbs.length = 0;
    hunters.length = 0; COL.fear = 0; COL.watch = null; COL.arriveT = 20; COL.taken = 0; stingT = 0; match = -1;
  }
  function begin() {
    clearAll(); match = Sm().match;
    for (let i = 0; i < WANT; i++) { const b = BEDS[i % BEDS.length]; world(b[0], b[1], _w); newSeal(true, _w.x, _w.z, i); }
    // two of them are out feeding when you arrive
    for (let i = 0; i < 2 && COL.list[i]; i++) COL.list[i]._life.t = 3 + i * 5 + R() * 4;
    // half the rays where you begin, so that the first sand you cross has one under it
    const S = Sm().shark; for (let i = 0; i < RAYS.n; i++) if ((i < RAYS.n / 2 && S && sandNear(S.pos.x, S.pos.z, 14, 70, _w)) || sandAnywhere(_w)) newRay(_w.x, _w.z);
  }
  // (after modes/shark_sim.js has stood the match up, @94, and before the frame is drawn)
  CBZ.onAlways(94.2, function (dt) {
    const S = Sm();
    if (g.mode !== "sharksim" || !S || g.state === "title") { if (match >= 0) clearAll(); return; }
    if (g.state !== "playing" || !S.on) return;
    if (!buildRock()) return;
    if (match !== S.match) begin();
    dt = !dt || dt > 0.5 ? 0.05 : min(dt, 0.1);
    listHunters(dt); colony(dt); feel(dt); burn(dt);
    for (let i = RAYS.list.length - 1; i >= 0; i--) if (RAYS.list[i].dead || RAYS.list[i]._despawned) RAYS.list.splice(i, 1);
    if (RAYS.list.length < RAYS.n && (RAYS.addT -= dt) <= 0) { RAYS.addT = 14 + R() * 12; if (sandAnywhere(_w) && lens(_w.x, _w.z) > 45) newRay(_w.x, _w.z); }
    // you grew out of the last body: the spines come with you. One that is gone takes its own with it
    if (S.shark !== me) { const n = barbs.filter((b) => b.o === me).length; for (let i = barbs.length - 1; i >= 0; i--) if (barbs[i].o === me) barbs.splice(i, 1); if (me && S.shark) for (let i = 0; i < n; i++) lodge(S.shark); me = S.shark; }
    for (let i = barbs.length - 1; i >= 0; i--) { const o = barbs[i].o; if (o !== me && (o._despawned || !o.group || !o.group.parent)) barbs.splice(i, 1); }
  });
  CBZ.sharkLife = {
    COL: COL, RAYS: RAYS, FEEL: FEEL, rockY: rockY, floorAt: floorAt, lodge: lodge, hunters: hunters, speedOf: speedOf, barbs: barbs,
    rock: function () { return rock; },
    read: function () { const m = {}, r = {}; for (const a of COL.list) m[a._life.mode] = (m[a._life.mode] || 0) + 1; for (const a of RAYS.list) r[a._life.mode] = (r[a._life.mode] || 0) + 1; return { seals: m, rays: r, fear: +COL.fear.toFixed(2), taken: COL.taken, feel: +FEEL.k.toFixed(2), barbs: barbs.length }; },
  };
})();
