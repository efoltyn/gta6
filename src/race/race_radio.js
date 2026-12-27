/* ============================================================
   race/race_radio.js — EVERYTHING YOU HEAR THAT IS NOT AN ENGINE.

   R.sound   the night's own noises, synthesised: air guns, the jack, a car
             dropped off it, a wheel in a wall, forty thousand people, a
             firework. play(name, x, y, z, gain) puts it where it happened:
             as loud and as far to the side as the camera is from it.
   R.radio   two people in your ear. The SPOTTER stands on the roof of the
             stand and says what you cannot see from the seat: who is
             inside, who is coming, which side of the wreck is open. The
             CREW CHIEF has the numbers: fuel, tires, when to come in, what
             the officials want of you. They know when to shut up: one of
             them speaks at a time, whoever has the more urgent thing to say,
             and what is no longer true by the time the air is free is
             never said.

   radio.attach({ S, O, me, hud, liveries, name(e), rival(e) })
   radio.on(kind, data)    race_officials.js's events
   radio.tick(dt)          in the race
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const R = CBZ.race = CBZ.race || {};
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // ================================================================== the sounds
  const S = R.sound = { ready: false };
  let ctx = null, master = null, bus = null, white = null, muted = false, crowd = null, hum = null, live = 0;
  const E = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };                                        // the ear
  S.start = function () {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.7; const cp = ctx.createDynamicsCompressor(); cp.threshold.value = -14; cp.ratio.value = 5; master.connect(cp); cp.connect(ctx.destination); bus = master;
    white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = white.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823 - 1; }
    /* the stands: three bands of noise that never move together. Low is the
       crowd's body, the middle its voices, the top its whistles and shouts */
    crowd = { bands: [[320, 0.6, 0.5], [820, 0.9, 0.5], [2100, 1.4, 0.16]].map(([f, q, g], i) => { const n = loop(0.55 + i * 0.17), b = filter("bandpass", f, q), a = gain(0); n.connect(b); b.connect(a); a.connect(bus); return { a, b, g, f, v: 0 }; }), level: 0, t: 0 };
    S.ready = true;
  };
  S.mute = function (m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.7, ctx.currentTime, 0.05); };
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filter = (t, f, q) => { const b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = f; if (q) b.Q.value = q; return b; };
  function loop(rate) { const n = ctx.createBufferSource(); n.buffer = white; n.loop = true; n.playbackRate.value = rate || 1; n.start(0, Math.random() * 1.9); return n; }
  // an envelope: [[seconds, value], ...] from now
  function env(p, t0, pts) { p.setValueAtTime(Math.max(1e-4, pts[0][1]), t0 + pts[0][0]); for (let i = 1; i < pts.length; i++) p.exponentialRampToValueAtTime(Math.max(1e-4, pts[i][1]), t0 + pts[i][0]); }
  function noise(out, t, dur, type, f, q, pts, rate) { const n = loop(rate), b = filter(type, f, q), a = gain(0); n.connect(b); b.connect(a); a.connect(out); env(a.gain, t, pts); n.stop(t + dur); return b; }
  function tone(out, t, dur, type, f, pts, f1) { const o = ctx.createOscillator(), a = gain(0); o.type = type; o.frequency.setValueAtTime(f, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(a); a.connect(out); env(a.gain, t, pts); o.start(t); o.stop(t + dur); return o; }
  // struck metal: partials that do not belong to one note
  const ring = (out, t, list, v, d) => list.forEach((f, i) => tone(out, t, d, "sine", f, [[0, v / (1 + i * 0.6)], [d * (1 - i * 0.13), 1e-4]]));
  /* an air gun on a nut: the hammer's rattle, the motor's whine, the air. up:
     the nut runs off and the motor runs away; down: it bites and slows */
  function gun(o, t, on) {
    const d = on ? 0.42 : 0.4, h = ctx.createOscillator(), hm = gain(0), am = gain(0.5); h.type = "square"; h.frequency.setValueAtTime(on ? 62 : 34, t); h.frequency.linearRampToValueAtTime(on ? 26 : 66, t + d); h.connect(hm); hm.gain.value = 0.5; hm.connect(am.gain);
    const n = loop(1), b = filter("bandpass", on ? 2500 : 1900, 1.1); b.frequency.linearRampToValueAtTime(on ? 1500 : 3000, t + d); n.connect(b); b.connect(am); const a = gain(0); am.connect(a); a.connect(o); env(a.gain, t, [[0, 1e-4], [0.02, 0.9], [d - 0.06, 0.7], [d, 1e-4]]); h.start(t); h.stop(t + d); n.stop(t + d);
    tone(o, t, d, "sawtooth", on ? 760 : 420, [[0, 1e-4], [0.03, 0.13], [d - 0.05, 0.1], [d, 1e-4]], on ? 300 : 980);
    noise(o, t + d, 0.16, "highpass", 4200, 0.4, [[0, 0.16], [0.15, 1e-4]]);
  }
  const PLAY = {
    gunOff: (o, t) => gun(o, t, false), gunOn: (o, t) => gun(o, t, true),
    jack(o, t) { for (const k of [0, 0.24]) { ring(o, t + k, [430, 1180, 2270], 0.3, 0.2); noise(o, t + k, 0.16, "lowpass", 700, 0.5, [[0, 0.6], [0.14, 1e-4]]); } },
    drop(o, t) { tone(o, t, 0.36, "sine", 92, [[0, 0.9], [0.34, 1e-4]], 44); noise(o, t, 0.22, "bandpass", 480, 0.8, [[0, 0.7], [0.2, 1e-4]]); ring(o, t + 0.03, [620, 1450], 0.09, 0.2); noise(o, t + 0.05, 0.14, "bandpass", 1700, 4, [[0, 0.22], [0.13, 1e-4]]); },
    tire(o, t) { tone(o, t, 0.2, "sine", 138, [[0, 0.6], [0.18, 1e-4]], 80); noise(o, t, 0.1, "lowpass", 900, 0.5, [[0, 0.4], [0.09, 1e-4]]); },
    fuel(o, t) { const b = noise(o, t, 3.6, "bandpass", 420, 3, [[0, 1e-4], [0.15, 0.32], [3.3, 0.26], [3.55, 1e-4]], 0.6); for (let k = 0; k < 14; k++) b.frequency.linearRampToValueAtTime(330 + 330 * Math.random(), t + 0.24 * (k + 1)); },
    land(o, t) { noise(o, t, 0.1, "lowpass", 360, 0.6, [[0, 0.5], [0.09, 1e-4]]); },
    chain(o, t) { for (let k = 0; k < 9; k++) ring(o, t + k * 0.075 + Math.random() * 0.03, [1900 + Math.random() * 900, 3300 + Math.random() * 900], 0.07, 0.07); ring(o, t + 0.8, [520, 1330], 0.22, 0.2); },
    helmet(o, t) { ring(o, t, [390, 930, 1620], 0.4, 0.13); noise(o, t, 0.06, "bandpass", 1300, 1, [[0, 0.5], [0.05, 1e-4]]); },
    throw(o, t) { const b = noise(o, t, 0.3, "bandpass", 500, 1.6, [[0, 1e-4], [0.12, 0.3], [0.28, 1e-4]]); b.frequency.linearRampToValueAtTime(1300, t + 0.14); },
    spray(o, t) { noise(o, t, 3.3, "highpass", 1900, 0.4, [[0, 1e-4], [0.08, 0.34], [3, 0.28], [3.25, 1e-4]]); },
    wheelHit(o, t) { tone(o, t, 0.26, "sine", 118, [[0, 0.7], [0.24, 1e-4]], 62); ring(o, t, [710, 1240], 0.1, 0.16); noise(o, t, 0.12, "lowpass", 1100, 0.5, [[0, 0.5], [0.11, 1e-4]]); },
    // a V8 on the starter: it turns, it catches, it settles
    starter(o, t) { const d = 0.75 + Math.random() * 0.35; for (let k = 0; k < d * 9; k++) noise(o, t + k / 9, 0.09, "bandpass", 640 + k * 26, 2, [[0, 1e-4], [0.02, 0.34], [0.08, 1e-4]]); tone(o, t, d, "sawtooth", 205, [[0, 0.05], [d, 0.06]], 250); tone(o, t + d, 1.5, "sawtooth", 62, [[0, 0.5], [0.16, 0.75], [1.45, 1e-4]], 96); tone(o, t + d, 1.1, "square", 124, [[0, 0.22], [0.14, 0.3], [1.05, 1e-4]], 175); noise(o, t + d, 0.5, "lowpass", 640, 0.6, [[0, 0.8], [0.48, 1e-4]]); },
    lift(o, t) { tone(o, t, 0.95, "sine", 640, [[0, 1e-4], [0.1, 0.05], [0.9, 1e-4]], 1900); noise(o, t, 0.4, "lowpass", 500, 0.5, [[0, 0.6], [0.36, 1e-4]]); },
    boom(o, t) { tone(o, t, 0.9, "sine", 78, [[0, 1], [0.85, 1e-4]], 30); noise(o, t, 1.5, "lowpass", 620, 0.4, [[0, 1], [0.12, 0.45], [1.45, 1e-4]], 0.6); for (let k = 0; k < 16; k++) noise(o, t + 0.35 + Math.random() * 0.9, 0.05, "highpass", 3200, 0.4, [[0, 0.16 * Math.random()], [0.045, 1e-4]]); },
    confetti(o, t) { noise(o, t, 0.4, "bandpass", 700, 0.6, [[0, 0.9], [0.36, 1e-4]]); tone(o, t, 0.22, "sine", 150, [[0, 0.6], [0.2, 1e-4]], 60); },
    pop(o, t) { tone(o, t, 0.1, "sine", 420, [[0, 0.6], [0.09, 1e-4]], 900); noise(o, t + 0.05, 1.5, "highpass", 3400, 0.5, [[0, 0.22], [1.4, 1e-4]]); },
    horn(o, t) { for (const f of [311, 392, 466]) { tone(o, t, 0.9, "sawtooth", f, [[0, 1e-4], [0.05, 0.16], [0.75, 0.15], [0.88, 1e-4]]); } },
    clap(o, t) { for (let k = 0; k < 8; k++) noise(o, t + k * 0.2 + Math.random() * 0.05, 0.06, "bandpass", 1500 + Math.random() * 600, 1.2, [[0, 0.4], [0.05, 1e-4]]); },
    camera(o, t) { noise(o, t, 0.035, "highpass", 3800, 0.6, [[0, 0.24], [0.03, 1e-4]]); noise(o, t + 0.06, 0.03, "highpass", 3000, 0.6, [[0, 0.18], [0.028, 1e-4]]); },
  };
  const REACH = { boom: 260, lift: 160, starter: 34, gunOff: 16, gunOn: 16, drop: 16, wheelHit: 30, horn: 130, confetti: 60 };
  S.play = function (name, x, y, z, g) {
    const f = PLAY[name]; if (!ctx || muted || !f || ctx.state !== "running" || live > 26) return;
    const dx = x - E.x, dy = (y || 0) - E.y, dz = z - E.z, d = Math.hypot(dx, dy, dz), r = REACH[name] || 11, v = (g == null ? 1 : g) * r / (r + d) * clamp(1.6 - d / (r * 14), 0, 1); if (v < 0.012) return;
    const o = gain(v); let last = o; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp((dx * E.rx + dz * E.rz) / Math.max(3, d), -0.9, 0.9); o.connect(p); last = p; }
    // far off, the top goes first
    if (d > 40) { const lp = filter("lowpass", clamp(26000 / Math.sqrt(d), 900, 9000), 0.3); last.connect(lp); last = lp; }
    last.connect(bus); live++; f(o, ctx.currentTime + 0.005 + (d > 60 ? d / 340 : 0)); setTimeout(() => { live--; last.disconnect(); }, 4200 + d * 3);
  };
  S.listen = function (cam) { const m = cam.matrixWorld.elements; E.x = cam.position.x; E.y = cam.position.y; E.z = cam.position.z; E.rx = m[0]; E.rz = m[2]; };
  /* how loud they are, 0..1.4, and how much of it is shouting (a wreck is a
     gasp: low, sudden; a pass is a roar). inside: you are in a car */
  S.crowd = function (level, dt, inside, gasp) {
    if (!crowd) return; crowd.t += dt; const t = ctx.currentTime, k = (inside ? 0.028 : 0.075);
    crowd.level += (level - crowd.level) * Math.min(1, dt * (level > crowd.level ? 5 : 0.55)); const L = crowd.level;
    crowd.bands.forEach((b, i) => { const w = 0.82 + 0.18 * Math.sin(crowd.t * (0.7 + i * 0.43) + i * 2.1); b.a.gain.setTargetAtTime(k * b.g * w * (0.22 + (i === 0 ? 0.9 : i === 1 ? 1.5 : 1.9) * L * (i === 2 && gasp ? 0.3 : 1)), t, 0.12); b.b.frequency.setTargetAtTime(b.f * (gasp ? 0.72 : 1 + 0.16 * L), t, 0.2); });
  };

  // the open mike, and a voice behind it: formants on a buzz, a beat to a syllable
  function squelch(t, v) { noise(bus, t, 0.09, "bandpass", 2300, 1.4, [[0, v], [0.02, v * 0.5], [0.085, 1e-4]]); }
  S.babble = function (text, pitch, secs, shout) {
    if (!ctx || muted || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.02, syl = Math.max(1, (text.toLowerCase().match(/[aeiouy]+/g) || []).length), d = Math.min(secs, syl * 0.17 + 0.1), v = shout ? 0.17 : 0.115;
    squelch(t, 0.13); const o = ctx.createOscillator(), a = gain(0), hp = filter("highpass", 420, 0.5), lp = filter("lowpass", 2700, 0.7), sh = ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; c[i] = Math.tanh(x * 3.4); } sh.curve = c;
    o.type = "sawtooth"; o.connect(a); const F1 = filter("bandpass", 600, 5), F2 = filter("bandpass", 1500, 6); a.connect(F1); a.connect(F2); F1.connect(sh); F2.connect(sh); sh.connect(hp); hp.connect(lp); const out = gain(v); lp.connect(out); out.connect(bus);
    let q = t + 0.07; const words = text.split(/\s+/);
    for (const w of words) {
      const n = Math.max(1, (w.toLowerCase().match(/[aeiouy]+/g) || []).length), end = /[.!?,]$/.test(w);
      for (let i = 0; i < n; i++) {
        const len = 0.105 + Math.random() * 0.05, h = w.charCodeAt(i * 2 % w.length) % 7; a.gain.setTargetAtTime(0.9, q, 0.012); a.gain.setTargetAtTime(0.02, q + len * 0.72, 0.018);
        o.frequency.setTargetAtTime(pitch * (shout ? 1.22 : 1) * (1 + (h - 3) * 0.035), q, 0.02); F1.frequency.setTargetAtTime(360 + h * 78, q, 0.018); F2.frequency.setTargetAtTime(1050 + ((h * 5) % 7) * 210, q, 0.018);
        if (i === 0) noise(sh, q - 0.02, 0.05, "bandpass", 2100, 1, [[0, 0.1], [0.045, 1e-4]]); q += len;
      }
      q += end ? 0.13 : 0.025;
    }
    a.gain.setTargetAtTime(0, q, 0.02); o.start(t); o.stop(q + 0.2); squelch(q + 0.05, 0.1); setTimeout(() => out.disconnect(), (q - t) * 1000 + 700);
    return q - t;
  };

  // ================================================================== the two of them
  const A = R.radio = {}; let H = null, T = {}, Q = [], now = null, air = 0, clock = 0, think = 0, side = null, used = {};
  const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const word = (n) => NUM[n] || String(n), ord = (n) => (["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"][n] || word(n) + "th");
  // never the same words twice running
  function pick(key, list) { let i = Math.floor(Math.random() * list.length); if (list.length > 1 && i === used[key]) i = (i + 1) % list.length; used[key] = i; return list[i]; }
  const WHEEL = ["left front", "right front", "left rear", "right rear"];
  A.attach = function (h) { H = h; A.reset(); };
  A.reset = function () { Q.length = 0; now = null; air = 0; clock = 0; think = 0; used = {}; side = { in: 0, out: 0, was: "", at: -9 }; T = { gap: 0, fuel: 99, told: {}, comeT: {}, wreck: -99, ask: 0, laps: 99, nose: false, tire: 0 }; if (H && H.hud && H.hud.radio) H.hud.radio(null); };
  /* say(who, key, lines, o): o.p urgency (3 now, 2 soon, 1 if it is quiet), o.life
     seconds it stays true, o.gone() true once it no longer is, o.gap seconds
     before the same key may be said again, o.shout */
  A.say = function (who, key, lines, o) {
    if (!H) return; o = o || {}; if (T.told[key] != null && clock - T.told[key] < (o.gap || 6)) return; T.told[key] = clock;
    const p = o.p || 1; if (p < 3 && Q.length > 2) return; Q.push({ who, text: Array.isArray(lines) ? pick(key, lines) : lines, p, die: clock + (o.life || 4), gone: o.gone, shout: !!o.shout }); Q.sort((a, b) => b.p - a.p);
    if (p >= 3 && now && now.p < 3) air = Math.min(air, 0.12);
  };
  function speak(dt) {
    air -= dt; if (air > 0) return; if (now) { now = null; if (H.hud.radio) H.hud.radio(null); air = 0.22; return; }
    while (Q.length) {
      const q = Q.shift(); if (clock > q.die || q.gone && q.gone()) continue;
      now = q; const secs = Math.max(1.1, 0.55 + q.text.length * 0.052); S.babble(q.text, q.who === "spotter" ? 138 : 104, secs, q.shout); if (H.hud.radio) H.hud.radio(q.who, q.text, q.p >= 3); air = secs + 0.35; return;
    }
  }
  const last = (e) => H.name(e), car = (e) => "the " + e.number;

  A.tick = function (dt) {
    if (!H) return; clock += dt; speak(dt); if ((think -= dt) > 0) return; think = 0.12;
    const SES = H.S, O = H.O, me = H.me, core = R.core; if (!me || !me.car || SES.phase !== "race" || me.finishT || me.driver) return;
    const c = me.car, D = core.DIMS, n = me.pit || {}, race = O ? O.state === "green" : !SES.caution, onTrack = c.u > D.APRON_IN, left = SES.laps - Math.max(0, c.lap);
    // ---- the spotter: who is beside you, who is about to be
    if (onTrack && Math.abs(c.speed) > 18) {
      let i = 0, o = 0, come = null, ct = 9;
      for (const e of SES.entries) {
        if (e === me || e.gone || e.out) continue; const x = e.car, d = core.ds(c.s, x.s), du = x.u - c.u; if (x.u < D.APRON_IN) continue;
        if (Math.abs(d) < 4.7 && Math.abs(du) < 4.6) { if (du < 0) i++; else o++; }
        else if (d < -5 && d > -26) { const cl = x.speed - c.speed, t = (-d - 4.7) / Math.max(0.5, cl); if (cl > 2.4 && Math.abs(du) > 1.1 && t < ct) { ct = t; come = e; } }
      }
      const is = i && o ? "mid" : i ? "in" : o ? "out" : "";
      if (is !== side.was) {
        const was = side.was; side.was = is; side.at = clock; const still = () => side.was !== is;
        if (is === "mid") A.say("spotter", "mid", ["Three wide! You're the middle.", "Both sides! Hold it straight.", "Middle of three, middle of three."], { p: 3, life: 0.6, gap: 3, gone: still, shout: true });
        else if (is === "in") A.say("spotter", "in", was === "mid" ? ["Clear high. Still inside."] : ["Inside.", "Car inside.", "Looking low, he's there."], { p: 3, life: 0.5, gap: 1.6, gone: still });
        else if (is === "out") A.say("spotter", "out", was === "mid" ? ["Clear low. Still outside."] : ["Outside.", "Car outside.", "He's at your door, high."], { p: 3, life: 0.5, gap: 1.6, gone: still });
        else if (was) A.say("spotter", "clear", ["Clear.", "All clear.", "Clear all round.", "You're clear."], { p: 3, life: 0.6, gap: 1.2, gone: still });
      } else if (is && clock - side.at > 4.5) { side.at = clock; A.say("spotter", "still", is === "in" ? ["Still inside.", "Still there, low."] : is === "out" ? ["Still outside.", "Still up there."] : ["Still three wide."], { p: 2, life: 0.8, gap: 4 }); }
      if (race && come && !is && ct < 1.6) { const hi = come.car.u > c.u, mad = H.rival && H.rival(come); A.say("spotter", "come" + come.i, mad ? [come.number + " coming " + (hi ? "high" : "low") + ", and he owes you one.", "Watch the " + come.number + ". He remembers."] : [come.number + " coming, " + (hi ? "high." : "low."), "Run on you " + (hi ? "outside" : "inside") + ", " + car(come) + ".", "Here's " + car(come) + ", " + (hi ? "top side." : "bottom.")], { p: 2, life: 1, gap: 14, gone: () => side.was !== "" }); }
    }
    // something across the road up ahead
    if (O && O.wrecks.length && clock - T.wreck > 5) {
      let w = null, wd = 420; for (const x of O.wrecks) { if (x.e === me) continue; const d = core.ds(c.s, x.s); if (d > 25 && d < wd && x.u > D.APRON_IN) { wd = d; w = x; } }
      if (w && c.speed > 22) { T.wreck = clock; const low = w.u > 0.5, at = core.wrapS(w.s) / D.L, where = at < 0.06 || at > 0.94 ? "front stretch" : at < 0.25 ? "turn one" : at < 0.44 ? "turn two" : at < 0.56 ? "back stretch" : at < 0.75 ? "turn three" : "turn four"; A.say("spotter", "wreck", [(wd > 200 ? "Wreck, " + where + "! " : "Right in front! ") + (low ? "Go low, go low!" : "Go high, stay high!"), "Trouble, " + where + ". " + (low ? "Bottom's open." : "Top's open.")], { p: 3, life: 1.2, gap: 5, shout: true }); }
    }
    // ---- the crew chief
    if (!O) return; const f = O.fuelLaps(me), wear = O.worst(me), lap = c.lap;
    if (n.mode === "box" || n.lane) return;
    if (n.loose >= 0 && n.looseT > 1.2) A.say("chief", "loose", "That " + WHEEL[n.loose] + " isn't tight! Bring it back in.", { p: 3, life: 3, gap: 16, shout: true });
    if (n.lost >= 0) A.say("chief", "lost", ["We lost the " + WHEEL[n.lost] + ". Keep it slow, get it to me."], { p: 3, life: 3, gap: 20 });
    if (race && n.pen !== "through") {
      if (f < 0.9 && f < left) A.say("chief", "dry", ["It's going to run out. This time by, now!", "You're on fumes. Pit, pit, pit."], { p: 3, life: 3, gap: 13, shout: true });
      else if (f < 2.4 && f < left) A.say("chief", "pit", ["Box this lap. Four and fuel.", "Come to me this time. Down in four.", "We need you in. Fuel."], { p: 2, life: 4, gap: 17 });
      else if (f < 5.2 && f < left - 0.3 && T.fuel >= 5.2) A.say("chief", "fuel5", ["Fuel for " + word(Math.floor(f)) + ". " + (left - f > 2 ? "We'll stop once more." : "We're a bit short, back it off in the draft."), "About " + word(Math.floor(f)) + " laps in the tank."], { p: 1, life: 6, gap: 40 });
      else if (left < 9 && f > left + 0.6 && !T.told.good && me.pit.stops) A.say("chief", "good", ["Fuel's good to the end. Go get them.", "You can run it wide open. Fuel's fine."], { p: 1, life: 6, gap: 999 });
      if (wear > 0.55 && T.tire < 1) { T.tire = 1; A.say("chief", "tire", ["Tires are going away. Be easy on the right front.", "You'll start to slide. Save the rears off the corner."], { p: 1, life: 5, gap: 60 }); } else if (wear < 0.2) T.tire = 0;
      if (c.damage.front > 0.3 && !T.nose) { T.nose = true; A.say("chief", "nose", ["Nose is pushed in, you'll lose some air. We'll pull it out when you stop.", "That fender's hurt. We'll fix it when we can."], { p: 1, life: 6, gap: 60 }); }
      // once a lap down the straight, if nobody is near enough to talk about
      const s = core.wrapS(c.s); if (lap !== T.gap && lap > 0 && s > D.L * 0.44 && s < D.L * 0.56 && !side.was) {
        T.gap = lap; const st = SES.standings(), up = st[me.place - 2], dn = st[me.place], gu = up ? SES.interval(me, up) : null, gd = dn ? SES.interval(me, dn) : null, was = T.up === (up && up.i) ? T.upG : null; T.up = up && up.i; T.upG = gu;
        if (left === 3 || left === 2) A.say("chief", "togo" + left, [word(left).replace(/^./, (x) => x.toUpperCase()) + " to go." + (me.place === 1 ? gd != null && gd < 1.2 ? " " + last(dn) + "'s right there." : " Bring it home." : gu != null && gu < 1.2 ? " " + last(up) + " is yours." : "")], { p: 2, life: 4, gap: 99 });
        else if (gu != null && gu < 6 && was != null && was - gu > 0.12) A.say("chief", "gain", ["You're faster than " + last(up) + ". " + tenths(was - gu) + " that lap.", tenths(gu) + " to " + last(up) + ". You're reeling him in."], { p: 1, life: 4, gap: 26 });
        else if (gd != null && gd < 1.4 && me.place < SES.field) A.say("chief", "behind", [last(dn) + "'s " + tenths(gd).toLowerCase() + " back. Hit your marks.", tenths(gd) + " to " + last(dn) + " behind. Don't leave him the bottom."], { p: 1, life: 4, gap: 30 });
        else if (gu != null && gu < 8 && Math.random() < 0.5) A.say("chief", "ahead", [tenths(gu) + " to " + last(up) + "."], { p: 1, life: 4, gap: 45 });
      }
    }
    T.fuel = f;
  };
  function tenths(g) { const t = Math.round(g * 10); return t < 1 ? "Nothing" : t === 1 ? "A tenth" : t < 10 ? word(t).replace(/^./, (x) => x.toUpperCase()) + " tenths" : (Math.round(g * 2) / 2 % 1 ? word(Math.floor(g)).replace(/^./, (x) => x.toUpperCase()) + " and a half seconds" : word(Math.round(g)).replace(/^./, (x) => x.toUpperCase()) + (Math.round(g) === 1 ? " second" : " seconds")); }

  // ---- what race control does
  A.on = function (kind, d) {
    if (!H) return; const me = H.me, O = H.O, mine = d && d.e === me, n = me && me.pit, SES = H.S; if (!me || me.finishT && kind !== "home" || me.driver && kind !== "home") return; const c = me.car, left = SES.laps - Math.max(0, c.lap);
    if (kind === "yellow") A.say("spotter", "yellow", ["Yellow, yellow! Back it down.", "Caution's out. Slow, slow."], { p: 3, life: 1.5, gap: 5, shout: true });
    else if (kind === "pace") {
      // is it worth coming in? he has done the sum
      const f = O.fuelLaps(me), need = left + 1, w = O.worst(me), lost = n.lost >= 0 || n.loose >= 0; if (me.out || left < 2) return;
      if (lost || f < need && f < O.TANK * 0.9 || w > 0.42 || c.damage.front > 0.35) A.say("chief", "come", f < need ? ["Pits are open. Come get fuel and four.", "Come in now, this one's free. Four and fuel."] : ["Pits are open. Let's put four on it.", "Come see me. We'll fix it while they're slow."], { p: 2, life: 9, gap: 30 });
      else A.say("chief", "stay", ["Stay out. We've got the track position.", "You're good, stay out. Let them come in."], { p: 2, life: 8, gap: 30 });
    } else if (kind === "pitting" && !mine) { if (O.state === "green" && d.e.place === 1 && d.why !== "through") A.say("spotter", "lead", ["Leader's coming in.", last(d.e) + "'s in the pits. That's the lead car."], { p: 1, life: 4, gap: 20 }); }
    else if (kind === "pitroad" && mine) { if (n.pen === "through" && !n.why) return; if (n.pen !== "through") A.say("chief", "box", [me.pit.stops ? "Look for your number." : "Look for number " + me.number + " on the pole. Brake there and stop.", "Your number, " + me.number + ". Easy in."], { p: 2, life: 3, gap: 8 }); }
    else if (kind === "ready" && mine) A.say("chief", "go", ["Go, go, go!", "Down! Go! Go!"], { p: 3, life: 0.8, gap: 3, shout: true });
    else if (kind === "away" && mine) { if (d.loose >= 0) return; A.say("chief", "away", d.none ? "Fuel only. Hold the speed." : [d.t < 9 ? "Good stop. Watch your speed." : "That was slow, that's on us. Watch your speed.", d.t < 9 ? "Nice stop, " + d.t.toFixed(1) + ". Hold it at pit speed." : "We'll get it back. Hold it at pit speed."], { p: 2, life: 2, gap: 5 }); }
    else if (kind === "penalty" && mine) A.say("chief", "pen", d.why === "speed" ? "They got us speeding. Come back down pit road and don't stop." : "Pits were closed. Drive through, don't stop.", { p: 3, life: 6, gap: 10 });
    else if (kind === "served" && mine) A.say("chief", "served", ["That's it served. Head down, go."], { p: 2, life: 4, gap: 10 });
    else if (kind === "lapped" && mine) A.say("chief", "lapped", ["You didn't come in. They took a lap off us."], { p: 3, life: 5, gap: 10 });
    else if (kind === "wave" && mine) A.say("spotter", "wave", ["Wave around. Go past the pace car and come round to the back.", "They're waving you by. Go round, catch the tail."], { p: 3, life: 5, gap: 15 });
    else if (kind === "one") { const k = O.rows.indexOf(me); if (k >= 0) A.say("spotter", "one", (k >> 1 ? ord((k >> 1) + 1) + " row, " : "Front row, ") + (k & 1 ? "outside" : "inside") + ". Green next time." + (k === 0 ? " It's your restart, go between the lines." : ""), { p: 2, life: 8, gap: 15 }); }
    else if (kind === "green") A.say("spotter", "green", ["Green, green, green!", "Green! Go!"], { p: 3, life: 0.8, gap: 5, shout: true });
    else if (kind === "helmet" && mine) A.say("spotter", "helmet", ["He just threw his helmet at you!", "That was his helmet. He's not happy with you."], { p: 2, life: 4, gap: 30 });
    else if (kind === "out" && mine) A.say("chief", "outme", ["That's it, it's done. You all right in there?", "She's finished. Sit tight, they're coming to you."], { p: 3, life: 6, gap: 60 });
    else if (kind === "home") { Q.length = 0; const p = d.place; A.say("chief", "home", p === 1 ? ["You won it! You won the thing!", "That's the race! That's how you do it!"] : p < 4 ? [ord(p) + "! That's a good night's work.", ord(p) + ". I'll take that. Good job."] : p < 7 ? [ord(p) + ". We'll get them next time."] : ["We'll take it home and fix it.", "Not our night. Bring it in."], { p: 3, life: 5, gap: 60, shout: p === 1 }); }
  };
})();
