/* ============================================================
   race/race_show.js — THE NIGHT ROUND THE RACE: before it, over it, after it.

     before   down the grid between the cars with their crews still at them;
              your window net goes up and the roof is slapped twice; the
              engines fire one after another from the front row back and
              everybody walks off. Any pedal, key or tap: straight to the lamps
     over it  the flagman with the flag that is really out; the stands: up for
              the start and a pass, hands on heads at a wreck, the wave when
              nothing is going on
     after    the finish again, slowly, off the television towers; the worst
              of the wrecks; the winner's burnout on the line; his car with
              him standing in the window and the crew on the hood, the cup,
              the paper, the fireworks, and forty thousand people going home

   It drives no car in the race. It has the camera when cam() says so. What is
   on the results card never waits for any of it.

   show.record(dt)   in the race: what the replays are made of
   show.pre(done)    start the before; done() when it is over
   show.skip()       cut it short
   show.home(place)  the player is home; show.after(winner) the card is up
   show.update(dt)   once a frame, after the cars were posed
   show.ghost(e)     the car to draw instead of e's, in a replay, or null
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const HALF = Math.PI / 2, G = 9.81;
  R.show = { build };

  /* o: { THREE, core, scene, camera, S, O, entries, liveries, venue, fx, sound(name,x,y,z,g), quality } */
  function build(o) {
    const THREE = o.THREE, core = o.core, cam = o.camera, S = o.S, O = o.O, PPL = R.people, venue = o.venue, fx = o.fx, D = core.DIMS, sound = o.sound || function () {}, low = o.quality === "low";
    const group = new THREE.Group(); group.name = "show"; o.scene.add(group);
    const _f = {}, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = {};
    const at = (s, u, y, out) => { s = core.wrapS(s); core.toWorld(s, u, null, _u); return (out || _v).set(_u.x, _u.y + y, _u.z); };      // (y above what is underfoot there)
    const hex = (c) => (typeof c === "string" ? parseInt(c.slice(1), 16) : c);
    let clock = 0;

    // ================================================================ sparks in the sky
    const MAX = low ? 520 : 1100, P = new Float32Array(MAX * 3), C = new Float32Array(MAX * 3), V = new Float32Array(MAX * 3), A0 = new Float32Array(MAX), L0 = new Float32Array(MAX), K = new Uint8Array(MAX), RGB = new Float32Array(MAX * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute("color", new THREE.BufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage));
    const dot = document.createElement("canvas"); dot.width = dot.height = 32; { const x = dot.getContext("2d"), q = x.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, "#fff"); q.addColorStop(0.3, "rgba(255,255,255,.7)"); q.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = q; x.fillRect(0, 0, 32, 32); }
    const sky = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2.6, map: new THREE.CanvasTexture(dot), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); sky.frustumCulled = false; sky.renderOrder = 22; sky.visible = false; group.add(sky);
    let cur = 0, lit = 0; const rockets = [];
    function spark(x, y, z, vx, vy, vz, life, r, g, b, kind) { const i = cur; cur = (cur + 1) % MAX; if (!K[i]) lit++; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; V[i * 3] = vx; V[i * 3 + 1] = vy; V[i * 3 + 2] = vz; A0[i] = 0; L0[i] = life; RGB[i * 3] = r; RGB[i * 3 + 1] = g; RGB[i * 3 + 2] = b; K[i] = kind || 1; }
    const HUES = [[1, 0.78, 0.3], [1, 0.3, 0.22], [0.4, 0.75, 1], [0.55, 1, 0.5], [1, 0.5, 0.95], [1, 1, 0.92]];
    function launch(x, z, h) { rockets.push({ x, y: 1, z, vx: (Math.random() - 0.5) * 5, vz: (Math.random() - 0.5) * 5, vy: Math.sqrt(2 * G * (h || 62 + Math.random() * 34)), t: 0, hue: HUES[(Math.random() * HUES.length) | 0], kind: Math.random() }); sound("lift", x, 2, z, 0.8); }
    function burst(q) {
      const n = low ? 46 : 96, v0 = 15 + Math.random() * 7, two = HUES[(Math.random() * HUES.length) | 0], ringed = q.kind < 0.22;
      for (let i = 0; i < n; i++) { const y = ringed ? (Math.random() - 0.5) * 0.1 : 1 - 2 * (i + 0.5) / n, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)), v = v0 * (0.92 + Math.random() * 0.16), c = q.kind > 0.6 && i % 3 === 0 ? two : q.hue; spark(q.x, q.y, q.z, Math.cos(a) * r * v, y * v + 2, Math.sin(a) * r * v, 1.5 + Math.random() * 0.9, c[0], c[1], c[2], q.kind > 0.75 ? 3 : 1); }
      sound("boom", q.x, q.y, q.z, 1);
    }
    function sparks(dt) {
      for (let i = rockets.length - 1; i >= 0; i--) { const q = rockets[i]; q.t += dt; q.vy -= G * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (Math.random() < dt * 60) spark(q.x, q.y, q.z, (Math.random() - 0.5) * 2, -3, (Math.random() - 0.5) * 2, 0.45, 1, 0.7, 0.35, 1); if (q.vy < 3) { burst(q); rockets.splice(i, 1); } }
      sky.visible = lit > 0; if (!lit) return;
      for (let i = 0; i < MAX; i++) {
        const k = K[i]; if (!k) continue; const j = i * 3; A0[i] += dt; const t = A0[i] / L0[i]; if (t >= 1) { K[i] = 0; lit--; C[j] = C[j + 1] = C[j + 2] = 0; P[j + 1] = -99; continue; }
        if (k !== 2) { const d = Math.max(0, 1 - 1.5 * dt); V[j] *= d; V[j + 1] = V[j + 1] * d - (k === 4 ? 8 : 3.6) * dt; V[j + 2] *= d; } P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
        let e = k === 2 ? 1 - t : (1 - t * t) * (t < 0.08 ? 1.6 : 1); if (k === 3 && t > 0.45) e *= Math.random() < 0.5 ? 0.15 : 1.5;                         // (these crackle)
        C[j] = RGB[j] * e; C[j + 1] = RGB[j + 1] * e; C[j + 2] = RGB[j + 2] * e;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }
    // ---- the paper: strips that turn as they fall
    const NC = low ? 110 : 240, paper = PPL.pool(new THREE.PlaneGeometry(0.075, 0.13), NC, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), group), CF = []; paper.mesh.visible = false; let blown = 0;
    function confetti(x, y, z, vx, vz, cols) { const n = NC >> 1; for (let i = 0; i < n; i++) { const k = blown++ % NC, a = Math.random() * 6.28, r = Math.random() * 2.4; CF[k] = { x, y, z, vx: vx * (0.6 + Math.random() * 0.8) + Math.cos(a) * r, vy: 7 + Math.random() * 5, vz: vz * (0.6 + Math.random() * 0.8) + Math.sin(a) * r, p: Math.random() * 9, w: 5 + Math.random() * 7, t: 0, g: 0 }; paper.color(k, cols[i % cols.length]); } paper.mesh.visible = true; sound("confetti", x, y, z, 1); }
    function papers(dt) {
      if (!paper.mesh.visible) return; let any = false;
      for (let k = 0; k < CF.length; k++) { const c = CF[k]; if (!c) continue; c.t += dt; if (c.t > 26) { CF[k] = null; paper.hide(k); continue; } any = true; if (c.g) continue; const d = Math.max(0, 1 - 2.1 * dt); c.vx *= d; c.vz *= d; c.vy = Math.max(-1.15, c.vy * d - 5 * dt); c.p += c.w * dt; c.x += (c.vx + Math.sin(c.p * 0.6) * 0.5) * dt; c.z += (c.vz + Math.cos(c.p * 0.5) * 0.5) * dt; c.y += c.vy * dt; if (c.y < c.fy) { c.y = c.fy; c.g = 1; }
        if (c.fy == null) { const n = core.nearest(c.x, c.z, null, _u); c.fy = Math.max(0, core.surfaceY(n.s, n.u)) + 0.045; }
        if (c.g) paper.set(k, c.x, c.y, c.z, 0, 1, 0, Math.cos(c.p), 0, Math.sin(c.p)); else paper.set(k, c.x, c.y, c.z, Math.cos(c.p), Math.sin(c.p * 1.3), Math.sin(c.p), Math.sin(c.p * 0.7), 0.6, Math.cos(c.p)); }
      paper.flush(); if (!any) paper.mesh.visible = false;
    }

    // ================================================================ the flagman
    const FL = { man: null, t: 0, flag: "", mv: 0, tip: new THREE.Vector3(), last: new THREE.Vector3(), tr: new THREE.Vector3(1, 0, 0), black: 0 }, FI = 9, FJ = 5, cloth = new THREE.PlaneGeometry(1, 1, FI - 1, FJ - 1), stand = venue.flagstand;
    const flagMat = new THREE.MeshLambertMaterial({ map: venue.flagTexture || null, side: THREE.DoubleSide, emissive: 0x2a2a2a }), bcv = document.createElement("canvas"); bcv.width = 128; bcv.height = 96; const blackTex = new THREE.CanvasTexture(bcv), blackMat = new THREE.MeshLambertMaterial({ map: blackTex, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(cloth, flagMat); flag.frustumCulled = false; flag.name = "flag in hand"; group.add(flag); const staff = PPL.pool(PPL.geo("staff", (me, c) => PPL.cyl(me, [0, 0, -0.12], [0, 0, 0.98], 0.013, 0.011, c(0xd9c08a), 6)), 1, null, group);
    if (venue.flagTexture) { const uv = cloth.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (venue.flagTexture.repeat.x === 1 ? 0.25 : 1)); }
    function flagman(dt, near) {
      if (!stand) return; const f = core.frame(0, _f), face = Math.atan2(-f.tx - f.nx * 0.55, -f.tz - f.nz * 0.55), M = FL.man;
      const blk = FL.black > 0, now = blk ? "black" : S.phase === "idle" ? "" : S.flag, fresh = now !== FL.flag; if (fresh) { FL.flag = now; FL.t = 0; } FL.t += dt; const vis = near && !!now; flag.visible = vis; staff.mesh.visible = vis; if (FL.black > 0) FL.black -= dt;
      flag.material = blk ? blackMat : flagMat; if (M) M.vis = near; if (!near) { if (M) { M.g.visible = false; } return; }
      // green, white and the checker are waved, the yellow for as long as it is news; the black one is held out to one man
      const wave = now === "checker" ? 1 : now === "green" ? (FL.t < 5 ? 1 : 0) : now === "white" ? (FL.t < 7 ? 0.9 : 0.25) : now === "yellow" ? (FL.t < 7 ? 0.85 : 0) : 0; FL.mv += (wave - FL.mv) * Math.min(1, 5 * dt); FL.ph = (FL.ph || 0) + dt * (5.4 + 1.6 * FL.mv);
      const a = Math.sin(FL.ph), b = Math.sin(FL.ph * 2), w = FL.mv, rest = now === "green" && w < 0.1 || !now; const hx = lerp(rest ? -0.3 : -0.34, -0.12 + 0.36 * a, w), hy = lerp(rest ? 0.92 : 1.42, 1.38 + 0.14 * b, w), hz = lerp(rest ? 0.12 : 0.5, 0.56, w);
      const px = lerp(rest ? 0.1 : -0.35, 0.85 * a, w), py = lerp(rest ? -0.75 : 0.5, 0.55 + 0.35 * b, w), pz = lerp(rest ? 0.4 : 0.8, 0.75, w), c = Math.cos(face), s = Math.sin(face), X = stand.x, Y = stand.y, Z = stand.z;
      const H = _w.set(X + c * hx + s * hz, Y + hy, Z - s * hx + c * hz), l = Math.hypot(px, py, pz), dx = (c * px + s * pz) / l, dy = py / l, dz = (-s * px + c * pz) / l; staff.set(0, H.x, H.y, H.z, dx, dy, dz, 0, 1, 0.01); staff.flush();
      if (M) { M.x = X; M.y = Y; M.z = Z; M.yaw = face; M.lean = 0.16 + 0.12 * w; M.twist = 0.25 * a * w; M.nod = 0.22; M.turn = 0.5 * Math.sin(clock * 0.7); M.reach("r", H.x, H.y, H.z, s * 0.2, 0.75, c * 0.2, dx, dy, dz, "grip"); M.reach("l", 0.3, 1.02, 0.42, 0, 0.95, 0.1, 0, 0, 1, "plant", true); M.step(dt); }
      // the cloth: held along the staff, trailing what the staff did
      const tip = FL.tip.set(H.x + dx * 0.96, H.y + dy * 0.96, H.z + dz * 0.96); if (!FL.on) { FL.on = true; FL.last.copy(tip); } const vx = (tip.x - FL.last.x) / Math.max(dt, 0.004), vy = (tip.y - FL.last.y) / Math.max(dt, 0.004), vz = (tip.z - FL.last.z) / Math.max(dt, 0.004); FL.last.copy(tip);
      const tr = FL.tr, air = 0.9; _v.set(-vx * 0.35 + f.nx * -0.4 * air + f.tx * 0.5, -vy * 0.3 - 0.75, -vz * 0.35 + f.nz * -0.4 * air + f.tz * 0.5).normalize(); tr.lerp(_v, Math.min(1, 9 * dt)).normalize();
      const nx = dy * tr.z - dz * tr.y, ny = dz * tr.x - dx * tr.z, nz = dx * tr.y - dy * tr.x, E = cloth.attributes.position.array, amp = 0.05 + 0.09 * w;
      for (let j = 0, k = 0; j < FJ; j++) for (let i = 0; i < FI; i++, k += 3) { const u = i / (FI - 1), v = j / (FJ - 1), q = Math.sin(u * 5.6 - clock * 11 + v * 1.1) * amp * u * 2; E[k] = tip.x - dx * v * 0.66 + tr.x * u * 0.92 + nx * q; E[k + 1] = tip.y - dy * v * 0.66 + tr.y * u * 0.92 + ny * q - u * u * 0.1; E[k + 2] = tip.z - dz * v * 0.66 + tr.z * u * 0.92 + nz * q; }
      cloth.attributes.position.needsUpdate = true; cloth.computeVertexNormals();
    }
    function blackFlag(number) { const x = bcv.getContext("2d"); x.fillStyle = "#101114"; x.fillRect(0, 0, 128, 96); x.fillStyle = "#fff"; x.font = "900 60px 'Arial Black', Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(number), 64, 50); blackTex.needsUpdate = true; FL.black = 1e9; }

    // ================================================================ forty thousand
    const ST = { wave: -1, wreck: null, leave: 0 }; let lull = 0, wreckT = 0, waves = 0;
    function stands(dt) {
      const quiet = S.phase === "race" && S.excite < 0.3 && !A; lull = quiet ? lull + dt : 0;
      if (ST.wave >= 0) { ST.wave += dt * 3.9; if (ST.wave > 32 * 2 + 2 || S.excite > 0.75) ST.wave = -1; else ST.wave = ST.wave; }
      else if (lull > (O && O.state !== "green" ? 9 : 24) && waves < 3) { ST.wave = Math.random() * 30; waves++; lull = -30; }
      if (wreckT > 0) { wreckT -= dt; if (wreckT <= 0) ST.wreck = null; }
      if (A && A.t > 5) ST.leave += dt;
      const V_ = ST.out || (ST.out = {}); V_.wave = ST.wave < 0 ? -1 : ST.wave % 32; V_.wreck = ST.wreck; V_.leave = ST.leave; return V_;
    }
    const noise = () => clamp((A ? 0.8 * Math.exp(-A.t / 26) + (A.roar || 0) : 0.12 + S.excite * 0.95 + (ST.wave >= 0 ? 0.25 : 0) + (B ? 0.25 : 0)) * (1 - Math.min(0.9, ST.leave / 55)), 0, 1.4);

    // ================================================================ the tape
    const HZ = 30, N = S.entries.length, F = 13, PK = ["splitter", "frontCover", "spoiler", "rearCover"], LEN = HZ * 12, tape = new Float32Array(LEN * N * F), times = new Float64Array(LEN); let head = 0, acc = 0, rec = 0, tNow = 0; const clips = [], wants = []; let worst = 0;
    function record(dt) {
      tNow += dt; acc += dt; for (let i = wants.length - 1; i >= 0; i--) if (tNow >= wants[i].t1) cut(wants.splice(i, 1)[0]);
      if (acc < 1 / HZ) return; acc = Math.min(acc - 1 / HZ, 1 / HZ); times[head] = tNow; let k = head * N * F;
      for (const e of S.entries) { const c = e.car, w = c.wheels; tape[k] = c.pos.x; tape[k + 1] = c.pos.y; tape[k + 2] = c.pos.z; tape[k + 3] = c.yaw; tape[k + 4] = c.pitch || 0; tape[k + 5] = c.roll || 0; tape[k + 6] = c.speed; tape[k + 7] = w[2].spin || 0; tape[k + 8] = w[0].steer || 0; tape[k + 9] = Math.max(w[2].slip || 0, w[3].slip || 0); tape[k + 10] = e.gone ? -1 : c.fx.sparks || 0; tape[k + 11] = c.hitSeq; let q = 0; for (let i = 3; i >= 0; i--) q = q * 3 + c.parts[PK[i]]; tape[k + 12] = q; k += F; }
      head = (head + 1) % LEN; rec = Math.min(rec + 1, LEN);
    }
    // from `back` seconds ago to `on` from now, kept, about car e
    function keep(kind, e, back, on, weight, speed) { if (kind === "wreck") { if (weight <= worst) return; worst = weight; for (let i = wants.length - 1; i >= 0; i--) if (wants[i].kind === "wreck") wants.splice(i, 1); } else if (clips.some((c) => c.kind === kind) || wants.some((c) => c.kind === kind)) return; wants.push({ kind, e, t0: tNow - back, t1: tNow + on, mid: tNow, speed }); }
    function cut(w) {
      const idx = []; for (let q = 0; q < rec; q++) { const i = (head - rec + q + LEN) % LEN; if (times[i] >= w.t0 && times[i] <= w.t1) idx.push(i); } if (idx.length < 20) return;
      const d = new Float32Array(idx.length * N * F); idx.forEach((i, q) => d.set(tape.subarray(i * N * F, (i + 1) * N * F), q * N * F)); const c = { kind: w.kind, e: w.e, n: idx.length, d, speed: w.speed, mid: (w.mid - times[idx[0]]) }; const j = clips.findIndex((x) => x.kind === w.kind); if (j >= 0) clips[j] = c; else clips.push(c);
    }
    /* the car on the tape: his own car in everything that is not on it. The knocks
       it had taken by then are, so the metal bends again when they come round
       (race_car.js puts her straight when the count goes back). */
    const ghosts = S.entries.map(() => ({ pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, speed: 0, steer: 0, away: false, hitSeq: 0, parts: {}, wheels: [0, 1, 2, 3].map(() => ({ spin: 0, steer: 0, compress: 0, slip: 0, brakeHeat: 0 })), fx: { sparks: 0, backfire: 0, impact: null, smoke: 0 } }));
    function lend(g, c) { if (Object.getPrototypeOf(g) === c) return; Object.setPrototypeOf(g, c); Object.setPrototypeOf(g.fx, c.fx); g.wheels.forEach((w, i) => Object.setPrototypeOf(w, c.wheels[i])); }
    let play = null;                                                                       // { c, t }
    function roll(dt) {
      if (!play) return; const c = play.c; play.t += dt * play.v; const q = clamp(play.t * HZ, 0, c.n - 1.001), i = q | 0, u = q - i;
      S.entries.forEach((e, k) => { const g = ghosts[k], a = (i * N + k) * F, b = a + N * F, d = c.d; lend(g, e.car); g.hitSeq = d[a + 11]; for (let q = 0, n = d[a + 12]; q < 4; q++, n = n / 3 | 0) g.parts[PK[q]] = n % 3; g.away = d[a + 10] < 0; g.pos.x = lerp(d[a], d[b], u); g.pos.y = lerp(d[a + 1], d[b + 1], u); g.pos.z = lerp(d[a + 2], d[b + 2], u); g.vel.x = (d[b] - d[a]) * HZ * play.v; g.vel.z = (d[b + 2] - d[a + 2]) * HZ * play.v; g.yaw = d[a + 3] + wrap(d[b + 3] - d[a + 3]) * u; g.pitch = lerp(d[a + 4], d[b + 4], u); g.roll = lerp(d[a + 5], d[b + 5], u); g.speed = lerp(d[a + 6], d[b + 6], u); const sp = d[a + 7] + wrap(d[b + 7] - d[a + 7]) * u; for (let w = 0; w < 4; w++) { const W = g.wheels[w]; W.spin = sp; W.steer = w < 2 ? d[a + 8] : 0; W.slip = w > 1 ? d[a + 9] : d[a + 9] * 0.4; } g.fx.sparks = Math.max(0, d[a + 10]); });
      if (play.t * HZ >= c.n - 1) play.over = true;
    }

    // ================================================================ the television towers
    const TV = venue.anchors.filter((a) => /^tv_/.test(a.name)), tv = { a: null, t: 0, look: new THREE.Vector3(), fov: 30 };
    function tower(x, y, z, dt, wide) {                                                      // the tower that sees it best, held a while, following
      tv.t += dt; const score = (a) => Math.hypot(a.x - x, a.z - z); let b = tv.a;
      if (!b || tv.t > 3.4) for (const a of TV) if (!b || score(a) < score(b) - (b === tv.a ? 26 : 0)) b = a; const snap = b !== tv.a; if (snap) { tv.a = b; tv.t = 0; }
      const k = snap ? 1 : 1 - Math.exp(-dt * 7); tv.look.x += (x - tv.look.x) * k; tv.look.y += (y + 0.6 - tv.look.y) * k; tv.look.z += (z - tv.look.z) * k; cam.position.set(b.x, b.y, b.z); const d = Math.max(20, score(b)); shot(tv.look.x, tv.look.y, tv.look.z, clamp(2 * Math.atan((wide || 10) / d) * 57.3, 7, 50), snap ? 99 : 3, dt);
    }
    function shot(x, y, z, fov, rate, dt) { cam.up.set(0, 1, 0); cam.lookAt(x, y, z); const f = cam.fov + (fov - cam.fov) * Math.min(1, (rate || 99) * (dt || 1)); if (Math.abs(f - cam.fov) > 0.02) { cam.fov = f; cam.updateProjectionMatrix(); } }
    const eye = (s, u, y) => { at(s, u, y, _v); cam.position.copy(_v); };

    // ================================================================ before
    const crowd = PPL.crowd("race grid", 72), CG = CBZ.crowdGPU; let B = null, grid = [], first = true; const looks = [];
    function look(e, k) { const q = looks[e.i] || (looks[e.i] = []); if (!q[k]) { const L = o.liveries[e.i], b = hex(L.base), SK = [0xf1c9a5, 0xc68642, 0x8d5524, 0xe0a878]; q[k] = { look: CG.look({ build: k === 2 && e.i % 2 ? "f" : "m", skin: SK[(e.i + k) % 4], shirt: b, sleeve: b, pants: 0x1d2026, shoes: 0x16181c, hair: 0x2a1d16 }), gear: CG.gearCode({ hatKind: 1, hat: hex(L.accent) }) }; } return q[k]; }
    const carP = (c, x, z, out) => { const a = Math.cos(c.yaw), s = Math.sin(c.yaw); out.x = c.pos.x + a * x + s * z; out.z = c.pos.z - s * x + a * z; return out; };
    const gy = (x, z, hint) => { const n = core.nearest(x, z, hint, _u); return Math.max(0, core.surfaceY(n.s, Math.min(n.u, D.WALL_U))) + (n.u < D.APRON_IN ? 0.035 : 0.01); };
    function people() {                                                                        // who is on the grid with them
      grid.length = 0; if (!crowd || !CG) return;
      for (const e of S.entries) for (let k = 0; k < 4; k++) {
        const c = e.car, m = PPL.stand(), sd = e === S.me ? -1 : k & 1 ? -1 : 1, z = [0.2, -0.9, 1.7, -2.0][k]; if (e === S.me && k === 0) continue; carP(c, sd * (1.45 + 0.12 * k), z, _v); m.put(_v.x, 0, _v.z, c.yaw - sd * HALF + (k === 2 ? 0.6 : 0)); m.y = gy(m.x, m.z, c.s); m.e = e; m.k = k; m.act = ["talk", "waitFolded", "waitHip", "talk"][(k + e.i) & 3]; m.seed = ((e.i * 5 + k * 3) % 11) / 11; m.go = 2.6 + m.seed * 1.6 + (k & 1) * 0.3; m.step_ = 0; m.sp = 1.5 + m.seed * 0.7;
        const n = core.nearest(m.x, m.z, c.s, {}); m.s = n.s; m.u = n.u; m.gs = c.s - 3.95 + (m.seed - 0.5) * 0.8; m.home = D.APRON_IN - 1.55 - (m.seed * 5 % 1) * 0.5; grid.push(m);
      }
    }
    function walkers(dt, t) {                                                                  // behind the car, across between the rows, to the wall, and turn round to watch
      if (!grid.length) return; crowd.begin(); const f = _f;
      for (const m of grid) {
        if (t > m.go) { let ts, tu; if (m.step_ === 0) { ts = m.gs; tu = m.u; } else { ts = m.gs + (m.seed - 0.5) * 3; tu = m.home; } core.toWorld(ts, tu, 0, _u); const there = PPL.go(m, _u.x, _u.z, dt, { v: m.step_ ? m.sp * 1.25 : m.sp, face: m.step_ ? HALF - Math.PI + 0 * f.yaw + facing(ts) : null }); if (there) { if (m.step_ === 0) m.step_ = 1; else m.act = m.seed < 0.4 ? "waitFolded" : m.seed < 0.7 ? "waitHip" : "fist"; } m.y = gy(m.x, m.z, m.s); }
        m.step(dt); const q = look(m.e, m.k & 3); crowd.add(m, q.look, q.gear, m.act, m.seed);
      }
      crowd.end(cam);
    }
    const facing = (s) => { core.frame(core.wrapS(s), _f); return Math.atan2(_f.nx, _f.nz) + HALF; };
    let hand = null;                                                                           // the one man at your window
    function preRace(done) {
      B = { t: 0, done, fired: 0, net: 0, short: !first }; first = false; if (B.short) B.t = 4.7; people(); for (const m of grid) if (B.short) { m.go = 0; } for (const e of S.entries) e.car.off = true; const me = S.me; if (me && me.visual && !B.short) me.visual.setDriver(true, 1); if (hand && me) { const c = me.car; carP(c, 1.56, -0.32, _v); hand.put(_v.x, gy(_v.x, _v.z, c.s), _v.z, c.yaw - HALF); hand.vis = true; hand.step_ = 0; }
      return true;
    }
    function skip() { if (B && (B.short || B.t > 0.35)) endPre(); }
    function endPre() { const d = B.done; const me = S.me; if (me && me.visual) me.visual.setDriver(true); for (const e of S.entries) e.car.off = false; for (const m of grid) m.go = Math.min(m.go, 0); B = null; if (hand) hand.goT = 0; if (d) d(); }
    const jig = new Float32Array(N);
    function before(dt) {
      const t = (B.t += dt), me = S.me, c = me.car, order = S.entries.slice().sort((a, b) => a.startSlot - b.startSlot);
      // one after another, from the front row back; yours when it is your turn
      while (B.fired < N && t > 5.0 + B.fired * 0.21) { const e = order[B.fired++], q = e.car; jig[e.i] = 1; q.off = false; sound("starter", q.pos.x, q.pos.y + 0.4, q.pos.z, e === me ? 1.4 : 1); if (fx) { const a = carP(q, -1.05, -0.68, {}); for (let k = 0; k < 7; k++) fx.smoke(a.x, q.pos.y + 0.22, a.z, -Math.cos(q.yaw) * 2, Math.sin(q.yaw) * 2, 0.4, 0.62); for (let k = 0; k < 5; k++) fx.flame(a.x, q.pos.y + 0.21, a.z, -Math.cos(q.yaw) * 4, Math.sin(q.yaw) * 4); } }
      if (t < 2.4) { const k = smooth(t / 2.4) * 0.35 + t / 2.4 * 0.65; eye(lerp(4, -25, k), lerp(0.35, -0.2, k), lerp(0.95, 1.35, k)); at(lerp(4, -25, k) - 14, 0.1, 0.95, _w); shot(_w.x, _w.y, _w.z, 58); }
      else if (t < 4.9) { const k = (t - 2.4) / 2.5; carP(c, lerp(3.9, 3.0, k), lerp(1.9, 0.9, smooth(k)), _v); cam.position.set(_v.x, c.pos.y + lerp(1.75, 1.4, k), _v.z); carP(c, 0.75, -0.4, _w); shot(_w.x, c.pos.y + 1.08, _w.z, 44); }
      else { const k = clamp((t - 4.9) / 3.4, 0, 1), q = smooth(k); eye(lerp(9, 16, q), lerp(-6.4, -8.4, q), lerp(1.0, 6.2, q)); at(lerp(-8, -20, q), 0.6, 0.8, _w); shot(_w.x, _w.y, _w.z, lerp(48, 54, q)); }
      if (!B.short) window_(dt, t, c); else if (hand) hand.vis = false;
      if (t > 8.4) endPre();
    }
    function window_(dt, t, c) {                                                                 // a hand on his shoulder, the net up and home, two slaps on the roof
      const down = 1 - clamp((t - 3.0) / 0.75, 0, 1), a = 2.13 - 2.5 * down * down * (3 - 2 * down), me = S.me;      // (race_cabin.js: his net, on its hinge along the sill)
      if (me.visual) me.visual.setDriver(true, down);
      if (!hand) return; const m = hand; m.kneel = m.squat = m.lean = m.twist = m.nod = m.turn = 0;
      if (t < 4.75) {
        m.yaw = c.yaw - HALF; m.lean = 0.56; carP(c, 0.7, -0.6, _w); m.reach("r", _w.x, c.pos.y + 1.26, _w.z, 0, 1, 0, Math.sin(m.yaw), 0, Math.cos(m.yaw), "plant");
        if (t < 2.95) { carP(c, 0.48, -0.42 + 0.02 * Math.sin(t * 5), _w); m.reach("l", _w.x, c.pos.y + 0.98 + (t > 2.5 ? 0.04 * Math.abs(Math.sin(t * 14)) : 0), _w.z, 0, 0.9, 0, Math.sin(m.yaw), -0.2, Math.cos(m.yaw), "plant"); }
        else if (t < 4.0) { carP(c, 0.848 + 0.32 * Math.cos(a), -0.36, _w); m.reach("l", _w.x, c.pos.y + 0.90 + 0.32 * Math.sin(a), _w.z, Math.cos(c.yaw), 0.3, -Math.sin(c.yaw), 0, 0.8, 0.4, "grip"); m.nod = 0.2; }      // his hand goes up with the bar of it
        else { const h = Math.abs(Math.sin((t - 4.0) * 8.4)); carP(c, 0.42, -0.2, _w); m.lean = 0.3; m.reach("l", _w.x, c.pos.y + 1.31 + 0.24 * h * (t < 4.75 ? 1 : 0), _w.z, 0, 1, 0, Math.sin(m.yaw), 0, Math.cos(m.yaw), "plant"); const sl = ((t - 4.0) * 8.4 / Math.PI) | 0; if (sl > (m.sl || 0)) { m.sl = sl; sound("tire", _w.x, c.pos.y + 1.3, _w.z, 0.8); } }
      }
    }
    function handOff(dt) {                                                                         // and he walks off with the others
      const m = hand; if (!m || !m.vis || B && (B.t < 4.75 || B.short) || !S.me) return; m.goT = (m.goT || 0) + dt; m.lean = m.squat = m.nod = m.twist = 0; if (m.way == null) { const n = core.nearest(m.x, m.z, null, {}); m.way = 0; m.s = core.ds(0, n.s); m.u = n.u; }
      core.toWorld(core.wrapS(m.way ? m.s - 5 : m.s - 3.6), m.way ? D.APRON_IN - 1.3 : m.u, 0, _u); if (PPL.go(m, _u.x, _u.z, dt, { v: 2.6, face: m.way ? facing(m.s) - HALF : null })) m.way = 1; m.y = gy(m.x, m.z, null); if (m.goT > 14) { m.vis = false; m.g.visible = false; m.way = null; m.goT = 0; m.sl = 0; }
    }

    // ================================================================ after
    let A = null, lane = null;
    function home(place) { if (place === 1) { for (let k = 0; k < 4; k++) setTimeout(() => sky && launch((Math.random() - 0.5) * 160, -10 + (Math.random() - 0.5) * 50), 500 + k * 620); } }
    function after(winner) {
      if (A) return; A = { t: 0, w: winner, st: "", q: clips.slice().sort((a, b) => (a.kind === "wreck") - (b.kind === "wreck")), roar: 0, fw: 0, own: false }; ST.wave = -1; next();
    }
    function next() {
      play = null; const c = A.q.shift(); if (c) { A.st = "tape"; play = { c, t: 0, v: c.speed || 0.5, over: false }; tv.a = null; return; }
      if (S.phase !== "done") { A.st = "field"; tv.a = null; return; }                                        // the last of them are still coming home
      if (!A.burnt && A.w && !A.w.out && !A.w.gone) { A.st = "burn"; A.burnt = true; A.bt = 0; park(A.w, -6, -1.6, 0); return; }
      A.st = "lane"; victory();
    }
    // his car, taken off the race's hands and stood where the show wants it
    function park(e, s, u, turn) { const c = e.car, f = core.frame(core.wrapS(s), {}); e.gone = true; at(s, u, 0, _v); c.pos.x = _v.x; c.pos.y = _v.y; c.pos.z = _v.z; c.s = core.wrapS(s); c.u = u; c.yaw = f.yaw + turn; c.vel.x = c.vel.z = 0; c.speed = 0; c.yawRate = 0; c.pitch = c.roll = 0; c.fx.sparks = 0; c.fx.smoke = 0; for (const w of c.wheels) { w.slip = 0; w.steer = 0; } }
    function burnout(dt) {                                                                          // round and round on the line in his own smoke
      const c = A.w.car, x0 = c.pos.x, z0 = c.pos.z, t = (A.bt += dt), f = core.frame(0, _f), k = smooth(t / 0.8) * (1 - smooth((t - 6.2) / 0.7)), om = 2.9 * k; c.yaw += om * dt; const a = c.yaw, R0 = 2.4; at(-4 + t * 0.7, -2.2, 0, _v);
      c.pos.x = _v.x + Math.cos(a) * R0 * k * 0.6; c.pos.z = _v.z - Math.sin(a) * R0 * k * 0.6; const n = core.nearest(c.pos.x, c.pos.z, c.s, _u); c.s = n.s; c.u = n.u; c.pos.y = core.surfaceY(n.s, n.u); const tg = Math.tan(f.bank || 0); c.pitch = Math.atan((f.nx * Math.sin(a) + f.nz * Math.cos(a)) * tg); c.roll = Math.atan((f.nx * Math.cos(a) - f.nz * Math.sin(a)) * tg);
      c.speed = 6 * k; c.vel.x = (c.pos.x - x0) / dt; c.vel.z = (c.pos.z - z0) / dt; for (let i = 0; i < 4; i++) { const w = c.wheels[i]; w.slip = i > 1 ? 1.1 * k : 0; w.steer = i < 2 ? 0.5 * k : 0; w.spin += (i > 1 ? 70 : 7) * k * dt; } c.rpm = 1500 + 7600 * k; c.throttle = k; A.roar = 0.5 * k;
      const q = 0.35 + t * 0.1; eye(-4 + Math.cos(q) * 11, -2 - Math.sin(q) * 9.5, 1.3 + t * 0.12); shot(c.pos.x * 0.6 + tv.look.x * 0.4, c.pos.y + 0.9, c.pos.z * 0.6 + tv.look.z * 0.4, 46); tv.look.set(c.pos.x, 0, c.pos.z); if (t > 7.1) { c.throttle = 0; next(); }
    }

    // ---- victory lane ---------------------------------------------------------------------------------
    /* the car on the apron before the front stand, turned so that his window
       looks across the track at the people. He comes up through it, stands on
       the sill with his arms up, gets down for the cup and lifts it. */
    const VS = 26, VU = -11.6;
    const RISE = [
      [0, { x: 0.36, y: 0.6, z: -0.36, yaw: -1.1, lean: -0.75, tl: 1.3, sl: 1.3, h: 1 }], [0.6, { x: 0.82, y: 0.93, z: -0.34, yaw: -1.57, lean: -0.9, tl: 1.5, sl: 1.45, h: 1 }], [1.0, { x: 0.92, y: 0.98, z: -0.34, yaw: -1.57, lean: 0, tl: 1.5, sl: 1.45, h: 1 }],
      [1.5, { x: 0.93, y: 1.12, z: -0.34, yaw: -1.0, lean: 0.35, tl: 1.7, sl: 1.9, h: 1 }], [2.1, { x: 0.86, y: 1.5, z: -0.34, yaw: 0.6, lean: 0.35, tl: 0.7, sl: 0.9, h: 0.6 }], [2.6, { x: 0.84, y: 1.84, z: -0.34, yaw: 1.57, lean: 0, tl: 0, sl: 0.05, h: 0 }],
    ];
    const DOWN = [[0, { x: 0.84, y: 1.84, z: -0.34, lean: 0, tl: 0, sl: 0.05 }], [0.3, { x: 0.92, y: 1.62, z: -0.34, lean: 0.4, tl: 0.8, sl: 1.1 }], [0.62, { x: 1.34, y: 1.32, z: -0.34, lean: 0.25, tl: 0.6, sl: 0.6 }], [0.9, { x: 1.5, y: 0.7, z: -0.34, lean: 0.5, tl: 0.8, sl: 1.15 }], [1.25, { x: 1.55, y: 0.92, z: -0.34, lean: 0.05, tl: 0, sl: 0.05 }]];
    function victory() {
      const e = A.w, L = o.liveries[e.i], b = hex(L.base), a = hex(L.accent), c = e.car; park(e, VS, VU, Math.PI + 0.28); core.frame(c.s, _f); e.visual.setDriver(true);
      lane = { t: 0, e, c, b, a, d: null, crew: [], off: null, cup: null, press: [], cols: [L.base, L.accent, "#ffffff", "#e6bf4a"], fw: 0.4, n: 0, orbit: 0 }; const mk = (u, n, build) => PPL.man({ role: "worker", variant: n, parent: group, uniform: u, build });
      const jobs = [() => { lane.d = mk({ legs: b, torso: b, arms: b, collar: a, shoes: 0x16181c, belt: a, cap: a, capKind: "race" }, 80 + e.i); if (lane.d) lane.lid = PPL.helmet(lane.d, a, b); }];
      for (let k = 0; k < 4; k++) jobs.push(() => { const m = mk({ legs: k === 3 ? 0x1d2026 : b, torso: b, arms: b, collar: a, shoes: 0x16181c, belt: 0x16181c, cap: a, capKind: "ballcap" }, 40 + k, k === 2 ? "f" : undefined); if (m) { lane.crew.push(m); m.k = k; const p = [[3.4, -6.5], [-2.2, -7.5], [5.2, -5.5], [4.4, 6.5]][k]; carP(c, p[0], p[1], _v); m.put(_v.x, gy(_v.x, _v.z, c.s), _v.z, c.yaw); } });
      jobs.push(() => { const m = lane.off = mk({ legs: 0x23252a, torso: 0x7a1d22, arms: 0x7a1d22, collar: 0xf2f2ee, shoes: 0x16181c, cap: 0x7a1d22, capKind: "ballcap" }, 95); if (m) { carP(c, 6.8, 4.2, _v); m.put(_v.x, gy(_v.x, _v.z, c.s), _v.z, c.yaw - 2.2); } });
      lane.cup = new THREE.Mesh(PPL.prop.trophy(), PPL.propMat()); lane.cup.visible = false; group.add(lane.cup); lane.jobs = jobs;
      if (CG && crowd) for (let k = 0; k < 9; k++) { const m = PPL.stand(), q = 0.15 + k / 8 * 1.25 - 0.3, r = 6.4 + (k % 3) * 0.7; carP(c, Math.cos(q) * r, Math.sin(q) * r - 0.6, _v); m.put(_v.x, gy(_v.x, _v.z, c.s), _v.z, Math.atan2(c.pos.x - _v.x, c.pos.z - _v.z)); m.act = k % 2 ? "film" : "phone"; m.seed = k / 9; m.lk = CG.look({ build: k % 3 === 1 ? "f" : "m", skin: [0xf1c9a5, 0x8d5524, 0xc68642][k % 3], shirt: [0x3a4656, 0x8a8f98, 0x5a3d2e, 0x2f4d3a][k % 4], pants: 0x2a3446, hair: 0x2a1d16 }); lane.press.push(m); }
      grid.length = 0; if (crowd) crowd.begin(), crowd.end(cam);
    }
    const _b = new THREE.Vector3(), key = {};
    function fist(m, side, x, y, z) { m.reach(side, x, y, z, 0, 0, -1, 0, 1, 0, "fist", true); }
    function celebrate(dt) {
      const Q = lane, c = Q.c, t = (Q.t += dt), yaw = c.yaw; if (Q.jobs.length && (Q.jt = (Q.jt || 0) - dt) <= 0) { Q.jobs.shift()(); Q.jt = 0.05; if (!Q.jobs.length) Q.t = 0; }
      if (Q.jobs.length) Q.t = Math.min(Q.t, 0.01);
      // the camera goes round in front of him, slowly, and never stops
      const ph = 0.28 + 0.62 * Math.sin(clock * 0.09), rr = lerp(7.2, 5.2, smooth(t / 9)); carP(c, Math.cos(ph) * rr, Math.sin(ph) * rr - 0.2, _b); cam.position.set(_b.x, gy(_b.x, _b.z, c.s) + 1.55 + 0.35 * Math.sin(clock * 0.13), _b.z); carP(c, 0.7, -0.1, _b); shot(_b.x, c.pos.y + lerp(1.55, 1.35, smooth((t - 6) / 3)), _b.z, 47);
      const d = Q.d, hip = d ? PPL.hip(d) : 0.92;
      if (d && t > 0.02) {
        if (!Q.out) { Q.out = true; Q.e.car.off = true; Q.e.visual.setDriver(false); } d.lean = d.twist = d.nod = d.turn = d.squat = d.kneel = 0; d.still = false; const pose = (k) => { carP(c, k.x, k.z, _b); d.x = _b.x; d.z = _b.z; d.y = c.pos.y + k.y - hip; d.lean = k.lean; d.still = true; if (k.tl > 0.03) for (const q of ["l", "r"]) d.leg(q, k.tl, 0.08, k.sl); };
        if (t < 2.6) { const k = PPL.keys(RISE, t, key); pose(k); d.yaw = yaw + k.yaw; if (k.h > 0.5) for (const q of [1, -1]) { carP(c, 0.58, -0.34 + q * 0.3, _b); d.reach(Math.cos(k.yaw + HALF) * q > 0 ? "l" : "r", _b.x, c.pos.y + 1.28, _b.z, 0, 1, 0, Math.sin(yaw - HALF), 0, Math.cos(yaw - HALF), "plant"); } }
        else if (t < 7.2) { // up on the sill: both fists, then the helmet off, then that in the air
          pose(RISE[5][1]); d.yaw = yaw + HALF; const j = 0.5 + 0.5 * Math.sin(t * 7); d.lean = -0.06; d.nod = -0.12; d.twist = 0.18 * Math.sin(t * 1.7);
          if (t < 4.3) { fist(d, "l", 0.34, 1.86 + 0.12 * j, 0.1); fist(d, "r", -0.34, 1.98 - 0.12 * j, 0.1); } else if (t < 5.3) { const k = (t - 4.3), y = k < 0.45 ? 1.56 : lerp(1.56, 1.98, smooth((k - 0.45) / 0.3)); for (const q of [1, -1]) d.reach(q > 0 ? "l" : "r", q * 0.17, y, 0.1, q, 0, 0, 0, 0.8, 0.5, "plant", true); if (k > 0.45) d.hat(false); Q.lp = [0, y + 0.06, 0.06]; } else { fist(d, "r", -0.36, 1.9 + 0.14 * j, 0.08); d.reach("l", 0.3, 1.94 + 0.05 * j, 0.1, 0.9, 0.1, 0, 0, 1, 0.1, "grip", true); Q.lp = [0.32, 2.1 + 0.05 * j, 0.12]; }
        } else if (t < 8.45) { pose(PPL.keys(DOWN, t - 7.2, key)); d.yaw = yaw + HALF; d.reach("l", 0.3, 0.9, 0.1, 0.9, 0.1, 0, 0, -1, 0.15, "grip", true); Q.lp = [0.33, 0.74, 0.12]; }
        else {
          if (!Q.lidOff) { Q.lidOff = true; carP(c, 0.36, -0.9, _b); Q.lidAt = { x: _b.x, y: c.pos.y + 1.42, z: _b.z }; }                    // on the roof of it
          const O_ = Q.off, got = Q.got; d.y = gy(d.x, d.z, c.s); const w = O_ ? Math.atan2(O_.x - d.x, O_.z - d.z) : yaw + HALF, aim = got && t - got > 1.2 ? yaw + HALF + 0.25 * Math.sin(t * 0.5) : w; d.yaw += clamp(wrap(aim - d.yaw), -3 * dt, 3 * dt);
          if (!got) { if (O_ && Q.near) { const k = smooth(Q.reach); d.lean = 0.16 * k; for (const q of [1, -1]) d.reach(q > 0 ? "l" : "r", q * 0.15, lerp(1.0, 1.22, k), lerp(0.25, 0.46, k), q, 0, 0, 0, 0.3, 1, "grip", true); } }
          else { const g = t - got, cyc = (g - 1.4) % 7, up = g < 1.4 ? 0 : cyc < 4.6 ? smooth(cyc / 0.6) : 1 - smooth((cyc - 4.6) / 0.6), b = Math.sin(t * 6) * 0.05 * up; d.lean = -0.08 * up; d.nod = lerp(0.3, -0.2, up); const y = lerp(1.12, 1.86, up) + b, z = lerp(0.42, 0.12, up); for (const q of [1, -1]) d.reach(q > 0 ? "l" : "r", q * 0.15, y, z, q, 0, 0, 0, 0.6, 0.6, "grip", true); Q.cupAt = [d, 0, y - 0.36, z]; if (g > 1.6 && !Q.blown) { Q.blown = true; for (const s of [1, -1]) { carP(c, 4.2, s * 5.4, _b); confetti(_b.x, c.pos.y + 0.6, _b.z, (d.x - _b.x) * 1.5, (d.z - _b.z) * 1.5, Q.cols); } for (let k = 0; k < 5; k++) Q.vol = 5; A.roar = 0.55; } }
        }
        d.step(dt); const L = Q.lid; if (L) { L.visible = !d.hatOn; if (Q.lidAt) { L.position.set(Q.lidAt.x, Q.lidAt.y, Q.lidAt.z); L.rotation.set(0, yaw + 1, 0); } else if (Q.lp) { PPL.world(d, Q.lp[0], Q.lp[1], Q.lp[2], _b); L.position.copy(_b); L.rotation.set(0, d.yaw, 0); } }
      }
      for (const m of Q.crew) party(m, Q, t, dt);
      const m = Q.off, cup = Q.cup; if (m) {                                                                       // the man in the blazer, and the cup
        m.lean = m.twist = m.nod = m.squat = 0; const had = Q.got; if (t < 6.4) { cup.visible = true; } else if (d) { const a = Math.atan2(m.x - d.x, m.z - d.z), r = had && t - had > 0.7 ? 1.7 : 0.92, tx = 1.55 + (t > 8.4 ? 0 : 0); carP(c, tx, -0.34, _b); const gx = _b.x, gz = _b.z; carP(c, 6.8, 4.2, _b); const q = had ? a : Math.atan2(_b.x - gx, _b.z - gz); const there = PPL.go(m, gx + Math.sin(q) * r, gz + Math.cos(q) * r, dt, { v: 1.45, face: Math.atan2(gx - m.x, gz - m.z) }); if (there && t > 8.6 && !had) { Q.near = true; Q.reach = Math.min(1, (Q.reach || 0) + dt / 0.6); if (Q.reach >= 1) { Q.rt = (Q.rt || 0) + dt; if (Q.rt > 0.45) { Q.got = t; sound("clap", m.x, m.y + 1.2, m.z, 1); } } } }
        m.y = gy(m.x, m.z, c.s); if (!Q.got) { const k = smooth(Q.reach || 0); m.lean = 0.12 * k; for (const q of [1, -1]) m.reach(q > 0 ? "l" : "r", q * 0.09, lerp(0.98, 1.02, k), lerp(0.36, 0.52, k), q, 0, 0, 0, 0.2, 1, "grip", true); Q.cupAt = [m, 0, lerp(0.86, 0.9, k), lerp(0.36, 0.54, k)]; } else { const w = Math.sin(t * 15); for (const q of [1, -1]) m.reach(q > 0 ? "l" : "r", q * (0.05 + 0.06 * Math.max(0, w)), 1.22, 0.42, q, 0, 0, 0, 0.7, 0.7, "plant", true); } m.step(dt); if (Q.cupAt) { PPL.world(Q.cupAt[0], Q.cupAt[1], Q.cupAt[2], Q.cupAt[3], _b); cup.position.copy(_b); cup.rotation.y = Q.cupAt[0].yaw; cup.visible = true; }
      }
      if (crowd) { crowd.begin(); for (const p of Q.press) { p.step(dt); crowd.add(p, p.lk, 0, p.act, p.seed); if (Math.random() < dt * (Q.got && t - Q.got < 5 ? 0.9 : 0.25)) { PPL.world(p, 0, 1.5, 0.4, _b); spark(_b.x, _b.y, _b.z, 0, 0, 0, 0.09, 1, 1, 1, 2); sound("camera", _b.x, _b.y, _b.z, 0.8); } } crowd.end(cam); }
      Q.fw -= dt; if (Q.fw < 0) { const big = Q.vol > 0; if (big) Q.vol--; Q.fw = big ? 0.3 : t < 20 ? 0.9 + Math.random() * 1.1 : 3 + Math.random() * 4; if (t < 70) { const f = core.frame(c.s, _f); launch(c.pos.x + f.nx * (62 + Math.random() * 26) + f.tx * (Math.random() - 0.5) * 120, c.pos.z + f.nz * (62 + Math.random() * 26) + f.tz * (Math.random() - 0.5) * 120, 58 + Math.random() * 26); } }
      A.roar = Math.max(0.12, (A.roar || 0) - dt * 0.03);
    }
    /* the four of them: one up on the hood, one up on the deck, one with a
       bottle, one who cannot stop hitting the roof */
    function party(m, Q, t, dt) {
      const c = Q.c, k = m.k, top = k === 0 ? [0.12, 1.35, 0.86] : k === 1 ? [-0.1, -1.95, 0.93] : null; m.lean = m.twist = m.nod = m.turn = m.squat = m.tuck = 0; m.still = false; const beat = t * (5.6 + k * 0.5) + k * 1.7, j = Math.abs(Math.sin(beat));
      if (top) {
        const foot = k === 0 ? [0.2, 3.0] : [1.5, -2.2]; carP(c, foot[0], foot[1], _b);
        if (m.up == null) { const blk = Q.blk || (Q.blk = [{ x: c.pos.x, z: c.pos.z, yaw: c.yaw, hw: 1.0, hl: 2.5 }]), w = PPL.way(m, _b.x, _b.z, blk, _u); if (PPL.go(m, w.x, w.z, dt, { v: 4.6 }) && w.x === _b.x && w.z === _b.z) { m.up = 0; m.x0 = m.x; m.z0 = m.z; m.y0 = m.y; } m.y = gy(m.x, m.z, c.s); }
        else if (m.up < 1) { m.up = Math.min(1, m.up + dt / 0.62); const u = m.up; carP(c, top[0], top[1], _b); m.x = lerp(m.x0, _b.x, smooth(u)); m.z = lerp(m.z0, _b.z, smooth(u)); m.y = lerp(m.y0, c.pos.y + top[2], u) + Math.sin(u * Math.PI) * 0.45; m.still = true; m.tuck = Math.sin(u * Math.PI); m.lean = 0.3; if (u >= 1) { m.t0 = t; sound("tire", m.x, m.y, m.z, 0.9); } }
        else { carP(c, top[0], top[1], _b); m.x = _b.x; m.z = _b.z; m.still = true; const hop = t - m.t0 < 14 || Math.sin(t * 0.4 + k) > 0.3 ? j : 0; m.y = c.pos.y + top[2] + 0.2 * hop * hop; m.squat = 0.3 * (1 - hop) * (hop > 0 ? 1 : 0); m.yaw += clamp(wrap(c.yaw + HALF + 0.5 * Math.sin(t * 0.3 + k) - m.yaw), -3 * dt, 3 * dt); fist(m, "l", 0.33, 1.72 + 0.26 * j, 0.1); fist(m, "r", -0.33, 1.72 + 0.26 * (k ? 1 - j : j), 0.12); m.nod = -0.15; }
      } else {
        const p = k === 2 ? [2.35, -1.55] : [1.42, 0.95]; carP(c, p[0], p[1], _b); const blk = Q.blk || (Q.blk = [{ x: c.pos.x, z: c.pos.z, yaw: c.yaw, hw: 1.0, hl: 2.5 }]), w = PPL.way(m, _b.x, _b.z, blk, _u), d = Q.d; const there = PPL.go(m, w.x, w.z, dt, { v: 4.4, face: d ? Math.atan2(d.x - m.x, d.z - m.z) : c.yaw }) && w.x === _b.x; m.y = gy(m.x, m.z, c.s);
        if (there && k === 2) {                                                                          // thumb on it, shake it, let it go
          const cyc = t % 9, on = t > 4 && t < 24 && cyc > 2; if (!Q.pop && on) { Q.pop = true; sound("pop", m.x, m.y + 1.3, m.z, 1); } if (!on) Q.pop = false; const sh = t > 2.5 && !on ? Math.sin(t * 24) * 0.05 : 0; m.lean = on ? 0.12 : 0.05; m.reach("r", -0.05, 1.2 + sh, 0.42, 0, 0, -1, 0.2, 1, 0.3, "grip", true); m.reach("l", 0.05, 1.36 + sh, 0.44, 0.6, 0.4, 0, -0.6, 0.6, 0.2, "grip", true); PPL.world(m, 0, 1.42, 0.47, _b); if (on && Math.random() < dt * 70) { const a = m.yaw + (Math.random() - 0.5) * 0.35, v = 4 + Math.random() * 2; spark(_b.x, _b.y, _b.z, Math.sin(a) * v, 3 + Math.random() * 1.6, Math.cos(a) * v, 0.7, 0.42, 0.46, 0.5, 4); }
          Q.bottle = Q.bottle || (() => { const b = new THREE.Mesh(PPL.prop.bottle(), PPL.propMat()); group.add(b); return b; })(); PPL.world(m, -0.02, 1.14 + sh, 0.44, _b); Q.bottle.position.copy(_b); Q.bottle.rotation.set(0.35, m.yaw, 0); Q.bottle.visible = true;
        } else if (there) { if (t < 7) { m.lean = 0.2; carP(c, 0.55, 0.2, _b); m.reach("l", _b.x, c.pos.y + 1.27 + 0.2 * j, _b.z, 0, 1, 0, Math.sin(m.yaw), 0, Math.cos(m.yaw), "plant"); const b = Math.floor(beat / Math.PI); if (b !== m.b) { m.b = b; sound("tire", m.x, m.y + 1.2, m.z, 0.35); } fist(m, "r", -0.3, 1.8 + 0.1 * j, 0.1); } else { fist(m, "l", 0.32, 1.7 + 0.24 * j, 0.1); fist(m, "r", -0.32, 1.7 + 0.24 * j, 0.1); m.y += 0.1 * j * j; } }
      }
      m.step(dt);
    }

    // ================================================================ a car that is out of it: stay with him
    function wreckCam(e, dt) {
      const c = e.car, q = clock * 0.12 + 0.6; carP(c, 5.6 * Math.cos(q) + 1.2, 5.6 * Math.sin(q), _v); const n = core.nearest(_v.x, _v.z, c.s, _u); if (n.u > D.WALL_U - 0.8) { core.frame(n.s, _f); const d = n.u - D.WALL_U + 0.8; _v.x -= _f.nx * d; _v.z -= _f.nz * d; } _v.y = Math.max(gy(_v.x, _v.z, c.s) + 1.5, c.pos.y + 1.7); cam.position.lerp(_v, W.on ? 1 - Math.exp(-dt * 2) : 1); W.on = true; carP(c, 0.8, -0.2, _w); shot(_w.x, c.pos.y + 0.95, _w.z, 52, 2, dt);
    }
    const W = { on: false };

    // ================================================================ every frame
    function update(dt) {
      clock += dt; const near = !!stand && Math.hypot(cam.position.x - stand.x, cam.position.z - stand.z) < 170;
      if (dt > 0) {
        for (const e of S.entries) if (jig[e.i] > 0 && e.visual) { jig[e.i] = Math.max(0, jig[e.i] - dt * 0.7); e.visual.group.rotation.z += Math.sin(clock * 74 + e.i) * 0.011 * jig[e.i]; e.visual.group.position.y += Math.sin(clock * 61 + e.i) * 0.004 * jig[e.i]; }
        handOff(dt); if (hand && hand.vis) hand.step(dt);
        if (!lane) { if (S.phase === "race" && S.raceT > 9 && grid.length) { grid.length = 0; if (crowd) { crowd.begin(); crowd.end(cam); } } else if (grid.length) walkers(dt, B ? B.t : 99); }
        papers(dt);
      }
      flagman(dt, near); sparks(dt);
    }
    /* does the show have the camera? moves it and says so */
    function camera(dt) {
      if (B) { before(dt); return true; }
      if (!A) return false; A.t += dt;
      if (A.st === "tape") {
        const c = play.c, g = ghosts[c.e.i], line = c.kind === "finish" && play.t > c.mid - 0.55; if (line) { eye(5.5, -7.4, 1.0); at(-3.5, 0.6, 0.9, _w); shot(lerp(_w.x, g.pos.x, 0.35), _w.y, lerp(_w.z, g.pos.z, 0.35), 50); play.v = 0.3; } else tower(g.pos.x, g.pos.y, g.pos.z, dt, c.kind === "wreck" ? 8 : 11); if (play.over) next(); }
      else if (A.st === "field") { const e = S.entries.find((q) => !q.finishT && !q.out && !q.gone) || A.w; tower(e.car.pos.x, e.car.pos.y, e.car.pos.z, dt, 14); if (S.phase === "done") next(); }
      else if (A.st === "burn") burnout(dt); else if (A.st === "lane") celebrate(dt);
      return true;
    }
    const ghost = (e) => (play && A && A.st === "tape" ? ghosts[e.i] : null);
    // a body at a time, so that no frame carries them all
    if (stand) setTimeout(() => { FL.man = PPL.man({ role: "worker", variant: 71, parent: group, uniform: { legs: 0x1d2026, torso: 0xf2f2ee, arms: 0xf2f2ee, collar: 0x1d2026, shoes: 0x16181c, cap: 0xd8231c, capKind: "ballcap" } }); }, 90);
    if (S.me) setTimeout(() => { const L = o.liveries[S.me.i]; hand = PPL.man({ role: "worker", variant: 47, parent: group, uniform: { legs: 0x1d2026, torso: hex(L.base), arms: hex(L.base), collar: hex(L.accent), shoes: 0x16181c, cap: hex(L.accent), capKind: "ballcap" } }); if (hand) { hand.vis = false; hand.g.visible = false; } }, 160);

    function reset() {
      if (lane) { if (lane.e.visual) lane.e.visual.setDriver(true); for (const m of lane.crew.concat([lane.d, lane.off])) if (m) m.away(); if (lane.lid) lane.lid.parent.remove(lane.lid); if (lane.cup) group.remove(lane.cup); if (lane.bottle) group.remove(lane.bottle); lane = null; }
      A = null; B = null; play = null; W.on = false; clips.length = 0; wants.length = 0; worst = 0; rec = 0; head = 0; ST.wave = -1; ST.wreck = null; ST.leave = 0; lull = 0; waves = 0; wreckT = 0; FL.black = 0; grid.length = 0; if (crowd) { crowd.begin(); crowd.end(cam); } if (hand) { hand.vis = false; hand.g.visible = false; hand.way = null; hand.goT = 0; hand.sl = 0; }
      for (let k = 0; k < CF.length; k++) if (CF[k]) { CF[k] = null; paper.hide(k); } paper.flush(); paper.mesh.visible = false; if (venue.comeBack) venue.comeBack();
    }
    return {
      update, camera, record, keep, ghost, pre: preRace, skip, home, after, reset, stands, noise, wreckCam, blackFlag, noBlack() { FL.black = 0; }, roll, launch,
      wreck(s, x, z) { ST.wreck = { s, x, z }; wreckT = 9; }, get busy() { return !!(B || A); }, get before() { return !!B; }, get state() { return { A, B, lane, play }; }, wreckOff() { W.on = false; },
    };
  }
})();
