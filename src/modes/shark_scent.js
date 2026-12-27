/* ============================================================
   modes/shark_scent.js: WHAT IS IN THE WATER BESIDES WATER, in Shark Sim.

   SCENT. Blood and oil do not hang round a body in a ball: they run off down
   the current in threads. When something bleeds or rots within reach, threads
   of it hang in the water ahead of your nose, thin where the smell is old and
   thick near where it comes from. They bend with the current and they always
   lead there. The head leans to them. Nothing is written and nothing glows.

   THE WHALE. Some minutes into a run a dead humpback comes drifting in off the
   deep, belly up, blown tight with gas, with the gulls over it. It is thirty
   tonnes of food for whoever holds it: you can feed on it too, a mouthful and
   a hole at a time, the wild sharks come up its scent from the whole bay, and
   so do the orcas. When the good of it is gone it lets its gas go and sinks.

   THE PECKING ORDER. Two sharks of a size do not start with their teeth. They
   swim side by side, backs hunched, pectorals hung straight down, the whole
   body swinging too slowly and too wide, and gape at each other, till one of
   them turns away. Hold your line and a smaller or a hurt one breaks off and
   keeps out of your way after; one that thinks it is the better shark comes in
   and opens your side. Turn away and the water, and the whale, are his.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkScent) return;
  const g = CBZ.game, PHONE = !!CBZ.isMobileDevice;
  const PI = Math.PI, TAU = PI * 2, sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot, R = Math.random;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - TAU * Math.round(a / TAU);
  const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), ez = (k, dt) => 1 - Math.exp(-k * dt);
  const seaY = (x, z) => (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8);
  const arena = () => CBZ.surv && CBZ.surv.arena, ground = (x, z) => { const A = arena(); return A ? A.groundHeightAt(x, z) : -40; };
  const Sm = () => CBZ.sharkSim;
  const lenOf = (a) => (a.swim ? a.swim.len : 3) * (a.group.scale.x || 1);
  const midY = (a) => a.pos.y + (CBZ.marineAxisUp ? CBZ.marineAxisUp(a) : 0);                 // the height its body is at (its pos is under it)
  let T = 0;

  // ============================================================
  //  THE WHALE
  // ============================================================
  const W = { a: null, at: 95 + R() * 50, food: 0, t: 0, sink: 0, gone: 0, bites: 0, by: 0, n: 0 };
  const CARR = []; CBZ.marineCarrion = CARR;
  const FOOD = 46;
  const cur = { x: 0, z: 0 };
  function whaleSpot(S) {
    const A = arena(), c = A.center, wl = Sm().waterline, b0 = Math.atan2(S.pos.z - c.z, S.pos.x - c.x);
    for (let k = 0; k < 40; k++) {
      const b = b0 + (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.55), r = wl + 78 + R() * 40, x = c.x + cos(b) * r, z = c.z + sin(b) * r, d = hyp(x - S.pos.x, z - S.pos.z);
      if (d < 85 || d > 210 || seaY(x, z) - ground(x, z) < 26) continue;
      if (CBZ.sightCanSee && CBZ.sightCanSee(x, seaY(x, z), z, 9) && k < 34) continue;
      return { x: x, z: z };
    }
    return null;
  }
  function whaleFall(S, at) {
    const p = at || whaleSpot(S); if (!p || !CBZ.cityWildlifeSpawnAt) return null;
    const a = CBZ.cityWildlifeSpawnAt("humpback_whale", p.x, p.z); if (!a) return null;
    // a body that was never alive here: nothing kills it, nothing credits it
    a.dead = true; a.hp = 0; a.state = "dead"; a.skinnable = false; a.skinT = 1e9;
    a._carrion = { get food() { return W.food; }, bite: whaleBitten };
    const G = a.group; G.rotation.order = "YZX";
    W.a = a; W.food = FOOD; W.t = 0; W.sink = 0; W.bites = 0; W.h = R() * TAU; W.n++; W.x = p.x; W.z = p.z; W.siteT = 0;
    W.y = seaY(p.x, p.z) - 0.90; W.slack = false; slacken(a);
    CARR.push(a);
    return a;
  }
  // slack: the tail hangs, the long flippers fall open, the jaw a hand's width down. (On a phone the body itself is only built when it is near enough to be seen, so it is let go then.)
  function slacken(a) {
    const rig = a.swim; if (!rig || !rig.chain) return; W.slack = true;
    { for (let k = 0; k < rig.chain.length; k++) rig.chain[k].bone.rotation.set(0, k > 2 ? 0.02 : 0, k > 2 ? -0.075 : k === 1 ? 0.05 : 0); for (const q of rig.pecs || []) q.bone.rotation.set(-0.5 * q.s, 0, 0); if (CBZ.swimJaw) CBZ.swimJaw(a, 0.28); }
  }
  // whoever it was, with whatever mouth: the piece comes out of where the teeth were
  const _p = { x: 0, y: 0, z: 0 }, _d = { x: 0, y: 0, z: 0 };
  function whaleBitten(by, at) {
    const a = W.a; if (!a || W.food <= 0 || !by) return;
    const L = lenOf(by), big = clamp(L / 3.2, 0.5, 4); W.food -= clamp(big, 0.6, 5); W.bites++;
    if (at) { _p.x = at.point.x; _p.y = at.point.y; _p.z = at.point.z; _d.x = at.dir.x; _d.y = at.dir.y; _d.z = at.dir.z; }
    else {                                                                      // a wild one: at the flank it came in on, at the waterline or under
      const q = by.pos, hx = cos(W.h), hz = sin(W.h), u = clamp((q.x - W.x) * hx + (q.z - W.z) * hz, -4.6, 4.2), s = (q.x - W.x) * -hz + (q.z - W.z) * hx >= 0 ? 1 : -1;
      _p.x = W.x + hx * u - hz * s * 1.25; _p.z = W.z + hz * u + hx * s * 1.25; _p.y = W.y - 0.1 - R() * 0.7; _d.x = hz * s; _d.y = 0.1; _d.z = -hx * s;
    }
    if (CBZ.creatureBiteChunk) { try { CBZ.creatureBiteChunk(a, _p, { jaw: (at ? at.jaw : 0.12 * big) * 1.15, sev: 1, dir: _d }); } catch (e) {} }
    if (CBZ.goreBloom) { try { CBZ.goreBloom(_p.x, _p.y, _p.z, { amount: 0.7 + 0.3 * big }); } catch (e) {} }
    if (CBZ.marineBleed) { try { CBZ.marineBleed(a, 1); } catch (e) {} }
    // blubber comes off it in rags, and hangs in the water going down
    const M = CBZ.sharkMotes; if (M) for (let k = 0; k < 14; k++) M.put(_p.x + (R() - 0.5) * 0.6, _p.y + (R() - 0.5) * 0.5, _p.z + (R() - 0.5) * 0.6, _d.x * -1.2 * R() + (R() - 0.5), 0.5 * (R() - 0.3), _d.z * -1.2 * R() + (R() - 0.5), 3 + R() * 4, 0.05 + R() * 0.12, 0.78, 0.66, 0.58, 0.8, RAG);
    if (CBZ.waterHit && _p.y > seaY(_p.x, _p.z) - 1.2) { try { CBZ.waterHit(_p.x, seaY(_p.x, _p.z), _p.z, { speed: 3 + big, mass: 60 * big, kind: "drop" }); } catch (e) {} }
    W.shove = 0.25 * big; W.shoveH = Math.atan2(_d.z, _d.x); if (by.ridden) W.by++;
    if (W.food <= 0) { W.food = 0; W.sink = 0.001; }
  }
  const _u = new THREE.Vector3(), RAG = { drag: 1.3, fall: 0.10, grow: 1 };
  function whaleTick(dt, S) {
    const a = W.a;
    if (!a) { if (S && (W.at -= dt) <= 0) { if (!whaleFall(S)) W.at = 4; } return; }
    W.t += dt;
    const p = a.pos, G = a.group; if (!W.slack) slacken(a);
    if (CBZ.waterField && CBZ.waterField.currentAt) CBZ.waterField.currentAt(W.x, W.z, T, cur);
    // it sets in toward the shelf on the drift, slowly enough to be found where it was smelled
    const c = arena().center, L = hyp(W.x - c.x, W.z - c.z) || 1, inK = L > Sm().waterline + 46 ? 0.22 : 0;
    let vx = cur.x * 0.3 - (W.x - c.x) / L * inK, vz = cur.z * 0.3 - (W.z - c.z) / L * inK;
    if (W.shove > 0.01) { vx += cos(W.shoveH) * W.shove; vz += sin(W.shoveH) * W.shove; W.shove *= 1 - ez(1.2, dt); }
    W.x += vx * dt; W.z += vz * dt; W.h += 0.006 * dt;
    const surf = seaY(W.x, W.z), hx = cos(W.h), hz = sin(W.h), f = seaY(W.x + hx * 4, W.z + hz * 4), b = seaY(W.x - hx * 4, W.z - hz * 4);
    let y = surf - 0.90 - 0.45 * (1 - W.food / FOOD);                          // blown up with gas, its throat out in the air for the gulls. It rides lower as it empties
    if (W.sink > 0) {                                                          // the gas goes, the tail goes down, and then all of it
      W.sink += dt; const M = CBZ.sharkMotes;
      if (M && W.sink < 14 && R() < dt * 30) M.put(W.x + (R() - 0.5) * 5, W.y + 1, W.z + (R() - 0.5) * 2, 0, 1.6 + R(), 0, 2 + R(), 0.08 + R() * 0.16, 0.85, 0.95, 1, 0.55, { drag: 0.1, fall: -6, grow: 1.6 });
      y = max(ground(W.x, W.z) + 1.0, y - 0.05 * W.sink * W.sink * (W.sink < 8 ? 0.5 : 1));
    }
    W.y += (y - W.y) * ez(W.t < 1 ? 40 : 1.6, dt);
    G.rotation.y = -W.h; G.rotation.x = PI - 0.32 + 0.05 * sin(T * 0.7) + 0.4 * sm(W.sink / 9); G.rotation.z = -Math.atan2(f - b, 8) * 0.6 + 0.10 - 0.55 * sm((W.sink - 1) / 8) * (W.y > ground(W.x, W.z) + 3 ? 1 : 0.2);
    // it is the middle of the body that floats, and on its back that is well under the point it is placed by
    _u.set(0, CBZ.marineAxisUp ? CBZ.marineAxisUp(a) : 0, 0).applyEuler(G.rotation); p.x = W.x - _u.x; p.y = W.y - _u.y; p.z = W.z - _u.z;
    // the crowd: marine_frenzy.js's scavengers come to it (its own site closes when you are far, so it is asked for again)
    if (W.food > 0 && (W.siteT -= dt) <= 0) { W.siteT = 2; if (CBZ.marineFrenzyAt) { try { const s = CBZ.marineFrenzyAt(W.x, W.z, { carcass: a }); if (s) { s.food = s.food0 = 999; } } catch (e) {} } if (CBZ.marineBleed) { try { CBZ.marineBleed(a, 0.5); } catch (e) {} } }
    if (S) shove(S, a);
    if (W.sink > 34 || (W.food > 0 && W.t > 420 && S && hyp(S.pos.x - W.x, S.pos.z - W.z) > 120)) whaleGone(170 + R() * 120);
  }
  function whaleGone(next) {
    if (W.a) { const i = CARR.indexOf(W.a); if (i >= 0) CARR.splice(i, 1); if (CBZ.cityWildlifeFree) CBZ.cityWildlifeFree(W.a); }
    W.a = null; W.food = 0; W.at = next;
  }
  // it is a body, not a picture of one: you come up against it
  function shove(S, a) {
    const L = lenOf(S) * 0.5, hx = cos(W.h), hz = sin(W.h), P = CBZ.player;
    if (abs(midY(S) - W.y) > 1.7 + 0.12 * L) return;
    for (const e of [0.85, 0]) {
      const x = S.pos.x + cos(S.heading) * L * e, z = S.pos.z + sin(S.heading) * L * e, dx = x - W.x, dz = z - W.z, u = clamp(dx * hx + dz * hz, -5.2, 4.6), nx = dx - hx * u, nz = dz - hz * u, d = hyp(nx, nz), r = 1.35 * (u > 0 ? 1 - 0.05 * u : 1 + 0.12 * u) + 0.10 * L;
      if (d >= r || d < 1e-4) continue;
      const k = (r - d) / d; S.pos.x += nx * k; S.pos.z += nz * k; if (P && P.pos) { P.pos.x = S.pos.x; P.pos.z = S.pos.z; } if (S._waterMove) { S._waterMove.x = S.pos.x; S._waterMove.z = S.pos.z; }
      W.shove = max(W.shove || 0, 0.10); W.shoveH = Math.atan2(-nz, -nx);
    }
  }

  // ============================================================
  //  THE THREADS
  // ============================================================
  const NT = PHONE ? 3 : 4, NP = PHONE ? 26 : 38, SRC = { on: false, x: 0, y: 0, z: 0, k: 0, whale: 0, holdT: 0, d: 0 };
  let rib = null;
  function wisp() {
    const c = document.createElement("canvas"); c.width = 32; c.height = 128; const x = c.getContext("2d");
    for (let j = 0; j < 128; j++) {
      const a = 0.45 + 0.35 * sin(j / 128 * TAU * 2) + 0.2 * sin(j / 128 * TAU * 5 + 1), w = 6 + 5 * sin(j / 128 * TAU + 2) + 2 * sin(j / 128 * TAU * 3), m = 16 + 4 * sin(j / 128 * TAU * 2 + 0.6);
      const G = x.createLinearGradient(m - w, 0, m + w, 0); G.addColorStop(0, "rgba(255,255,255,0)"); G.addColorStop(0.5, "rgba(255,255,255," + clamp(a, 0.05, 1).toFixed(3) + ")"); G.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = G; x.fillRect(0, j, 32, 1);
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; return t;
  }
  function ribbons() {
    if (rib) return rib;
    const n = NT * NP * 2, I = [];
    const geo = new THREE.BufferGeometry(), dyn = (s) => new THREE.BufferAttribute(new Float32Array(n * s), s).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", dyn(3)); geo.setAttribute("color", dyn(4)); geo.setAttribute("uv", dyn(2));
    for (let k = 0; k < NT; k++) for (let i = 0; i + 1 < NP; i++) { const a = (k * NP + i) * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(I);
    const mat = new THREE.MeshBasicMaterial({ map: wisp(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true }); mat.name = "scent";
    const m = new THREE.Mesh(geo, mat); m.name = "scent"; m.frustumCulled = false; m.renderOrder = 4; m.visible = false; m.userData.dynamic = true;
    CBZ.scene.add(m); rib = { m: m, k: 0, P: geo.attributes.position, C: geo.attributes.color, U: geo.attributes.uv };
    return rib;
  }
  let pickT = 0;
  function pick(S, dt) {
    if ((pickT -= dt) > 0) return; pickT = 0.4;
    const x = S.pos.x, z = S.pos.z, L = lenOf(S); let best = 0, bx = 0, by = 0, bz = 0, wh = 0;
    if (W.a && W.food > 0) { const d = hyp(W.x - x, W.z - z); if (d < 430) { best = 2.2 / (1 + d / 90); bx = W.x; by = W.y - 0.3; bz = W.z; wh = 1; } }
    const C = CBZ.goreChumList ? CBZ.goreChumList() : null;
    if (C) for (let i = 0; i < C.length; i++) {
      const c = C[i], d = hyp(c.x - x, c.z - z); if (d < L * 0.9 + 1 || d > 190) continue;       // (your own blood you cannot follow)
      if (wh && hyp(c.x - W.x, c.z - W.z) < 12) continue;
      const v = (0.7 + (c.strength || 0.5)) * 1.5 / (1 + d / 40); if (v > best) { best = v; bx = c.x; by = c.y; bz = c.z; wh = 0; }
    }
    if (best > 0) { const same = SRC.on && hyp(SRC.x - bx, SRC.z - bz) < 25; if (same || SRC.holdT <= 0 || best > SRC.k * 1.6) { if (!same) SRC.holdT = 3; SRC.on = true; SRC.x = bx; SRC.y = by; SRC.z = bz; SRC.k = best; SRC.whale = wh; } }
    else SRC.on = false;
  }
  const noise = (d, k) => sin(d * 0.17 + k * 2.3) * 0.6 + sin(d * 0.41 + k * 4.1 + T * 0.10) * 0.28 + sin(d * 0.09 - k * 1.7) * 0.8;
  function threads(dt, S) {
    const E = CBZ.sharkLife && CBZ.sharkLife.FEEL.scent; SRC.holdT = max(0, SRC.holdT - dt);
    if (S) pick(S, dt);
    const wet = !!(CBZ.cityCameraSubmerged && CBZ.cityCameraSubmerged()), Q = rib;
    let want = S && SRC.on && wet ? 1 : 0, d = 0;
    if (S && SRC.on) { d = SRC.d = hyp(SRC.x - S.pos.x, SRC.z - S.pos.z); if (d < 9 + lenOf(S) * 0.5) want = 0; }
    if (E) { E.k = S && SRC.on ? clamp(0.25 + SRC.k * 0.5, 0, 1) * (d > 6 ? 1 : 0) : 0; E.x = SRC.x; E.y = SRC.y; E.z = SRC.z; }
    if (!want && (!Q || Q.k < 0.01)) { if (Q) Q.m.visible = false; return; }
    const B = ribbons(); B.k += (want - B.k) * ez(want ? 1.6 : 2.6, dt); B.m.visible = true;
    if (!S) return;
    const L = lenOf(S), cam = CBZ.camera.position, N = CBZ.marineNoseWorld(S, _p), nx = N.x, nz = N.z, my = midY(S);
    const dx = SRC.x - nx, dz = SRC.z - nz, D = max(1, hyp(dx, dz)), ux = dx / D, uz = dz / D, scale = clamp(L / 3.2, 0.9, 3), a0 = -0.45 * L, a1 = min(D - 1, a0 + 30 * clamp(L / 4, 1, 2)), near = clamp(1.25 - D / 130, 0.25, 1);
    const col = SRC.whale ? [0.46, 0.27, 0.09] : [0.42, 0.02, 0.02], str = B.k * (0.42 + 0.45 * near) * clamp(0.4 + SRC.k * 0.6, 0.3, 1);
    const P = B.P.array, C = B.C.array, U = B.U.array; let v = 0;
    for (let k = 0; k < NT; k++) {
      let px = 0, py = 0, pz = 0;
      for (let i = 0; i <= NP - 1; i++) {
        const t = i / (NP - 1), s = a0 + (a1 - a0) * t, q = D - s;                // q: metres still to go to it. The bends belong to the water, not to you
        // They start apart, over your back and either side of your head, and draw together toward it, so that running up them reads as running up something
        const w1 = clamp(s / 9, 0.25, 1), lane = k - (NT - 1) / 2, fan = (1 - 0.8 * sm(s / 26)) * scale, o = noise(q, k) * (0.6 + 0.02 * q) * w1 + lane * 1.05 * fan, x = nx + ux * s - uz * o, z = nz + uz * s + ux * o;
        const yk = sm(s / min(D, 40)), yb = my + 0.10 * L + (SRC.y - my) * yk + (0.75 + 0.45 * abs(lane)) * fan * (k % 2 ? 1 : 0.35) + noise(q * 0.8 + 40, k + 3) * 0.35 * w1 * scale, y = clamp(yb, ground(x, z) + 0.4, seaY(x, z) - 0.35);
        let tx = x - px, ty = y - py, tz = z - pz; if (!i) { tx = ux; ty = 0; tz = uz; }
        // turned to face the eye
        let vx = cam.x - x, vy = cam.y - y, vz = cam.z - z, sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx; const sl = hyp(sx, sy, sz) || 1, w = (0.15 + 0.12 * near + 0.06 * sin(q * 0.6 + k)) * scale * (0.6 + 1.1 * t); sx *= w / sl; sy *= w / sl; sz *= w / sl;
        const al = str * sm(t / 0.10) * sm((1 - t) / 0.3) * (0.65 + 0.35 * sin(q * 0.35 + k * 1.9));
        for (let e = -1; e <= 1; e += 2) { const j = v * 3, c = v * 4; P[j] = x + sx * e; P[j + 1] = y + sy * e; P[j + 2] = z + sz * e; C[c] = col[0]; C[c + 1] = col[1]; C[c + 2] = col[2]; C[c + 3] = al; U[v * 2] = e > 0 ? 1 : 0; U[v * 2 + 1] = q * 0.22 + T * 0.10 + k * 0.37; v++; }
        px = x; py = y; pz = z;
      }
    }
    B.P.needsUpdate = B.C.needsUpdate = B.U.needsUpdate = true;
  }

  // ============================================================
  //  THE PECKING ORDER
  // ============================================================
  const RIT = { a: null, t: 0, T: 0, scanT: 0, phase: "", side: 1, won: 0, lost: 0, yields: 0, coolT: 14 };
  const isRival = (o) => o && !o.dead && !o.external && !o.ridden && !o.tamed && o.species && o.species.aquatic && (o.species.danger || 0) >= 0.5 && o.species.id !== "orca" && o.group && o.group.visible !== false;
  function moveShark(a, h, sp, turn, y, dt) {
    const s = a._rit, p = a.pos; s.w += (clamp(wrap(h - a.heading) * 3, -turn, turn) - s.w) * ez(6, dt); sp *= 0.4 + 0.6 * max(0, cos(wrap(h - a.heading))); s.v += (sp - s.v) * ez(sp > s.v ? 2.4 : 1.6, dt);
    a.heading = wrap(a.heading + s.w * dt); a.faceH = a.heading;
    const wf = CBZ.waterField; if (wf && wf.moveInWater) { const n = wf.moveInWater(p.x, p.z, a.heading, s.v * dt, (a.waterClearance || 8) * 0.7, T, a._waterMove); if (!n.blocked) { p.x = n.x; p.z = n.z; } a.heading = n.heading; }
    const up = midY(a) - p.y, half = 0.11 * lenOf(a), lo = ground(p.x, p.z) + half + 0.4 - up, hi = seaY(p.x, p.z) - half - 0.15 - up; y -= up; p.y += clamp((clamp(y, min(lo, hi), hi) - p.y) * 1.4, -3, 3) * dt;
    if (CBZ.faceAnimalHeading) CBZ.faceAnimalHeading(a.group, a.heading);
  }
  /* The posture is the opposite of swimming: the fins that hold a shark up are
     dropped to hang under it, the back is bent like a cat's, the snout is up,
     and the tail goes from side to side as if through oil. */
  function hunch(a, k, dt) {
    const s = a._rit, rig = a.swim; if (CBZ.animateSwim) CBZ.animateSwim(a, dt); if (!rig || !rig.chain || a.group.visible === false) return;
    s.k += (k - s.k) * ez(3, dt); s.ph += dt * TAU * 0.62; const C = rig.chain, q = s.k;
    if (q < 0.01) return;
    s.gape -= dt * 1.1; if (s.gape < -0.6 && q > 0.7 && R() < dt * 0.9) s.gape = 1;
    if (CBZ.swimJaw) CBZ.swimJaw(a, max(0, s.gape) * 0.75);                     // (before the head goes up: it writes the head's lift, and the jaw has to follow the head)
    const hr = C[0].bone.rotation, hy = hr.y, hz = hr.z;
    for (let i = 0; i < C.length; i++) { const r = C[i].bone.rotation; r.y = r.y * (1 - 0.8 * q) + q * (i > 2 ? 0.13 + 0.03 * i : 0.12) * sin(s.ph - i * 0.55 + (i < 2 ? PI : 0)); r.z = (i === 0 ? r.z : 0) + q * (i === 0 ? 0.24 : i === 1 ? 0.14 : i === 3 ? 0.13 : i === 4 ? 0.10 : 0.02); }
    const m = rig.marine, j = m && m.bones[m.ix.jaw]; if (j) { j.rotation.y += hr.y - hy; j.rotation.z += hr.z - hz; }
    for (const P of rig.pecs || []) P.bone.rotateX(0.95 * q * P.s);
  }
  function ritual(a, dt) {
    const s = a._rit, S = Sm() && Sm().shark; if (!s) { a.seaMind = null; return false; }
    dt = min(dt || 0, 0.05); if (!(dt > 0)) return true;
    if (!S || S.dead || a._seizing || g.mode !== "sharksim") { endRit(a, 20); return false; }
    const p = a.pos, q = S.pos, dx = p.x - q.x, dz = p.z - q.z, d = hyp(dx, dz) || 1, LS = lenOf(S), LA = lenOf(a), sv = S.swim ? max(0, S.swim.vS) * LS : 3;
    s.t += dt;
    if (a.hp < s.hp) { s.hp = a.hp; if (s.mode === "show") s.mode = a.hp < a.maxHp * 0.6 ? "leave" : "bite"; s.t = 0; }           // you settled it with your teeth
    if (s.mode === "show") {
      // beside you, going your way, half a length closer each time round
      const gap = (LS + LA) * 0.36 + 1.6 + 2.2 * max(0, 1 - s.beside / 3), side = s.side, h = S.heading, tx = q.x - sin(h) * gap * side + cos(h) * LS * 0.15, tz = q.z + cos(h) * gap * side + sin(h) * LS * 0.15, ex = tx - p.x, ez2 = tz - p.z, e = hyp(ex, ez2);
      const along = ex * cos(h) + ez2 * sin(h), want = e > 3.5 ? Math.atan2(ez2, ex) : h + clamp(((-ex * sin(h) + ez2 * cos(h))) * 0.25, -0.7, 0.7);
      moveShark(a, want, clamp(sv + along * 0.7, 1.2, e > 3.5 ? 8.5 : 6), 1.7, midY(S), dt); hunch(a, e < 7 ? 1 : 0.45, dt);
      if (e < 4.5 && abs(wrap(a.heading - h)) < 0.6) s.met = true; if (s.met) s.beside += dt; else if (s.t > 7) { endRit(a, 12); return true; }      // (never got alongside: nothing was settled)
      const away = d > 17 + LS || (d > 9 + LS && cos(wrap(Math.atan2(dz, dx) - S.heading)) < -0.35 && sv > 3.5);
      if (s.met && away) { s.mode = "chase"; s.t = 0; RIT.lost++; }
      else if (s.beside > s.T) {
        const me = LA * (0.6 + 0.4 * a.hp / a.maxHp) * (0.9 + 0.22 * s.nerve), you = LS * (0.6 + 0.4 * S.hp / S.maxHp);
        if (me < you * 1.04) { s.mode = "leave"; RIT.won++; } else s.mode = "bite"; s.t = 0;
      }
    } else if (s.mode === "bite") {
      const h = Math.atan2(q.z - p.z, q.x - p.x); moveShark(a, h, 11, 3.6, midY(S), dt); hunch(a, 0, dt); if (CBZ.swimJaw) CBZ.swimJaw(a, clamp(1.4 - (d - (LS + LA) * 0.3) / 4, 0, 1));
      if (d < LA * 0.52 + 0.9 + LS * 0.10) {
        // a slash, not a meal: it opens your side and goes by
        const dmg = max(3, Math.round(min((a.species.bite || 12) * 0.8, S.maxHp * 0.16)));
        if (CBZ.cityWildlifeHit) { try { CBZ.cityWildlifeHit(S, { x: p.x, z: p.z }, { damage: dmg, by: a, cause: "bitten by a " + a.species.name.toLowerCase() }); } catch (e) {} }
        if (CBZ.creatureBiteChunk) { const LX = dx / d, LZ = dz / d; _p.x = q.x + LX * LS * 0.07; _p.y = midY(S); _p.z = q.z + LZ * LS * 0.07; _d.x = cos(a.heading); _d.y = 0; _d.z = sin(a.heading); try { CBZ.creatureBiteChunk(S, _p, { jaw: CBZ.marineJawRadius ? CBZ.marineJawRadius(a.group) * 0.6 : 0.12, sev: 0.55, dir: _d }); } catch (e) {} }
        if (CBZ.goreBloom) { try { CBZ.goreBloom(q.x, midY(S), q.z, { amount: 0.8 }); } catch (e) {} }
        s.mode = "pass"; s.t = 0; s.h = a.heading + 0.5 * s.side;
      } else if (s.t > 3) { s.mode = "leave"; s.t = 0; }
    } else if (s.mode === "pass") {
      moveShark(a, s.h, 9, 2, midY(S) - 1.5, dt); hunch(a, 0, dt); if (CBZ.swimJaw) CBZ.swimJaw(a, max(0, 1 - s.t * 3));
      if (s.t > 1.8) endRit(a, S.hp < S.maxHp * 0.4 ? 25 : 45);
    } else if (s.mode === "chase") {                                           // you gave way: it sees you off
      moveShark(a, Math.atan2(q.z - p.z, q.x - p.x), 7.5, 2.4, midY(S), dt); hunch(a, 0.2, dt);
      if (s.t > 2.4 || d > 26) endRit(a, 30);
    } else {                                                                   // it gives way, and remembers it
      if (s.t < dt * 2) s.h = Math.atan2(dz, dx) + 0.5 * s.side;
      moveShark(a, s.h, s.t < 3.4 ? 9.5 : 5, 3.2, midY(a) - 0.6, dt); hunch(a, 0, dt);
      if (s.t > 7 || (s.t > 3 && d > 40)) { a._cowed = T + 70; endRit(a, 60); }
    }
    return true;
  }
  function endRit(a, cool) {
    // (the stroke only writes the sideways bend: the arch of the posture is ours to take off again)
    const C = a.swim && a.swim.chain; if (C) for (let i = 1; i < C.length; i++) C[i].bone.rotation.z = 0;
    a.seaMind = null; a._ritCool = T + cool; a._rit = null; if (RIT.a === a) { RIT.a = null; RIT.coolT = 9; } if (a._mm) a._mm.v = -1; }
  function rituals(dt, S) {
    RIT.coolT -= dt;
    if ((RIT.scanT -= dt) > 0 || !S || S.dead) return; RIT.scanT = 0.3;
    if (RIT.a && (RIT.a.dead || !RIT.a._rit)) RIT.a = null;
    const L = CBZ.sharkLife ? CBZ.sharkLife.hunters : CBZ.cityWildlife || [], LS = lenOf(S), atMeat = W.a && W.food > 0 && hyp(S.pos.x - W.x, S.pos.z - W.z) < 24;
    for (let i = 0; i < L.length; i++) {
      const o = L[i]; if (!isRival(o) || o._rit || o._seizing || o._atkAnim >= 0) continue;
      const dx = o.pos.x - S.pos.x, dy = midY(o) - midY(S), dz = o.pos.z - S.pos.z, d = hyp(dx, dz), r = lenOf(o) / LS; if (d > 19 + LS || abs(dy) > 7) continue;
      const sees = dy < 3 && cos(wrap(Math.atan2(-dz, -dx) - o.heading)) > -0.5;
      if (r < 0.74 || (o._cowed || 0) > T) {
        // a smaller one that has seen you coming does not wait to be measured. From underneath it never does
        if (sees && d < 5 + LS * 1.3 && !((o._gaveT || 0) > T)) { start(o, "leave", 0); RIT.yields++; o._gaveT = T + 14; }
        continue;
      }
      if (r > 1.34 || RIT.a || RIT.coolT > 0 || (o._ritCool || 0) > T || !sees || !(atMeat || R() < 0.35)) continue;
      start(o, "show", 3.4 + R() * 2.6); RIT.a = o;
    }
  }
  function start(o, mode, len) { o._rit = { mode: mode, t: 0, met: false, beside: 0, T: len, side: R() < 0.5 ? 1 : -1, v: o.swim && o.swim.vS > 0 ? o.swim.vS * lenOf(o) : 3, w: 0, k: 0, ph: R() * TAU, gape: 0, hp: o.hp, nerve: R(), h: o.heading }; const S = Sm().shark; if (mode === "show") o._rit.side = (o.pos.x - S.pos.x) * -sin(S.heading) + (o.pos.z - S.pos.z) * cos(S.heading) >= 0 ? 1 : -1; o.seaMind = ritual; }

  // ============================================================
  let match = -1;
  function reset() { whaleGone(95 + R() * 50); SRC.on = false; if (rib) { rib.k = 0; rib.m.visible = false; } if (RIT.a) endRit(RIT.a, 1); RIT.coolT = 14; RIT.won = RIT.lost = RIT.yields = 0; W.by = W.n = 0; }
  CBZ.onAlways(94.3, function (dt) {
    const Q = Sm();
    if (g.mode !== "sharksim" || !Q || g.state === "title") { if (match >= 0) { reset(); match = -1; } return; }
    if (g.state !== "playing" || !Q.on || !arena()) return;
    if (match !== Q.match) { reset(); match = Q.match; }
    dt = !dt || dt > 0.5 ? 0.05 : min(dt, 0.1); T += dt;
    const S = Q.shark && !Q.shark.dead ? Q.shark : null;
    whaleTick(dt, S); rituals(dt, S); threads(dt, S);
  });
  CBZ.sharkScent = {
    W: W, SRC: SRC, RIT: RIT, start: start, whaleFall: whaleFall,
    read: function () { return { whale: W.a ? { food: +W.food.toFixed(1), bites: W.bites, mine: W.by, x: +W.x.toFixed(1), z: +W.z.toFixed(1), sink: +W.sink.toFixed(1) } : null, next: +W.at.toFixed(0), src: SRC.on ? { d: +SRC.d.toFixed(1), k: +SRC.k.toFixed(2), whale: SRC.whale } : null, rit: RIT.a ? RIT.a._rit && RIT.a._rit.mode : null, won: RIT.won, lost: RIT.lost, yields: RIT.yields, thread: rib ? +rib.k.toFixed(2) : 0 }; },
  };
})();
