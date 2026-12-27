/* ============================================================
   systems/prisonsound.js — WHAT THE PRISON'S MACHINES AND WATER SOUND LIKE.

   The jail was silent between voices. A boiler house with three boilers in
   it, a laundry, a kitchen on the boil, showers: none of them made a sound,
   and a door on rollers went from open to shut without a rumble.

   EVERYTHING HERE COMES FROM A THING. There is no bed of "prison ambience":
   a source is registered where its machine stands, at the level that machine
   is running at, and when it stops it is quiet. Whoever owns the machine
   calls:

       const s = CBZ.prisonHum.add({ kind, x, y, z, ref, vol, level(), rate });
       CBZ.prisonHum.remove(s);
       CBZ.prisonHum.once(kind, x, y, z, { dur, vol, rate, ref, rise, fall });
       CBZ.prisonRumble(x, y, z, dur, pitch)       a leaf running on its track

   `level` is asked four times a second and answers 0..1. `ref` is the
   distance at which half of it is left. Five voices are shared by all of
   them (four on a phone): the loudest at the player's ear get one. A wall
   between takes the top off and most of the level, the way it does for
   every other sound in the world (systems/audio.js acousticPath).

   NO RECORDINGS. Each kind is a couple of seconds of noise and tone shaped
   here the first time that kind is heard, and joined end to end without a
   click. Nothing is downloaded and the first one is on time.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;

  /* ---- 1. THE LOOPS ------------------------------------------------------ */
  const RATE = 22050;
  let seed = 48271;
  const rnd = function () { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const noise = function (n) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = rnd() * 2 - 1; return a; };
  function low(a, hz) { const k = 1 - Math.exp(-2 * Math.PI * hz / RATE); let y = 0; for (let i = 0; i < a.length; i++) { y += (a[i] - y) * k; a[i] = y; } return a; }
  function high(a, hz) { const k = 1 - Math.exp(-2 * Math.PI * hz / RATE); let y = 0; for (let i = 0; i < a.length; i++) { y += (a[i] - y) * k; a[i] -= y; } return a; }
  const band = function (a, lo, hi) { return high(low(low(a, hi), hi), lo); };
  function level(a, rms) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; const k = rms / Math.sqrt(s / a.length || 1e-9); for (let i = 0; i < a.length; i++) a[i] *= k; return a; }
  // short sounds strewn through a loop: a drop, a bubble, a knock
  function grains(a, count, make) {
    for (let g = 0; g < count; g++) {
      const at = (rnd() * a.length) | 0, m = make();
      for (let i = 0; i < m.n; i++) { const p = at + i; a[p < a.length ? p : p - a.length] += m.f(i / RATE, i / m.n); }
    }
    return a;
  }
  const mix = function (a, b, k) { for (let i = 0; i < a.length; i++) a[i] += b[i] * k; return a; };
  const S = function (sec) { return Math.round(sec * RATE); };
  const TAU = Math.PI * 2;
  /* A tone in a loop has to come round exactly: every frequency is snapped to
     a whole number of turns of the loop it is in. */
  const tone = function (a, list) {
    const n = a.length;
    for (const t of list) { const w = Math.round(t[0] * n / RATE) * TAU / n, ph = rnd() * TAU; for (let i = 0; i < n; i++) a[i] += Math.sin(i * w + ph) * t[1]; }
    return a;
  };
  const swell = function (a, turns, depth, sharp) {
    const n = a.length, w = turns * TAU / n;
    for (let i = 0; i < n; i++) { let v = 0.5 + 0.5 * Math.sin(i * w); if (sharp) v = Math.pow(v, sharp); a[i] *= 1 - depth + depth * v; }
    return a;
  };
  const MAKE = {
    // a gas burner in a steel shell: a roar with the flame's flutter in it
    boiler: function () { const a = level(low(low(noise(S(2.4)), 210), 420), 0.20); swell(a, 17, 0.28); return tone(a, [[50, 0.05], [100, 0.07], [149, 0.02]]); },
    // blades going past the frame
    fan: function () { const a = level(band(noise(S(2.0)), 160, 1100), 0.13); swell(a, 26, 0.34); return tone(a, [[92, 0.05], [184, 0.028], [50, 0.03]]); },
    // a drum turning with a wet load that falls once a turn
    washer: function () {
      const n = S(2.2), a = level(low(noise(n), 260), 0.05);
      tone(a, [[100, 0.05], [147, 0.02]]);
      for (let k = 0; k < 2; k++) { const at = (k + 0.15) * n / 2, b = level(low(noise(S(0.42)), 620), 0.30); for (let i = 0; i < b.length; i++) { const t = i / b.length; a[Math.floor(at + i) % n] += b[i] * Math.pow(1 - t, 2.2) * Math.min(1, t * 30); } }
      return a;
    },
    fridge: function () { const a = level(low(noise(S(1.6)), 320), 0.02); return tone(a, [[50, 0.07], [100, 0.08], [150, 0.03], [250, 0.012]]); },
    // a pan at a rolling boil
    boil: function () {
      const a = level(low(noise(S(2.4)), 380), 0.05);
      return grains(a, 120, function () { const f = 180 + rnd() * 420, d = 0.03 + rnd() * 0.06, g = 0.05 + rnd() * 0.12; return { n: S(d), f: function (t, k) { return Math.sin(TAU * f * t * (1 + k * 0.6)) * g * (1 - k) * Math.min(1, k * 9); } }; });
    },
    steam: function () { const a = level(high(noise(S(1.8)), 3400), 0.12); return swell(a, 5, 0.16); },
    // a tap into a steel bowl
    tap: function () {
      const a = level(band(noise(S(1.9)), 900, 4200), 0.10);
      return grains(a, 70, function () { const f = 700 + rnd() * 1500, g = 0.03 + rnd() * 0.07; return { n: S(0.035), f: function (t, k) { return Math.sin(TAU * f * t) * g * (1 - k) * (1 - k); } }; });
    },
    // forty jets on a wet floor
    shower: function () {
      const a = level(band(noise(S(2.3)), 700, 6500), 0.13);
      return grains(a, 420, function () { const g = 0.05 + rnd() * 0.10; return { n: S(0.006 + rnd() * 0.008), f: function (t, k) { return (rnd() * 2 - 1) * g * (1 - k); } }; });
    },
    // three litres going down a hole
    flush: function () { const a = level(band(noise(S(2.1)), 160, 1700), 0.20); mix(a, level(low(noise(a.length), 130), 0.12), 1); return swell(a, 11, 0.42); },
    // the cistern (here: the valve in the wall) filling again
    refill: function () { const a = level(band(noise(S(1.7)), 1800, 5200), 0.09); return tone(a, [[1240, 0.010], [1860, 0.006]]); },
    // water over an edge on to concrete
    spill: function () {
      const a = level(band(noise(S(2.0)), 500, 3600), 0.07);
      return grains(a, 150, function () { const f = 420 + rnd() * 1300, g = 0.05 + rnd() * 0.12; return { n: S(0.05), f: function (t, k) { return Math.sin(TAU * f * t * (1 + k)) * g * (1 - k) * (1 - k); } }; });
    },
    // a tube whose ballast is going: twice the mains and all its overtones
    buzz: function () { const l = []; for (let h = 1; h < 16; h++) l.push([100 * h, 0.075 / Math.pow(h, 0.72) * (h % 2 ? 1 : 0.7)]); const a = tone(new Float32Array(S(1.0)), l); return mix(a, level(high(noise(a.length), 2600), 0.02), 1); },
    // two steel wheels on a steel rail, and the joints in it
    rumble: function () {
      const a = level(band(noise(S(1.6)), 90, 760), 0.24); tone(a, [[61, 0.05], [118, 0.04]]);
      return grains(a, 22, function () { const f = 300 + rnd() * 500; return { n: S(0.03), f: function (t, k) { return Math.sin(TAU * f * t) * 0.16 * (1 - k) * (1 - k); } }; });
    },
    drip: function () { const n = S(0.12), a = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / RATE, k = i / n; a[i] = Math.sin(TAU * (980 + 1500 * k) * t) * 0.5 * Math.pow(1 - k, 3) * Math.min(1, k * 40); } return a; },
  };
  const bufs = {};
  function buffer(ctx, kind) {
    if (bufs[kind]) return bufs[kind];
    const make = MAKE[kind]; if (!make) return null;
    let a = make();
    if (kind !== "drip") {
      // the filters do not know it is a loop: fold the last 60 ms over the first
      const f = S(0.06), n = a.length - f, b = new Float32Array(n);
      b.set(a.subarray(0, n));
      for (let i = 0; i < f; i++) { const k = i / f; b[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k); }
      a = b;
    }
    for (let i = 0; i < a.length; i++) a[i] = a[i] > 1 ? 1 : a[i] < -1 ? -1 : a[i];
    const B = ctx.createBuffer(1, a.length, RATE); B.getChannelData(0).set(a);
    return (bufs[kind] = B);
  }

  /* ---- 2. WHERE THE EAR IS ----------------------------------------------- */
  const LAID = [];                                   // every registered source
  const WING = { x0: -16, x1: 16, z0: -44, z1: -8 };
  const inHall = function (x, z) { return x > WING.x0 && x < WING.x1 && z > WING.z0 && z < WING.z1; };
  function ears() {
    const g = CBZ.game, p = CBZ.player && CBZ.player.pos;
    if (!g || g.mode !== "escape" || g.state !== "playing" || !p) return null;
    if (CBZ.soundOn && !CBZ.soundOn()) return null;
    const c = CBZ.getAudioCtx && CBZ.getAudioCtx();
    return c && c.state === "running" ? c : null;
  }
  const near = function (d, ref) { return 1 / (1 + (d / ref) * (d / ref)); };
  function dist(s) { const p = CBZ.player.pos; return Math.hypot(s.x - p.x, (s.y == null ? 1 : s.y) - (p.y + 1.6), s.z - p.z); }
  function side(s, d) {
    const m = CBZ.camera && CBZ.camera.matrixWorld && CBZ.camera.matrixWorld.elements, p = CBZ.player.pos;
    return m ? Math.max(-0.86, Math.min(0.86, 0.86 * ((s.x - p.x) * m[0] + (s.z - p.z) * m[2]) / Math.max(1.8, d))) : 0;
  }
  function walled(s, d) {
    const p = CBZ.player.pos;
    return d > 2 && !!(CBZ.wallBetween && CBZ.wallBetween(p.x, p.z, s.x, s.z, (p.y || 0) + 1.3));
  }
  // the cell house answers: two slaps off block walls, losing their top each time
  let hall = null;
  function hallSend(ctx, bus) {
    if (hall && hall.ctx === ctx) return hall.input;
    const input = ctx.createGain(), d1 = ctx.createDelay(0.5), d2 = ctx.createDelay(0.5), lp = ctx.createBiquadFilter(), fb = ctx.createGain(), out = ctx.createGain();
    input.gain.value = 0.42; d1.delayTime.value = 0.083; d2.delayTime.value = 0.137; lp.type = "lowpass"; lp.frequency.value = 1900; fb.gain.value = 0.46; out.gain.value = 0.7;
    input.connect(d1); d1.connect(lp); lp.connect(d2); d2.connect(fb); fb.connect(d1); lp.connect(out); d2.connect(out); out.connect(bus);
    hall = { ctx: ctx, input: input };
    return input;
  }
  function chain(ctx, bus, s) {
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    g.gain.value = 0.0001; lp.type = "lowpass"; lp.Q.value = 0.5; lp.frequency.value = 16000;
    lp.connect(g);
    if (pan) { g.connect(pan); pan.connect(bus); } else g.connect(bus);
    if (inHall(s.x, s.z)) (pan || g).connect(hallSend(ctx, bus));
    return { g: g, lp: lp, pan: pan, input: lp };
  }

  /* ---- 3. THE STANDING SOURCES ------------------------------------------- */
  const VOICES = CBZ.isMobileDevice ? 4 : 5;
  const live = [];                                   // { s, src, c, want }
  function start(ctx, s) {
    const bus = CBZ.audioLoopBus && CBZ.audioLoopBus(), B = buffer(ctx, s.kind);
    if (!bus || !B) return null;
    const c = chain(ctx, bus, s), src = ctx.createBufferSource();
    src.buffer = B; src.loop = true; src.playbackRate.value = s.rate || 1;
    src.connect(c.input); src.start(0, rnd() * B.duration);
    const v = { s: s, src: src, c: c };
    live.push(v); return v;
  }
  function stop(ctx, v, fade) {
    const i = live.indexOf(v); if (i >= 0) live.splice(i, 1);
    const t = ctx.currentTime;
    try { v.c.g.gain.cancelScheduledValues(t); v.c.g.gain.setTargetAtTime(0.0001, t, fade / 3); v.src.stop(t + fade + 0.1); } catch (e) {}
    v.src.onended = function () { try { v.src.disconnect(); v.c.input.disconnect(); v.c.g.disconnect(); if (v.c.pan) v.c.pan.disconnect(); } catch (e) {} };
  }
  const heard = [];
  let tick = 0;
  function mixNow(ctx) {
    heard.length = 0;
    for (let i = 0; i < LAID.length; i++) {
      const s = LAID[i], d = dist(s);
      s._k = 0;
      if (d > s.ref * 9) continue;
      let lv = 1;
      if (s.level) { try { lv = +s.level() || 0; } catch (e) { lv = 0; } }
      if (lv <= 0.004) continue;
      s._d = d; s._lv = lv > 1 ? 1 : lv; s._k = s.vol * s._lv * near(d, s.ref);
      if (s._k > 0.006) heard.push(s);
    }
    heard.sort(function (a, b) { return b._k - a._k; });
    if (heard.length > VOICES) heard.length = VOICES;
    for (let i = live.length - 1; i >= 0; i--) if (heard.indexOf(live[i].s) < 0) stop(ctx, live[i], 0.5);
    const t = ctx.currentTime;
    for (let i = 0; i < heard.length; i++) {
      const s = heard[i];
      let v = null;
      for (let k = 0; k < live.length; k++) if (live[k].s === s) { v = live[k]; break; }
      if (!v) v = start(ctx, s);
      if (!v) continue;
      const blocked = walled(s, s._d);
      v.c.g.gain.setTargetAtTime(Math.max(0.0001, s._k * (blocked ? 0.35 : 1)), t, 0.16);
      v.c.lp.frequency.setTargetAtTime(blocked ? 900 : 16000 / (1 + s._d / 22), t, 0.16);
      if (v.c.pan) v.c.pan.pan.setTargetAtTime(side(s, s._d), t, 0.1);
      if (s.rateOf) v.src.playbackRate.setTargetAtTime(s.rateOf(), t, 0.2);
    }
  }
  CBZ.onAlways(97.2, function (dt) {
    const ctx = ears();
    if (!ctx) {
      if (live.length) { const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); if (c) while (live.length) stop(c, live[live.length - 1], 0.25); else live.length = 0; }
      return;
    }
    tick -= dt || 0.016;
    if (tick > 0) return;
    tick = 0.25;
    mixNow(ctx);
  });

  /* ---- 4. ONCE ------------------------------------------------------------ */
  let going = 0;
  function once(kind, x, y, z, o) {
    const ctx = ears(); if (!ctx || going > 10) return false;
    o = o || {};
    const s = { x: x, y: y, z: z }, d = dist(s), ref = o.ref || 5;
    let k = (o.vol == null ? 0.5 : o.vol) * near(d, ref);
    if (k < 0.006) return false;
    const bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : CBZ.audioLoopBus && CBZ.audioLoopBus(), B = buffer(ctx, kind);
    if (!bus || !B) return false;
    const blocked = walled(s, d); if (blocked) k *= 0.35;
    const c = chain(ctx, bus, s), src = ctx.createBufferSource(), t = ctx.currentTime + Math.min(0.3, Math.max(0, d - 3) / 343);
    const dur = o.dur || B.duration, rise = o.rise || 0.02, fall = Math.min(dur * 0.8, o.fall || dur * 0.4);
    src.buffer = B; src.loop = dur > B.duration; src.playbackRate.value = o.rate || 1;
    c.lp.frequency.value = blocked ? 900 : 16000 / (1 + d / 22);
    if (c.pan) c.pan.pan.value = side(s, d);
    const g = c.g.gain;
    g.setValueAtTime(0.0001, t); g.linearRampToValueAtTime(k, t + rise);
    g.setValueAtTime(k, Math.max(t + rise, t + dur - fall)); g.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(c.input); src.start(t, src.loop ? rnd() * B.duration : 0); src.stop(t + dur + 0.05);
    going++;
    src.onended = function () { going--; try { src.disconnect(); c.input.disconnect(); c.g.disconnect(); if (c.pan) c.pan.disconnect(); } catch (e) {} };
    return true;
  }
  CBZ.prisonRumble = function (x, y, z, dur, pitch) { return once("rumble", x, y, z, { dur: Math.max(0.2, dur || 1), vol: 0.5, rate: pitch || 1, ref: 7, rise: 0.05, fall: 0.12 }); };

  /* A NOISE BESIDE A NOISE. 1 = nothing covers it, down to 0.45 right beside a
     running tap, a washer or a boiler. entities/guards.js guardHear asks. */
  CBZ.prisonNoiseMask = function (x, z) {
    let sum = 0;
    for (let i = 0; i < LAID.length; i++) {
      const s = LAID[i], d = Math.hypot(s.x - x, s.z - z);
      if (d > 9) continue;
      let lv = 1; if (s.level) { try { lv = +s.level() || 0; } catch (e) { lv = 0; } }
      if (lv > 0) sum += s.vol * Math.min(1, lv) * near(d, 3);
    }
    return 1 - 0.55 * Math.min(1, sum / 0.32);
  };

  function add(o) { const s = { kind: o.kind, x: o.x, y: o.y == null ? 1 : o.y, z: o.z, ref: o.ref || 4, vol: o.vol == null ? 0.4 : o.vol, level: o.level || null, rate: o.rate || 1, rateOf: o.rateOf || null }; LAID.push(s); return s; }
  function remove(s) { const i = LAID.indexOf(s); if (i >= 0) LAID.splice(i, 1); }
  // (the jail is taken down: core/prisonlazy.js. Whoever owns a machine lays it again.)
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { LAID.length = 0; const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); while (live.length) { if (c) stop(c, live[live.length - 1], 0.1); else live.pop(); } });
  CBZ.prisonHum = { add: add, remove: remove, once: once, kinds: Object.keys(MAKE), make: MAKE,
    state: function () { return { laid: LAID.length, live: live.map(function (v) { return v.s.kind; }) }; } };
})();
