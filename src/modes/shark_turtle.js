/* ============================================================
   modes/shark_turtle.js: THE GREEN TURTLE AND ITS SHELL, in Shark Sim.

   A turtle does not outswim a shark, and it does not try to. It watches, and
   when the mouth is nearly there it rolls the flat of its back into it: round
   side-on, up on its edge, flippers swept in along the rim, head bent away.
   Teeth that close on a dome of horn slide off it, and it is knocked aside and
   turns the shell to you again.

   What gets past that is what gets past it in the sea:
     from under it, where the shell is pale and thin and it cannot see you;
     from close behind, before it has turned;
     again and again, because every knock tires it and cracks the shell;
     and size. What a bull shark breaks its teeth on, a grown white shark
     cracks at the second bite and a megalodon does not notice.

   It is wired in by one hook: city/wildlife.js cityWildlifeHit asks a.turnsBite
   before it takes anything off anybody, so a wild shark's teeth slide off the
   same as yours. Only this file ever sets one.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.sharkTurtle) return;
  const g = CBZ.game, TAU = Math.PI * 2;
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, hyp = Math.hypot, R = Math.random;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => a - TAU * Math.round(a / TAU), ez = (k, dt) => 1 - Math.exp(-k * dt);
  const seaY = (x, z) => (CBZ.citySeaHeightAt ? CBZ.citySeaHeightAt(x, z) : -0.8);
  const floorAt = (x, z) => (CBZ.sharkLife ? CBZ.sharkLife.floorAt(x, z) : CBZ.surv.arena.groundHeightAt(x, z));
  const lenOf = (a) => (a.swim ? a.swim.len : 2) * (a.group.scale.x || 1);
  const up = (a) => (CBZ.marineAxisUp ? CBZ.marineAxisUp(a) : 0);
  const herd = []; let scanT = 0;

  const fresh = () => ({ on: false, t: 0, idle: 0, k: 0, h: 0, roll: 0, vx: 0, vy: 0, vz: 0, yv: 0, by: null, wind: 1, shell: 1, alert: 0, latch: 0, look: R() * 0.1, x: 0, y: 0, z: 0, u: 0, s: 0, skids: 0 });
  function scan() {
    herd.length = 0; const L = CBZ.cityWildlife || [];
    for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a || a.dead || !a.species || a.species.id !== "sea_turtle") continue; if (!a._shell) { a._shell = fresh(); a.turnsBite = guard; } herd.push(a); }
  }
  // where the attacker's snout is, seen from the middle of the turtle: how far, along it, to its side, above it
  const _n = { x: 0, y: 0, z: 0 }, _d = { d: 0, f: 0, s: 0, u: 0, x: 0, y: 0, z: 0 };
  function from(a, o, h) {
    CBZ.marineNoseWorld(o, _n); const dx = _n.x - a.pos.x, dy = _n.y - (a.pos.y + up(a)), dz = _n.z - a.pos.z, d = hyp(dx, dy, dz) || 0.01;
    _d.d = d; _d.x = dx / d; _d.y = dy / d; _d.z = dz / d; _d.f = _d.x * cos(h) + _d.z * sin(h); _d.s = -_d.x * sin(h) + _d.z * cos(h); _d.u = _d.y; return _d;
  }

  /* Does it know, and in time? In front, beside and above it sees the whole run
     and has most of a second. Below its own shell and dead astern it has only
     the push of the water, a breath before the jaws. Once bitten it is awake. */
  function soonest(a, h, all) {                                               // whose mouth gets here first, of the ones it knows about
    const H = CBZ.sharkLife.hunters, P = a.pos; let best = null, bt = 9;
    for (let i = 0; i < H.length; i++) {
      const o = H[i]; if (o.dead || !o.swim || abs(o.pos.x - P.x) > 16 || abs(o.pos.z - P.z) > 16) continue;
      const q = from(a, o, h), v = CBZ.sharkLife.speedOf(o), close = -(q.x * cos(o.heading) + q.z * sin(o.heading)) * v;
      if (close < 0.8 && q.d > 1.4) continue;
      const blind = q.u < -0.5 || q.f < -0.72, t = max(0, q.d - 0.35) / max(1, close);
      if (t < (blind && !all ? 0.14 : 0.72) && t < bt) { bt = t; best = o; }
    }
    return best;
  }
  function watch(a, s, dt) {
    if ((s.look -= dt) > 0) return; s.look = 0.06 + R() * 0.03;
    const o = soonest(a, a.heading, s.alert > 0); if (o) begin(a, s, o);
  }
  function begin(a, s, o) {
    s.on = true; s.by = o; s.t = 0; s.idle = 0; s.h = a.heading; s.roll = a.swim ? a.swim.roll : 0; s.yv = 0;
    s.x = a.pos.x; s.y = a.pos.y + up(a); s.z = a.pos.z; const v = a.swim && a.swim.vS > 0 ? a.swim.vS * lenOf(a) : 0.6; s.vx = cos(s.h) * v; s.vz = sin(s.h) * v; s.vy = 0;
    s.order = a.group.rotation.order; a.group.rotation.order = "YZX"; a.seaMind = hold;
  }
  function end(a, s) {
    if (!s.on) return; s.on = false; s.by = null; s.k = 0; if (a.seaMind === hold) a.seaMind = null;
    const G = a.group; G.rotation.x = G.rotation.z = 0; if (s.order) G.rotation.order = s.order; if (a.swim) a.swim.roll = a.swim.pitch = 0;
    if (!a.dead) a.pos.y = s.y - up(a); if (a._mm) a._mm.v = -1; if (a._waterMove) { a._waterMove.x = a.pos.x; a._waterMove.z = a.pos.z; }
  }

  // the body, while it is behind its shell. (Called by city/wildlife.js in place of swimming.)
  const _u = new THREE.Vector3();
  function hold(a, dt) {
    const s = a._shell; dt = min(dt || 0, 0.05);
    if (!s || !s.on || g.mode !== "sharksim") { if (s) end(a, s); else a.seaMind = null; return false; }
    if (!(dt > 0)) return true;
    s.t += dt; let k = 1, wantRoll = 0;
    if ((s.look -= dt) <= 0) { s.look = 0.12; const n = soonest(a, s.h, true); if (n) s.by = n; }          // two of them at once: it faces the nearer thing, and the other one has it
    const o = s.by, gone = !o || o.dead || !o.group || !o.group.parent; const q = gone ? null : from(a, o, s.h);
    if (q) { const near = q.d < 2.6 || -(q.x * cos(o.heading) + q.z * sin(o.heading)) * CBZ.sharkLife.speedOf(o) > max(1, q.d * 0.45); s.idle = near ? 0 : s.idle + dt; }
    const done = gone || s.idle > 1.3 || q.d > 9;
    if (done) k = 0;
    else {
      // side-on to the mouth by the shorter way round, and over until the top of the shell looks into it
      const b = Math.atan2(q.z, q.x), h1 = b + Math.PI / 2, h2 = b - Math.PI / 2, h = abs(wrap(h1 - s.h)) < abs(wrap(h2 - s.h)) ? h1 : h2, flat = hyp(q.x, q.z);
      const most = 1.2 + 1.6 * s.wind; s.yv += (clamp(wrap(h - s.h) * 4, -most, most) * clamp(flat * 1.6, 0, 1) - s.yv) * ez(9, dt);
      wantRoll = clamp(Math.atan2(q.s, q.u), -1.4, 1.4) * clamp(1.25 - abs(q.f) * 0.7, 0.4, 1);
    }
    if (done) s.yv *= 1 - ez(3, dt);
    s.h = wrap(s.h + s.yv * dt); const rate = (1.7 + 2.4 * s.wind) * dt; s.roll += clamp((wantRoll - s.roll) * min(1, dt * 11), -rate, rate); s.k += (k - s.k) * ez(k ? 11 : 3, dt);
    // knocked about: it has hardly any way on of its own
    const dr = 1 - ez(1.5, dt); s.vx *= dr; s.vz *= dr; s.vy = s.vy * dr - 0.05 * dt; if (done) { s.vx += cos(s.h) * 2.2 * dt; s.vz += sin(s.h) * 2.2 * dt; }
    const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt; if (seaY(nx, nz) - floorAt(nx, nz) > 1) { s.x = nx; s.z = nz; } else { s.vx *= -0.3; s.vz *= -0.3; }
    s.y = clamp(s.y + s.vy * dt, floorAt(s.x, s.z) + 0.35, seaY(s.x, s.z) - 0.25);
    const G = a.group; a.heading = a.faceH = s.h; G.rotation.set(s.roll, -s.h, 0); a._poseOwn = true;
    _u.set(0, up(a), 0).applyEuler(G.rotation); a.pos.x = s.x - _u.x; a.pos.y = s.y - _u.y; a.pos.z = s.z - _u.z;
    if (CBZ.animateSwim) CBZ.animateSwim(a, dt); tuck(a, s);
    if (done && s.k < 0.06 && abs(s.roll) < 0.06) end(a, s);
    return true;
  }
  // the fore flippers go in along the rim, the hind ones shut under it, the neck bends off to the far side
  const TR = new THREE.Quaternion(), TL = new THREE.Quaternion(), HR = new THREE.Quaternion(), HL = new THREE.Quaternion(), H0 = new THREE.Quaternion(); { const e = new THREE.Euler(); TR.setFromEuler(e.set(0.18, -1.15, 0)); TL.setFromEuler(e.set(-0.18, 1.15, 0)); HR.setFromEuler(e.set(0.1, -0.45, 0)); HL.setFromEuler(e.set(-0.1, 0.45, 0)); H0.setFromEuler(e.set(0, 0, -0.42)); }
  function tuck(a, s) {
    const m = a.swim && a.swim.marine; if (!m || a.group.visible === false || s.k < 0.01) return; const B = m.bones, ix = m.ix, t = (n, q, k) => { const b = B[ix[n]]; if (b) b.quaternion.slerp(q, k); };
    t("fR1", TR, s.k); t("fL1", TL, s.k); t("hR", HR, s.k); t("hL", HL, s.k); t("head", H0, s.k * clamp(abs(s.roll), 0.2, 1));
  }

  /* THE TEETH ARRIVE (city/wildlife.js cityWildlifeHit). null: they go in, and
     the bite is a bite. 1: they slid off. 2: still sliding, the same bite. */
  const FLAKE = { drag: 1.4, fall: 0.5, grow: 1 }, BUB = { drag: 0.3, fall: -2.4, grow: 1.3 };
  function burst(a, n, big) {
    const M = CBZ.sharkMotes; if (!M) return; const q = _n;
    for (let i = 0; i < n; i++) M.put(q.x + (R() - 0.5) * 0.3, q.y + (R() - 0.5) * 0.3, q.z + (R() - 0.5) * 0.3, (R() - 0.5) * 2.4, (R() - 0.2) * 1.4, (R() - 0.5) * 2.4, 1 + R() * 1.6, big * (0.5 + R()), i % 3 ? 0.30 : 0.62, i % 3 ? 0.26 : 0.56, i % 3 ? 0.15 : 0.40, 0.9, FLAKE);
    for (let i = 0; i < 6; i++) M.put(q.x, q.y, q.z, (R() - 0.5) * 2, R(), (R() - 0.5) * 2, 0.7 + R() * 0.6, 0.05 + R() * 0.07, 0.85, 0.95, 1, 0.6, BUB);
  }
  function guard(a, hit, w) {
    const s = a._shell, o = w && w.by; if (!s || g.mode !== "sharksim" || !o || !o.group || !o.swim || !CBZ.marineNoseWorld || a._seizedBy || a._jawHeld) return null;
    if (s.latch > 0 && s.last === o) return 2;
    const h = s.on ? s.h : a.heading, th = s.on ? s.roll : 0, q = from(a, o, h), cover = q.u * cos(th) + q.s * sin(th);      // how squarely the shell's top looks into the mouth
    s.alert = 12;
    if (cover < 0.30 || q.f > 0.88) return null;
    // the shell itself: what it stops, and what it costs it
    const L = lenOf(o); s.shell -= 0.15 * Math.pow(L / 2.6, 1.6) * (1.25 - 0.45 * cover);
    if (s.shell <= 0) { burst(a, 22, 0.09); if (CBZ.sfxAt) { try { CBZ.sfxAt("thud", a.pos.x, a.pos.z, { volume: 1.2, rate: 0.8, y: a.pos.y }); CBZ.sfxAt("click", a.pos.x, a.pos.z, { volume: 1, rate: 0.35, y: a.pos.y }); } catch (e) {} } return null; }
    s.last = o; s.latch = 0.55; s.skids++; s.wind = max(0, s.wind - 0.24);
    if (!s.on) begin(a, s, o);
    const v = CBZ.sharkLife.speedOf(o), push = min(5.5, 1.4 + v * 0.42 * clamp(L / 3, 0.8, 2)), hx = cos(o.heading), hz = sin(o.heading);
    s.vx += hx * push; s.vz += hz * push; s.vy += clamp(-q.u, -0.6, 0.6) * push * 0.5; s.yv += (q.f >= 0 ? -1 : 1) * (q.s >= 0 ? 1 : -1) * 2.4;
    burst(a, 7, 0.035);
    if (CBZ.sfxAt) { try { CBZ.sfxAt("thud", s.x, s.z, { volume: 0.9, rate: 1.65, y: s.y }); CBZ.sfxAt("click", s.x, s.z, { volume: 0.8, rate: 0.55, y: s.y }); } catch (e) {} }
    return 1;
  }

  function clear() {
    for (const a of CBZ.cityWildlife || []) if (a && a._shell) { end(a, a._shell); a._shell = null; a.turnsBite = null; }
    herd.length = 0; scanT = 0;
  }
  let match = -1;
  CBZ.onAlways(94.25, function (dt) {
    const Q = CBZ.sharkSim;
    if (g.mode !== "sharksim" || !Q || g.state === "title") { if (match >= 0) { clear(); match = -1; } return; }
    if (g.state !== "playing" || !Q.on || !CBZ.sharkLife || !CBZ.marineNoseWorld) return;
    if (match !== Q.match) { clear(); match = Q.match; }
    dt = !dt || dt > 0.5 ? 0.05 : min(dt, 0.1);
    if ((scanT -= dt) <= 0) { scanT = 1; scan(); }
    for (let i = 0; i < herd.length; i++) {
      const a = herd[i], s = a._shell; if (!s) continue;
      if (a.dead || a._seizedBy || a._jawHeld) { if (s.on) end(a, s); continue; }
      s.latch = max(0, s.latch - dt); s.alert = max(0, s.alert - dt); s.wind = min(1, s.wind + dt * 0.05);
      if (!s.on) watch(a, s, dt);
    }
  });
  CBZ.sharkTurtle = { herd: herd, guard: guard, read: function () { return { n: herd.length, shells: herd.filter((a) => a._shell && a._shell.on).length, skids: herd.reduce((k, a) => k + (a._shell ? a._shell.skids : 0), 0) }; } };
})();
