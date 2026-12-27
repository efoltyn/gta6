/* ============================================================
   systems/hazard_voices.js — THE SOUNDS A DISASTER MAKES BEFORE AND AFTER ITSELF.

   CBZ.hazardVoice(kind, x, z, opts) -> true when a voice was made. Every one is
   synthesised on the one mix (CBZ.audioSfxBus: direction, walls and air are the
   mixer's) and arrives as late as sound does. Nothing here loops: whoever
   wants a thing to go on asks again.

     creak      a roof or a pole taking a load it was not built for
     slide      a roof of snow letting go, and the thump of it
     icecrack   ice giving: a snap that runs away through the sheet
     buzz       corona: a pole or a mast top humming before the bolt
     snap       a wire parting, a branch gone in the wind
     alarm      two seconds of a car alarm (opts.v 0 horn, 1 siren, 2 warble)
     wings      a flock getting up all at once
     caw, gull  one bird saying so
     howl       a dog at something nobody else has heard yet
     rockslide  stones on stones, going away downhill

   opts: { gain 1, dur, v, y, delay }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.hazardVoice) return;

  let noise = null, live = 0;
  const last = Object.create(null);
  const RANGE = { creak: 60, slide: 90, icecrack: 70, buzz: 45, snap: 110, alarm: 190, wings: 80, caw: 150, gull: 170, howl: 210, rockslide: 260 };
  const GAP = { creak: 0.5, slide: 0.3, icecrack: 0.25, buzz: 0.3, snap: 0.08, alarm: 0.05, wings: 0.25, caw: 0.12, gull: 0.14, howl: 0.7, rockslide: 0.2 };
  const R = Math.random;

  function noiseSrc(C, t, dur, rate) {
    if (!noise || noise.sampleRate !== C.sampleRate) {
      noise = C.createBuffer(1, C.sampleRate, C.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
    }
    const s = C.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate || 1;
    s.start(t, R() * 0.9); s.stop(t + dur + 0.03);
    return s;
  }
  function env(C, out, t, pts) {                        // [[dt, level], ...] along one gain
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < pts.length; i++) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, pts[i][1]), t + pts[i][0]);
    g.connect(out); return g;
  }
  function filt(C, out, type, f, q) { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; b.connect(out); return b; }
  function osc(C, out, type, t, dur, fs) {              // fs: [[dt, hz], ...]
    const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(fs[0][1], t + fs[0][0]);
    for (let i = 1; i < fs.length; i++) o.frequency.linearRampToValueAtTime(fs[i][1], t + fs[i][0]);
    o.connect(out); o.start(t); o.stop(t + dur + 0.03); return o;
  }

  const VOICE = {
    // stick and slip: the grain catches and lets go, faster as the load comes on
    creak: function (C, out, t, o) {
      const dur = o.dur || 0.9 + R() * 0.8, f = 62 + R() * 45;
      const g = env(C, out, t, [[0.08, 0.5], [dur * 0.7, 0.42], [dur, 0.0001]]);
      const am = C.createGain(); am.gain.value = 0.5; am.connect(g);
      const lfo = C.createOscillator(); lfo.type = "sawtooth"; lfo.frequency.setValueAtTime(11 + R() * 5, t); lfo.frequency.linearRampToValueAtTime(26 + R() * 12, t + dur);
      const lg = C.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain); lfo.start(t); lfo.stop(t + dur + 0.03);
      const bp = filt(C, am, "bandpass", 380 + R() * 240, 2.4), bp2 = filt(C, am, "bandpass", 1150 + R() * 500, 5);
      const s = osc(C, bp, "sawtooth", t, dur, [[0, f], [dur * 0.5, f * (1.18 + R() * 0.2)], [dur, f * 0.94]]); s.connect(bp2);
      return dur;
    },
    slide: function (C, out, t) {
      const lp = filt(C, env(C, out, t, [[0.5, 0.5], [0.95, 0.75], [1.5, 0.0001]]), "lowpass", 700, 0.6);
      lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(2600, t + 0.8); lp.frequency.exponentialRampToValueAtTime(220, t + 1.5);
      noiseSrc(C, t, 1.55, 0.8).connect(lp);
      osc(C, env(C, out, t + 0.9, [[0.02, 0.9], [0.42, 0.0001]]), "sine", t + 0.9, 0.45, [[0, 74], [0.4, 34]]);
      return 1.6;
    },
    icecrack: function (C, out, t) {
      for (let i = 0; i < 3; i++) {
        const at = t + i * (0.03 + R() * 0.07), f = 2600 + R() * 1600;
        osc(C, env(C, out, at, [[0.002, 0.32 / (i + 1)], [0.16 + R() * 0.1, 0.0001]]), "sine", at, 0.28, [[0, f], [0.05, f * 0.4], [0.26, 230]]);
      }
      noiseSrc(C, t, 0.05).connect(filt(C, env(C, out, t, [[0.001, 0.5], [0.045, 0.0001]]), "highpass", 2400));
      return 0.45;
    },
    buzz: function (C, out, t, o) {
      const dur = o.dur || 0.6;
      const g = env(C, out, t, [[0.12, 0.22], [dur * 0.8, 0.28], [dur, 0.0001]]), hp = filt(C, g, "highpass", 900, 0.8);
      osc(C, hp, "sawtooth", t, dur, [[0, 120], [dur, 121.5]]); osc(C, hp, "square", t, dur, [[0, 240], [dur, 240]]);
      for (let i = 0; i < dur * 26; i++) { const at = t + R() * dur; noiseSrc(C, at, 0.012, 1.4).connect(filt(C, env(C, out, at, [[0.001, 0.10 + R() * 0.16], [0.012, 0.0001]]), "highpass", 3800)); }
      return dur;
    },
    snap: function (C, out, t) {
      noiseSrc(C, t, 0.08, 1.2).connect(filt(C, env(C, out, t, [[0.001, 1], [0.07, 0.0001]]), "bandpass", 1900, 0.7));
      // what is left of the wire rings on, and sinks
      osc(C, env(C, out, t, [[0.004, 0.24], [0.7, 0.0001]]), "triangle", t, 0.72, [[0, 1350 + R() * 400], [0.7, 210]]);
      return 0.75;
    },
    alarm: function (C, out, t, o) {
      const dur = o.dur || 2, v = (o.v | 0) % 3, g = C.createGain(); g.gain.value = 0.0001; g.connect(out);
      const body = filt(C, g, "bandpass", v === 0 ? 900 : 1900, 0.7);
      if (v === 0) {                                     // the horn, on and off
        for (let i = 0; i < 4; i++) { const at = t + i * 0.5; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.5, at + 0.015); g.gain.setValueAtTime(0.5, at + 0.26); g.gain.linearRampToValueAtTime(0.0001, at + 0.3); }
        osc(C, body, "sawtooth", t, dur, [[0, 412], [dur, 412]]); osc(C, body, "sawtooth", t, dur, [[0, 508], [dur, 508]]);
      } else {
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.02); g.gain.setValueAtTime(0.3, t + dur - 0.03); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        const fs = []; const n = v === 1 ? 5 : 16;
        for (let i = 0; i <= n; i++) fs.push([i * dur / n, v === 1 ? (i % 2 ? 1750 : 760) : (i % 2 ? 1500 : 1050)]);
        osc(C, body, "square", t, dur, fs);
      }
      return dur;
    },
    wings: function (C, out, t, o) {
      const dur = o.dur || 1.5, n = 16, bp = filt(C, out, "bandpass", 850, 0.7);
      for (let i = 0; i < n; i++) { const at = t + Math.pow(R(), 1.6) * dur; noiseSrc(C, at, 0.09, 0.5 + R() * 0.4).connect(env(C, bp, at, [[0.02, 0.34 * (1 - (at - t) / dur * 0.7)], [0.085, 0.0001]])); }
      return dur + 0.1;
    },
    caw: function (C, out, t) {
      let at = t; const n = 2 + (R() * 2 | 0), f = 470 + R() * 90;
      for (let i = 0; i < n; i++) {
        const d = 0.17 + R() * 0.08, g = env(C, out, at, [[0.02, 0.36], [d * 0.7, 0.28], [d, 0.0001]]), b1 = filt(C, g, "bandpass", 1450, 3), b2 = filt(C, g, "bandpass", 2700, 5);
        const s = osc(C, b1, "sawtooth", at, d, [[0, f], [d * 0.3, f * 1.12], [d, f * 0.8]]); s.connect(b2);
        noiseSrc(C, at, d, 0.9).connect(filt(C, env(C, out, at, [[0.02, 0.09], [d, 0.0001]]), "bandpass", 1700, 1.4));
        at += d + 0.09 + R() * 0.08;
      }
      return at - t;
    },
    gull: function (C, out, t) {
      let at = t; const n = 2 + (R() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const d = 0.26 - i * 0.03, f = 820 + R() * 120, g = env(C, out, at, [[0.03, 0.26], [d * 0.75, 0.2], [d, 0.0001]]);
        const b = filt(C, g, "bandpass", 1900, 1.6);
        osc(C, b, "sawtooth", at, d, [[0, f], [d * 0.35, f * 1.55], [d, f * 1.05]]);
        at += d + 0.06;
      }
      return at - t;
    },
    howl: function (C, out, t, o) {
      const dur = 1.7 + R() * 0.9, k = o.v || 1, f = 330 / k, g = env(C, out, t, [[0.18, 0.2], [dur * 0.7, 0.24], [dur, 0.0001]]), b = filt(C, g, "bandpass", 720 / k, 1.3);
      const s = osc(C, b, "triangle", t, dur, [[0, f], [0.3, f * 1.75], [dur * 0.65, f * 1.8], [dur, f * 1.3]]);
      const v = C.createOscillator(), vg = C.createGain(); v.frequency.value = 5.2; vg.gain.value = 9; v.connect(vg); vg.connect(s.frequency); v.start(t); v.stop(t + dur);
      return dur;
    },
    rockslide: function (C, out, t, o) {
      const dur = o.dur || 2.2, lp = filt(C, env(C, out, t, [[0.25, 0.42], [dur * 0.6, 0.34], [dur, 0.0001]]), "lowpass", 420, 0.5);
      noiseSrc(C, t, dur, 0.45).connect(lp);
      for (let i = 0; i < dur * 7; i++) { const at = t + R() * dur, f = 130 + R() * 260; osc(C, env(C, out, at, [[0.002, 0.2 + R() * 0.25], [0.09 + R() * 0.08, 0.0001]]), "triangle", at, 0.18, [[0, f], [0.15, f * 0.5]]); }
      return dur;
    },
  };

  CBZ.hazardVoice = function (kind, x, z, o) {
    const V = VOICE[kind], C = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, p = CBZ.player && CBZ.player.pos;
    if (!V || !C || C.state !== "running" || !CBZ.audioSfxBus || !p || !isFinite(x) || !isFinite(z)) return false;
    if (CBZ.soundOn && !CBZ.soundOn()) return false;
    o = o || {};
    const range = RANGE[kind], d = Math.hypot(x - p.x, z - p.z, o.y != null ? o.y - p.y : 0), now = C.currentTime;
    if (d > range || live > 22 || (last[kind] != null && now - last[kind] < GAP[kind])) return false;
    last[kind] = now;
    const bus = CBZ.audioSfxBus(x, z); if (!bus) return false;
    const near = range * 0.14, k = d <= near ? 1 : Math.pow(1 - (d - near) / (range - near), 1.7);
    const out = C.createGain(); out.gain.value = 0.42 * k * (o.gain != null ? o.gain : 1); out.connect(bus);
    let dur = 1;
    try { dur = V(C, out, now + 0.01 + Math.min(1.2, d / 343) + (o.delay || 0), o) || 1; } catch (e) { return false; }
    live++;
    setTimeout(function () { live--; try { out.disconnect(); } catch (e) {} }, (dur + 1.4 + (o.delay || 0)) * 1000);
    return true;
  };
  CBZ.hazardVoice.range = RANGE;
})();
