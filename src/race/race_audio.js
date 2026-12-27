/* ============================================================
   race/race_audio.js — THE RACE YOU HEAR. No samples: everything is made
   here on the first tap (browsers refuse sound before a gesture).

   ENGINES  one V8 is eight exhaust pulses in two turns of the crank, four
            down each side of the car, uneven down each pipe (that is the
            burble) and never twice the same. exhaust() writes thirty-odd
            turns of that into a loop: on the gas, off it, and at idle; a
            car is the three of them played at its revs and mixed by its
            throttle. The nearest few cars have a voice each, moved by where
            they are and bent by how fast they come (343 m/s); the rest are
            one roar. A cylinder down, an empty tank, a shift, a dead motor
            are all heard in it.
   PLACE    your own pipes come back off the wall when you run beside it,
            later the further off it is, and the whole bowl rings.
   TIRES    howl from what they are sliding (front and rear are different
            notes), a flat slaps once a turn, a rim grinds, a fender on the
            tread sings.
   WIND     goes quiet when you tuck in behind somebody.
   EVENTS   race_wear.js world.news: hits, blowouts, parts, motors, each
            where it happened and as late as sound is.

   start() mute(m) beep(go) update(car, entries, camera, dt)
============================================================ */
(function (root) {
  "use strict";
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const C = 343, WALL_U = 10;

  // ---- one motor, written out -----------------------------------------------------------
  const SIDE = [0, 1, 1, 0, 1, 0, 0, 1];                       // 1-8-4-3-6-5-7-2: which pipe each firing goes down
  const LUNG = [1.0, 0.86, 0.95, 1.07, 0.83, 1.02, 0.91, 0.97];
  /* {n, rough, jit, tau, ring, crack, drive, pops}: a loop of n cycles at rpm */
  function exhaust(sr, rpm, o) {
    const T = 120 / rpm, N = Math.round(T * o.n * sr), out = new Float32Array(N), len = Math.min(N, Math.round(o.tau * 7 * sr));
    let q = o.seed || 7; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
    const w1 = 2 * Math.PI * o.ring / sr, w2 = w1 * 2.63, k1 = Math.exp(-1 / (o.tau * sr)), k2 = Math.exp(-1 / (o.tau * 0.45 * sr)), k3 = Math.exp(-1 / (0.0011 * sr)), a = 0.00055 * sr;
    for (let c = 0; c < o.n; c++) for (let k = 0; k < 8; k++) {
      const s = SIDE[k], pop = o.pops && r() < o.pops ? 1.8 + r() * 1.6 : 1;
      const amp = LUNG[k] * (s ? 0.72 : 1) * (1 + (r() - 0.5) * o.rough) * pop, at = Math.round((c + (k + (r() - 0.5) * o.jit) / 8) * T * sr + (s ? 0.0006 * sr : 0)) + N;
      let e1 = 1, e2 = 1, e3 = 1;
      for (let i = 0; i < len; i++) {
        const push = i / a * Math.exp(1 - i / a);
        out[(at + i) % N] += amp * (push * 0.9 + e1 * Math.sin(w1 * i) * 0.75 + e2 * Math.sin(w2 * i + 0.6) * 0.34 + e3 * (r() * 2 - 1) * o.crack * pop);
        e1 *= k1; e2 *= k2; e3 *= k3;
      }
    }
    const level = () => { let m = 0; for (let i = 0; i < N; i++) m += out[i]; m /= N; for (let i = 0; i < N; i++) out[i] -= m; };
    level(); for (let i = 0; i < N; i++) out[i] = Math.tanh(out[i] * o.drive); level();
    let e = 0; for (let i = 0; i < N; i++) e += out[i] * out[i];
    const g = 0.24 / Math.sqrt(e / N); for (let i = 0; i < N; i++) out[i] = clamp(out[i] * g, -1, 1);
    return out;
  }
  const HI = 6500, LO = 2300;
  const NOTE = {
    on: [HI, { n: 34, rough: 0.16, jit: 0.05, tau: 0.0042, ring: 165, crack: 0.70, drive: 0.55, seed: 11 }],
    off: [HI, { n: 34, rough: 0.55, jit: 0.13, tau: 0.0034, ring: 120, crack: 0.18, drive: 0.45, pops: 0.035, seed: 29 }],
    idle: [LO, { n: 16, rough: 0.50, jit: 0.12, tau: 0.0085, ring: 92, crack: 0.35, drive: 0.6, seed: 53 }],
  };

  let ctx = null, muted = false, B = null, G = null, own = null, others = [], phone = false, clock = 0, busy = 0, news = -1, world = null;
  const cam = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, set: false }, P = { d: 0, pan: 0, back: 0 };

  function buf(data) { const b = ctx.createBuffer(1, data.length, ctx.sampleRate); b.copyToChannel ? b.copyToChannel(data, 0) : b.getChannelData(0).set(data); return b; }
  function loop(b, to, rate) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.loop = true; s.playbackRate.value = rate || 1; g.gain.value = 0; s.connect(g); g.connect(to); s.start(0, Math.random() * b.duration); return { s, g: g.gain, r: s.playbackRate }; }
  function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  function biq(type, f, q, to) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
  function pan(to) { if (!ctx.createStereoPanner) { const g = gain(1, to); g._p = null; return g; } const p = ctx.createStereoPanner(); p.connect(to); p._p = p.pan; return p; }
  // a parameter eased to a value; a value it already has costs nothing
  function set(p, v, k) { if (!p || Math.abs(v - (p._v == null ? 1e9 : p._v)) < Math.abs(v) * 0.004 + 1e-5) return; p._v = v; p.setTargetAtTime(v, ctx.currentTime, k || 0.04); }

  // ---- a car's voice ------------------------------------------------------------------------
  function Voice(to) {
    this.pan = pan(to); this.out = gain(0, this.pan); this.lp = biq("lowpass", 2000, 0.8, this.out); this.body = biq("peaking", 190, 0.9, this.lp); this.body.gain.value = 5;
    this.beat = gain(1, this.body);                                        // where a missing cylinder is missing from
    this.on = loop(B.on, this.beat); this.off = loop(B.off, this.beat); this.idle = loop(B.idle, this.beat);
    this.lfo = null; this.car = null; this.back = 0;
  }
  Voice.prototype.play = function (car, vol, hz, dop, snap) {
    const M = car.motor, pw = car.real ? car.real.power : 1, rpm = Math.max(700, car.rpm || 900), thr = clamp(car.throttle || 0, 0, 1), k = snap ? 0.001 : 0.035;
    const fire = pw <= 0 ? 0 : pw < 0.3 ? 0.55 : 1, low = clamp((4300 - rpm) / 2200, 0, 1), cut = car._shiftT > 0 ? 0.3 : 1;
    set(this.on.r, rpm / HI * dop, k); set(this.off.r, rpm / HI * dop, k); set(this.idle.r, rpm / LO * dop, k);
    const push = thr * cut * (0.72 + 0.28 * clamp(rpm / 9000, 0, 1));
    set(this.on.g, push * (1 - low * 0.8) * fire, 0.03); set(this.off.g, (0.44 - 0.30 * push) * (1 - low) * fire, 0.05); set(this.idle.g, low * (0.55 + 0.45 * thr) * fire, 0.06);
    set(this.lp.frequency, clamp(hz * (0.42 + 0.58 * thr) * (0.6 + rpm / 16000), 180, 15000), 0.05); set(this.out.gain, vol, snap ? 0.12 : 0.05);
    if (M && M.cyl < 8 && !this.lfo) { const o = ctx.createOscillator(), g = gain(0, this.beat.gain); o.type = "sawtooth"; o.connect(g); o.start(); this.lfo = { f: o.frequency, g: g.gain }; }
    if (this.lfo) { set(this.lfo.f, rpm / 120 * dop, k); set(this.lfo.g, M && M.cyl < 8 ? 0.38 : 0, 0.05); }
    const F = car.fx; if (F && F.backfire > 0.7 && this.back <= 0 && vol > 0.03) { this.back = 0.25; crackle(vol, this.pan._p ? this.pan._p.value : 0); }
  };

  // ---- short things ---------------------------------------------------------------------------
  function hold(src, t, dur) { busy++; src.onended = () => { busy--; }; src.stop(t + dur); }
  function grit(to, t, dur, type, f0, f1, q, g) {                       // a piece of noise through a moving filter
    if (busy > 70) return;
    const s = ctx.createBufferSource(), f = biq(type, f0, q), a = ctx.createGain(); s.buffer = B.noise;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + Math.min(0.004, dur * 0.2)); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(a); a.connect(to); s.start(t, Math.random() * 1.5); hold(s, t, dur + 0.02);
  }
  function knock(to, t, dur, f0, f1, g, type) {                          // something with a note in it
    if (busy > 70) return;
    const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(g, t + 0.003); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a); a.connect(to); o.start(t); hold(o, t, dur + 0.02);
  }
  function crackle(vol, side) {
    const p = pan(G.bus), t = ctx.currentTime, r = Math.random; if (p._p) p._p.value = side;
    let at = t + 0.02; const n = 2 + (r() * 4 | 0);
    for (let i = 0; i < n; i++) { grit(p, at, 0.035 + r() * 0.03, "lowpass", 3200, 500, 1, vol * (0.7 + r())); knock(p, at, 0.05, 150, 60, vol * 0.8); at += 0.035 + r() * 0.07; }
  }

  /* where a thing is from the ears: metres, left to right, how far behind */
  function where(x, y, z, E) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z, d = Math.hypot(dx, dy, dz) || 1e-3;
    P.d = d; P.pan = clamp((dx * E[0] + dy * E[1] + dz * E[2]) / d, -1, 1) * clamp(d / 4, 0, 1) * 0.9; P.back = clamp((dx * E[8] + dy * E[9] + dz * E[10]) / d, 0, 1);
    return P;
  }

  function event(e, me, E) {
    where(e.x, e.y + 0.5, e.z, E); const mine = e.car === me, d = mine ? 2 : P.d, g = 1 / (1 + d / 11); if (g < 0.045) return;
    const p = pan(G.bus), lp = biq("lowpass", 16000 / (1 + d / 28), 0.5, p), r = Math.random, t = ctx.currentTime + 0.01 + d / C; if (p._p) p._p.value = mine ? P.pan * 0.4 : P.pan;
    if (e.kind === "hit") {
      const k = clamp(e.mag / 16, 0, 1), wall = !e.other, v = g * (0.30 + 0.9 * k);
      knock(lp, t, 0.11 + 0.22 * k, wall ? 105 : 135, 40, v); grit(lp, t, 0.06 + 0.36 * k, "lowpass", 3400, 260, 0.7, v * 0.9);
      const n = 1 + 9 * k | 0; for (let i = 0; i < n; i++) grit(lp, t + r() * (0.05 + 0.26 * k), 0.018 + r() * 0.045, "bandpass", 700 + r() * 2300, 500, 3, v * (0.5 + r() * 0.7));       // sheet metal folding
      if (wall && k > 0.12) { grit(lp, t, 0.25 + 0.4 * k, "bandpass", 412, 396, 22, v * 1.6); grit(lp, t, 0.2 + 0.3 * k, "bandpass", 655, 640, 26, v * 1.1); }                              // the steel face rings
      if (k > 0.5) for (let i = 0; i < 9; i++) knock(lp, t + 0.12 + r() * r() * 1.1, 0.03 + r() * 0.05, 2400 + r() * 4200, 2200, v * 0.05, "triangle");
    } else if (e.kind === "wall") G.scr = { t: 0.22, car: e.car, g: 0.8 };
    else if (e.kind === "flat") { knock(lp, t, 0.13, 120, 38, g * 1.1); grit(lp, t, 0.10, "lowpass", 5200, 380, 0.8, g * 1.2); grit(lp, t + 0.05, 0.5, "highpass", 2600, 1500, 0.7, g * 0.22); }
    else if (e.kind === "part") { let at = t, gap = 0.05 + r() * 0.05; for (let i = 0; i < 7; i++) { grit(lp, at, 0.05, "bandpass", 700 + r() * 1100, 420, 5, g * 0.9 * Math.pow(0.8, i)); knock(lp, at, 0.05, 240 + r() * 160, 170, g * 0.28 * Math.pow(0.8, i), "triangle"); at += gap * (0.7 + r() * 0.8); gap *= 1.12; } }
    else if (e.kind === "over") { const gap = clamp(2.8 / Math.max(6, Math.abs(e.car.speed)), 0.03, 0.4), v = g * (0.4 + 0.5 * e.mag); for (let i = 0; i < 2; i++) { knock(lp, t + i * gap, 0.09, 95, 45, v); grit(lp, t + i * gap, 0.06, "bandpass", 1300, 600, 2, v); } }
    else if (e.kind === "blow") {
      knock(lp, t, 0.32, 92, 30, g * 1.3); grit(lp, t, 0.7, "lowpass", 2600, 110, 0.7, g * 1.2);
      let at = t + 0.12; for (let i = 0; i < 12; i++) { grit(lp, at, 0.03, "bandpass", 1500 + r() * 1700, 900, 7, g * 0.8 * Math.pow(0.86, i)); at += 0.045 + i * 0.008 + r() * 0.03; }           // a rod going round in the pan
    } else if (e.kind === "cylinder") { knock(lp, t, 0.08, 170, 60, g * 0.6); grit(lp, t, 0.07, "lowpass", 2400, 400, 1, g * 0.6); }
  }

  // ---- the page's handle -----------------------------------------------------------------------
  function make() {
    const sr = ctx.sampleRate; phone = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 700;
    B = {}; for (const k in NOTE) B[k] = buf(exhaust(sr, NOTE[k][0], NOTE[k][1]));
    const nz = new Float32Array(sr * 2); let s = 1; for (let i = 0; i < nz.length; i++) { s = (s * 16807) % 2147483647; nz[i] = s / 1073741823.5 - 1; } B.noise = buf(nz);
    // six motors that are not quite together, for whoever is too far off to be told apart
    const n = sr * 2, far = new Float32Array(n), one = exhaust(sr, HI, NOTE.on[1]);
    for (const [turns, g, o] of [[3, 0.5, 0], [3.5, 0.45, 9000], [2.6, 0.4, 3000], [3.2, 0.5, 21000], [2.9, 0.42, 14000], [3.8, 0.36, 5000]]) { const L = one.length, st = Math.round(turns * n / L) * L / n; for (let i = 0; i < n; i++) far[i] += one[((i * st + o) | 0) % L] * g; }
    B.far = buf(far);

    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16; comp.connect(ctx.destination);
    G = { scr: { t: 0, car: null, g: 0 } }; G.master = gain(muted ? 0 : 0.62, comp); G.bus = gain(1, G.master);
    // the bowl: late, long and dull
    const cv = ctx.createConvolver(), secs = phone ? 0.8 : 1.7, ir = ctx.createBuffer(phone ? 1 : 2, sr * secs | 0, sr);
    for (let c = 0; c < ir.numberOfChannels; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, x = t < 0.045 ? 0 : (Math.random() * 2 - 1) * Math.exp(-t * 3.6 / secs * 1.3); y += (x - y) * (0.34 - 0.2 * t / secs); d[i] = y; } }
    cv.buffer = ir; const send = gain(0.55, cv); G.bus.connect(send); G.wet = gain(0.34, G.master); cv.connect(G.wet);

    own = new Voice(G.bus);
    G.dly = ctx.createDelay(0.08); G.dPan = pan(G.bus); G.dG = gain(0, G.dPan); own.lp.connect(G.dly); G.dly.connect(biq("lowpass", 3400, 0.6, G.dG));
    others = []; for (let i = 0; i < (phone ? 2 : 4); i++) others.push(new Voice(G.bus));
    G.farP = pan(G.bus); G.farL = biq("lowpass", 1400, 0.6, G.farP); G.far = loop(B.far, G.farL);

    const nv = (type, f, q, to) => { const b = biq(type, f, q, to || G.bus), l = loop(B.noise, b); l.f = b.frequency; return l; };
    G.road = nv("lowpass", 260, 0.6); G.wind = nv("bandpass", 700, 0.5);
    G.sqF = nv("bandpass", 960, 11); G.sqR = nv("bandpass", 720, 9); G.sqP = pan(G.bus); G.sqO = nv("bandpass", 820, 8, G.sqP);
    G.grP = pan(G.bus); G.grind = nv("bandpass", 2700, 1.6, G.grP); G.sing = nv("bandpass", 1900, 14);
    G.slapG = gain(0, G.bus); G.slap = nv("lowpass", 420, 1.5, G.slapG); const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = 5; G.slapA = gain(0, G.slapG.gain); o.connect(G.slapA); o.start(); G.slapF = o.frequency;
    const wh = ctx.createOscillator(); wh.type = "triangle"; G.whF = wh.frequency; G.wh = gain(0, G.bus); wh.connect(G.wh); wh.start();
  }

  const near = [];
  const A = {
    exhaust, NOTE,
    start() {
      if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); make(); if (ctx.state === "suspended") ctx.resume();
    },
    mute(m) { muted = m; if (ctx) G.master.gain.setTargetAtTime(m ? 0 : 0.62, ctx.currentTime, 0.05); },
    beep(go) { if (!ctx) return; const t = ctx.currentTime, f = go ? 1320 : 880; knock(G.master, t, go ? 0.6 : 0.24, f, f, 0.24); grit(G.master, t, 0.02, "bandpass", 1800, 1200, 2, 0.12); },
    update(car, entries, camera, dt) {
      if (!ctx || muted || !(dt > 0)) return;
      clock += dt; own.back -= dt; for (const v of others) v.back -= dt;
      const E = camera.matrixWorld.elements, x = camera.position.x, y = camera.position.y, z = camera.position.z;
      if (!cam.set || Math.hypot(x - cam.x, y - cam.y, z - cam.z) > 12) { cam.vx = car.vel.x; cam.vy = 0; cam.vz = car.vel.z; cam.set = true; }                              // a cut, not a flight
      else { const k = Math.min(1, dt * 6); cam.vx += ((x - cam.x) / dt - cam.vx) * k; cam.vy += ((y - cam.y) / dt - cam.vy) * k; cam.vz += ((z - cam.z) / dt - cam.vz) * k; }
      cam.x = x; cam.y = y; cam.z = z;

      // ---- you
      const v = Math.abs(car.speed || 0), W = car.wheels, dOwn = Math.hypot(car.pos.x - x, car.pos.y + 0.6 - y, car.pos.z - z), inside = dOwn < 1.9, watching = dOwn > 40;
      own.play(car, watching ? 0.5 / (1 + dOwn / 14) : inside ? 0.50 : 0.42, inside ? 2600 : watching ? 5000 : 7800, 1); set(own.body.gain, inside ? 9 : 5, 0.2);
      if (own.pan._p) set(own.pan._p, watching ? where(car.pos.x, car.pos.y, car.pos.z, E).pan : inside ? 0.12 : 0, 0.1);
      const gap = Math.max(0.2, WALL_U - (car.u || 0) - 1), hard = car.u > -12 ? clamp(1 - gap / 8, 0, 1) : 0;
      set(G.dly.delayTime, clamp(2 * gap / C + 0.0015, 0.001, 0.07), 0.05); set(G.dG.gain, hard * hard * 0.6, 0.08);
      if (G.dPan._p) set(G.dPan._p, clamp(-(Math.cos(car.yaw) * E[0] - Math.sin(car.yaw) * E[2]) * 0.8, -0.8, 0.8), 0.1);
      set(G.whF, (car.rpm || 900) * 0.187, 0.03); set(G.wh.gain, inside && v > 4 ? 0.012 + 0.014 * (car.throttle || 0) : 0, 0.1);

      // ---- what she runs on
      let sf = 0, sr = 0, slap = 0, rim = 0, sing = 0;
      if (W) for (let i = 0; i < 4; i++) { const w = W[i], s = w.onGrass ? 0 : w.slip || 0; if (i < 2) sf = Math.max(sf, s); else sr = Math.max(sr, s); if (w.flat) slap = 1; if (w.rim || w.broke) rim = 1; sing = Math.max(sing, w.rub || 0); }
      const roll = clamp(v / 9, 0, 1), k = watching ? 0.25 : 1;
      set(G.sqF.g, sf > 0.42 ? Math.min(0.9, (sf - 0.42) * 1.5) * roll * k : 0, 0.05); set(G.sqF.f, 900 + sf * 330 + 26 * Math.sin(clock * 23), 0.03);
      set(G.sqR.g, sr > 0.42 ? Math.min(1, (sr - 0.42) * 1.6) * roll * k : 0, 0.05); set(G.sqR.f, 640 + sr * 300 + 34 * Math.sin(clock * 17), 0.03);
      set(G.road.g, clamp(v / 85, 0, 1) * (inside ? 0.55 : 0.32) * k, 0.1); set(G.road.f, 130 + v * 5, 0.1);
      const air = clamp(v / 80, 0, 1.1); set(G.wind.g, air * air * (1 - 0.72 * (car.draft || 0)) * (inside ? 0.30 : 0.22) * k, 0.18); set(G.wind.f, 380 + v * 11, 0.1);
      set(G.sing.g, sing > 0.06 && v > 8 ? Math.min(0.8, sing * 1.1) * k : 0, 0.08); set(G.sing.f, 1200 + v * 16, 0.08);
      const slapV = slap && v > 1.5 && !watching ? (rim ? 0.35 : 0.8) * clamp(v / 16, 0.2, 1) : 0; set(G.slapF, Math.max(0.8, v / 2.1), 0.05); set(G.slap.g, slapV ? 1 : 0, 0.05); set(G.slapG.gain, slapV * 0.5, 0.05); set(G.slapA.gain, slapV * 0.5, 0.05);

      // ---- them: nearest first, and a car keeps its voice until it is well out of it
      near.length = 0; let rest = 0, rx = 0, sqV = 0, sqX = 0, grV = 0, grX = 0;
      if ((rim || car.fx && car.fx.drag) && v > 3) grV = 0.55 * clamp(v / 25, 0.2, 1) * k;
      for (let i = 0; i < entries.length; i++) {
        const c = entries[i].car; if (!c || c === car) continue;
        where(c.pos.x, c.pos.y + 0.5, c.pos.z, E); c._ear = P.d; near.push(c); const w = c.wheels, g = 1 / (1 + P.d / 9), cv = Math.abs(c.speed || 0);
        if (w && cv > 4) {
          const s = (Math.max(w[0].slip, w[1].slip, w[2].slip, w[3].slip) - 0.5) * 1.3 * g; if (s > sqV) { sqV = s; sqX = P.pan; }
          const m = (w[0].rim || w[1].rim || w[2].rim || w[3].rim || c.fx.drag ? 0.6 : 0) * g; if (m > grV) { grV = m; grX = P.pan; }
        }
      }
      G.scr.t -= dt; if (G.scr.t > 0 && G.scr.car) { const c = G.scr.car, me = c === car; where(c.pos.x, c.pos.y, c.pos.z, E); const g = G.scr.g * (me ? 0.8 * k : 1 / (1 + P.d / 9)) * clamp(Math.abs(c.speed) / 20, 0.15, 1); if (g > grV) { grV = g; grX = me ? P.pan * 0.5 : P.pan; } }
      set(G.sqO.g, Math.min(0.9, sqV), 0.06); if (G.sqP._p) set(G.sqP._p, sqX, 0.05); set(G.sqO.f, 700 + sqV * 300 + 40 * Math.sin(clock * 19), 0.04);
      set(G.grind.g, grV, 0.03); set(G.grind.f, 1900 + 1500 * (0.5 + 0.5 * Math.sin(clock * 47) * Math.sin(clock * 13)), 0.02); if (G.grP._p) set(G.grP._p, grX, 0.05);

      near.sort((a, b) => a._ear - b._ear); const N = others.length, edge = near.length > N ? near[N - 1]._ear * 1.3 + 2 : 1e9;
      for (const q of others) if (q.car && (near.indexOf(q.car) < 0 || q.car._ear > edge)) q.car = null;
      for (let i = 0; i < near.length; i++) {
        const c = near[i]; let q = null; for (const o of others) if (o.car === c) q = o;
        let fresh = false; if (!q && i < N) for (const o of others) if (!o.car) { q = o; o.car = c; fresh = true; break; }
        if (!q) { const g = (c.real && c.real.power <= 0 ? 0 : 1) / (1 + c._ear * c._ear / 900); rest += g; rx += where(c.pos.x, c.pos.y, c.pos.z, E).pan * g; continue; }
        where(c.pos.x, c.pos.y + 0.4, c.pos.z, E); const d = P.d, ux = (c.pos.x - x) / d, uy = (c.pos.y + 0.4 - y) / d, uz = (c.pos.z - z) / d;
        const away = (c.vel.x - cam.vx) * ux - cam.vy * uy + (c.vel.z - cam.vz) * uz, dop = clamp(C / (C + away), 0.72, 1.38);
        const tail = 1 + 0.35 * clamp(ux * Math.sin(c.yaw) + uz * Math.cos(c.yaw), -0.6, 1);                                           // the pipes point back at whoever is behind him
        q.play(c, 0.62 * tail / (1 + Math.pow(d / 6.5, 1.25)) * (inside ? 0.75 : 1), 9000 / (1 + d / 45) * (1 - 0.35 * P.back) * (inside ? 0.6 : 1), dop, fresh);
        if (q.pan._p) set(q.pan._p, P.pan, fresh ? 0.002 : 0.05);
      }
      for (const q of others) if (!q.car) set(q.out.gain, 0, 0.12);
      const lead = near.length ? near[near.length - 1] : car; set(G.far.r, clamp((lead.rpm || 6000) / 6500, 0.3, 1.5), 0.3); set(G.far.g, Math.min(0.30, rest * 0.16), 0.2); if (G.farP._p) set(G.farP._p, rest > 0 ? clamp(rx / rest, -0.8, 0.8) : 0, 0.2);

      // ---- what just happened
      const w = car.world; if (!w) return;
      if (w !== world || news < 0) { world = w; news = w.newsSeq; }
      for (let i = Math.max(news, w.newsSeq - 32); i < w.newsSeq; i++) { const e = w.news[i % 32]; if (e && e.car) event(e, car, E); }
      news = w.newsSeq;
    },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = A;
  if (root) { const CBZ = root.CBZ = root.CBZ || {}; CBZ.race = CBZ.race || {}; CBZ.race.audio = A; }
})(typeof window !== "undefined" ? window : null);
