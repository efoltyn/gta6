/* ============================================================
   systems/heavyvoice.js — THE SOUND OF THE HEAVY THINGS ON A BASE.

   A launcher rose without a sound, a generator stood dumb beside the lamps it feeds,
   and a rocket that left two kilometres off was the same puff as one beside you, only
   softer. No recordings: noise, two loops worked out once (a third of a second each)
   and a few filters, all into the game's own mix (systems/audio.js).

     generator   a diesel at 1500 a minute: twenty-five strokes a second, the fan over
                 it. Near it you hear the valves, from the gate only the hum
     hydraulics  a pump that is under load: it takes hold with a knock, whines by how
                 fast the thing moves, sighs when it stops and the valve lets go
     engine      a truck idling where it stands (whoever drives one has the car's own
                 voice: systems/carsound.js)
     launch      the crack only close by; then the roar, longer the further off, duller
                 by what the air has swallowed; then it comes back from the hills, twice.
                 Late by the distance (343 m a second), as the light was not

   CBZ.heavyVoice = { bed(name, k, dist, rate)  "generator" | "engine" | "pump", every
                                    frame it runs; not asked for 0.3 s: it dies away
                      knock(dist, k), sigh(dist, k), launch(dist), rules }
   One of each bed at a time: the nearest asks. Nothing plays, nothing is built.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const AIR = 343, BEDS = {}; let C = null, NOISE = null, LOOP = {};
  const near = function (d, ref) { return 1 / (1 + (d / ref) * (d / ref)); };
  // what is left of the top at a distance, in hertz; how long the roar rolls; how loud
  const rules = { late: function (d) { return Math.min(14, d / AIR); }, top: function (d) { return Math.max(170, 7000 / (1 + d / 90)); }, roll: function (d) { return 2.2 + Math.min(5, d / 260); }, loud: function (d) { return 0.95 / (1 + d / 260); }, crack: function (d) { return d < 220 ? 1 - d / 220 : 0; } };
  function ctx() { const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); return c && c.state === "running" && CBZ.audioSfxBus && CBZ.audioSfxBus() ? c : null; }
  function ready() {
    const c = ctx(); if (!c) return null; if (C === c) return c; C = c; LOOP = {}; for (const k in BEDS) delete BEDS[k];
    NOISE = c.createBuffer(1, (c.sampleRate * 1.1) | 0, c.sampleRate); const d = NOISE.getChannelData(0); let s = 77123; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; d[i] = s / 0x3fffffff - 1; } return c;
  }
  // a loop of `n` strokes at `hz` a second: each a thump with a knock on top, none quite like the last
  function strokes(hz, n, knock) {
    const r = 22050, len = Math.round(r * n / hz), b = C.createBuffer(1, len, r), d = b.getChannelData(0), one = r / hz; let s = 991;
    for (let k = 0; k < n; k++) { s = (Math.imul(s, 48271) >>> 0) % 2147483647; const a = 0.8 + 0.4 * (s / 2147483647), at = Math.round(k * one), L = Math.round(one * 1.6); for (let i = 0; i < L; i++) { const t = i / r, e = Math.exp(-t * 46), j = (at + i) % len; d[j] += a * (e * Math.sin(6.2832 * 74 * t) * 0.6 + Math.exp(-t * 190) * Math.sin(6.2832 * (620 + 90 * (k % 3)) * t) * knock + Math.exp(-t * 420) * Math.sin(6.2832 * 2100 * t) * knock * 0.5); } }
    return b;
  }
  function buffer(name) { return LOOP[name] || (LOOP[name] = name === "generator" ? strokes(25, 10, 0.34) : strokes(18, 6, 0.55)); }
  const node = function (type, f, q) { const n = C.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q || 0.7; return n; };
  function source(b, rate) { const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate || 1; return s; }
  function build(name) {
    const out = C.createGain(), lp = node("lowpass", 4000), L = []; out.gain.value = 0.0001; lp.connect(out); out.connect((CBZ.audioLoopBus && CBZ.audioLoopBus()) || CBZ.audioSfxBus()); const R = { out: out, lp: lp, src: L, t: 0 };
    if (name === "pump" || name === "quad") {      // the whine (a saw through a narrow band, and the octave under it) and the oil rushing
      const o = C.createOscillator(), u = C.createOscillator(), b = node("bandpass", name === "quad" ? 1250 : 620, name === "quad" ? 1.1 : 2.2), g = C.createGain(), n = source(NOISE, 0.8), nb = node("bandpass", 1700, 1.1), ng = C.createGain(); o.type = "sawtooth"; o.frequency.value = 208; u.type = "square"; u.frequency.value = 103; g.gain.value = 0.5; ng.gain.value = 0.35; o.connect(b); u.connect(b); b.connect(g); g.connect(lp); n.connect(nb); nb.connect(ng); ng.connect(lp); L.push(o, u, n); R.o = o; R.u = u;
    } else if (name === "rush") {      // the air past somebody falling: a low roar, a hiss over it, and the cloth
      const n = source(NOISE, 0.7), a = node("bandpass", 420, 0.5), b = node("bandpass", 2400, 0.7), bg = C.createGain(), l = C.createOscillator(), lg = C.createGain(); bg.gain.value = 0.32; l.type = "triangle"; l.frequency.value = 11; lg.gain.value = 0.10; l.connect(lg); lg.connect(bg.gain); n.connect(a); n.connect(b); a.connect(lp); b.connect(bg); bg.connect(lp); L.push(n, l); R.a = a; R.b = b; R.l = l;
    } else {
      const m = source(buffer(name), 1), n = source(NOISE, 0.6), nb = node("bandpass", name === "generator" ? 900 : 600, 0.6), ng = C.createGain(); ng.gain.value = name === "generator" ? 0.13 : 0.07; m.connect(lp); n.connect(nb); nb.connect(ng); ng.connect(lp); L.push(m, n); R.m = m;
    }
    L.forEach(function (s) { s.start(); }); return R;
  }
  const VOL = { generator: [0.5, 11], engine: [0.55, 12], pump: [0.34, 14], quad: [0.42, 22], rush: [0.9, 20] };
  function bed(name, k, dist, rate) {
    const V = VOL[name]; if (!V || !(k > 0)) return; const g = k * V[0] * near(dist, V[1]); if (g < 0.004) return; if (!ready()) return;
    const R = BEDS[name] || (BEDS[name] = build(name)), t = C.currentTime; R.t = t; R.off = false; R.out.gain.setTargetAtTime(g, t, 0.09); R.lp.frequency.setTargetAtTime(Math.max(260, 5200 / (1 + dist / 16)), t, 0.1);
    if (R.a) { const v = rate || 1; R.a.frequency.setTargetAtTime(210 + 260 * v, t, 0.15); R.b.frequency.setTargetAtTime(1300 + 1300 * v, t, 0.15); R.l.frequency.setTargetAtTime(7 + 6 * v, t, 0.2); }
    if (R.m) R.m.playbackRate.setTargetAtTime(rate || 1, t, 0.2); if (R.o) { const h = name === "quad" ? 1.75 : 1; R.o.frequency.setTargetAtTime((150 + 120 * (rate || 1)) * h, t, 0.12); R.u.frequency.setTargetAtTime((name === "quad" ? 143 : 74) * (name === "quad" ? rate || 1 : 1) + 60 * (rate || 1) * h, t, 0.12); }      // (a quadcopter: four small propellers, a little apart)
  }
  function burst(at, dur, g, type, f0, f1, q, slow, into) {
    const n = source(NOISE, 0.7 + Math.random() * 0.4), f = node(type, f0, q), a = C.createGain(); f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), at + dur); a.gain.setValueAtTime(0.0001, at); a.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), at + (slow || 0.01)); a.gain.exponentialRampToValueAtTime(0.0001, at + dur); n.connect(f); f.connect(a); a.connect(into || CBZ.audioSfxBus()); n.start(at, Math.random()); n.stop(at + dur + 0.05);
  }
  function knock(dist, k) {
    const g = 0.5 * (k || 1) * near(dist, 16); if (g < 0.006 || !ready()) return; const t = C.currentTime + rules.late(dist), o = C.createOscillator(), a = C.createGain(); o.frequency.setValueAtTime(128, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.13); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + 0.24); o.connect(a); a.connect(CBZ.audioSfxBus()); o.start(t); o.stop(t + 0.26); burst(t, 0.09, g * 0.7, "bandpass", 1500, 700, 1.4);
  }
  function sigh(dist, k) { const g = 0.16 * (k || 1) * near(dist, 14); if (g < 0.004 || !ready()) return; burst(C.currentTime + rules.late(dist), 0.55, g, "bandpass", 4200, 1300, 0.8, 0.02); }
  let last = -9;
  function launch(d) {
    if (!ready()) return; const now = C.currentTime, t = now + rules.late(d), top = rules.top(d), roll = rules.roll(d), g = rules.loud(d), thin = now - last < 0.6 ? 0.5 : 1; last = now;
    const lp = node("lowpass", top, 0.3), out = C.createGain(); out.gain.value = 1; lp.connect(out); out.connect(CBZ.audioSfxBus());
    if (rules.crack(d) > 0) burst(t, 0.16, 0.7 * rules.crack(d) * thin, "highpass", 1400, 500, 0.5, 0.003, out);
    burst(t, roll, g * thin, "lowpass", Math.min(top, 2400), 90, 0.5, 0.05 + Math.min(0.5, d / 1500), lp); burst(t, roll * 0.7, g * 0.5 * thin, "bandpass", 480, 130, 0.9, 0.03, lp);
    // from the hills: later, duller, longer
    if (thin === 1) [[0.62, 0.30], [1.45, 0.17]].forEach(function (e) { burst(t + e[0] + d / 1400, roll * 1.25, g * e[1], "lowpass", Math.min(top, 700), 70, 0.4, 0.25, lp); });
    setTimeout(function () { try { lp.disconnect(); out.disconnect(); } catch (e) {} }, (rules.late(d) + roll * 1.3 + 4.5) * 1000);
  }
  if (CBZ.onAlways) CBZ.onAlways(86.2, function () {
    if (!C) return; const t = C.currentTime; for (const k in BEDS) { const R = BEDS[k]; if (t - R.t > 0.3 && !R.off) { R.off = true; R.out.gain.setTargetAtTime(0.0001, t, 0.18); } if (t - R.t > 2.2) { R.src.forEach(function (s) { try { s.stop(); } catch (e) {} }); try { R.out.disconnect(); } catch (e) {} delete BEDS[k]; } }
  });
  CBZ.heavyVoice = { bed: bed, knock: knock, sigh: sigh, launch: launch, rules: rules, beds: function () { return Object.keys(BEDS); } };
})();
