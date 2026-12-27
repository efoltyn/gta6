/* ============================================================
   warlord/fieldsound.js : THE NOISES OF A FIELD, on both maps.

   None of these was ever recorded for this game, so each is made: a board
   struck, iron on iron, a body going down, a man's shout, a horse, an
   elephant, a horn. Placed, thinned out when many come at once, and late by
   the distance they have to travel.

     W.fieldSound.play(kind, x, z, strength, extra)
     W.fieldSound.ear(fn)     fn() -> {x,z}: who is listening
     .out/.hiss/.tone/.ready  for a caller that builds one of its own
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.warlord) return;
  let ear = () => CBZ.camera && CBZ.camera.position;
  const Snd = { ctx: null, noise: null, last: {} };
  function sound() {
    const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); if (!c || c.state === "suspended") return null; if (Snd.ctx !== c) { Snd.ctx = c; const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; Snd.noise = b; }
    return c;
  }
  // may this kind of sound be made again already? near ones go first because far ones ask for a longer gap
  function room(k, gap, d) { const t = Snd.ctx.currentTime, l = Snd.last[k] || -9; if (t - l < gap * (1 + d / 18)) return false; Snd.last[k] = t; return true; }
  const loud = (d, r) => 1 / (1 + Math.pow(d / (r || 7), 1.25));
  function out(x, z, vol, t0, len) { const c = Snd.ctx, g = c.createGain(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus(x, z); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.004); g.gain.exponentialRampToValueAtTime(0.0002, t0 + len); if (bus) g.connect(bus); return g; }
  function hiss(g, t0, len, type, f, q, f1) { const c = Snd.ctx, s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = Snd.noise; b.type = type; b.frequency.setValueAtTime(f, t0); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t0 + len); b.Q.value = q || 0.8; s.connect(b); b.connect(g); s.start(t0, Math.random() * 1.5, len + 0.05); }
  function tone(g, t0, len, type, f, f1, vol) { const c = Snd.ctx, o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + len); v.gain.value = vol == null ? 1 : vol; o.connect(v); v.connect(g); o.start(t0); o.stop(t0 + len + 0.03); return o; }
  const far = (x, z) => { const e = ear(); return e ? Math.hypot(x - e.x, z - e.z) : 0; };
  const lag = (d) => Snd.ctx.currentTime + d / 340;
  const VOICE = {                                      // (x, z, distance, strength)
    wood(x, z, d, k) { if (d > 60 || !room("wood", 0.05, d)) return; const t = lag(d), g = out(x, z, 0.55 * k * loud(d), t, 0.16); hiss(g, t, 0.05, "bandpass", 900 + Math.random() * 500, 1.2); tone(g, t, 0.13, "sine", 170 + Math.random() * 50, 85, 0.9); },
    iron(x, z, d, k) { if (d > 75 || !room("iron", 0.06, d)) return; const t = lag(d), g = out(x, z, 0.20 * k * loud(d, 9), t, 0.34), f = 1500 + Math.random() * 900; tone(g, t, 0.3, "triangle", f, f * 0.985, 0.6); tone(g, t, 0.2, "square", f * 2.76, null, 0.13); tone(g, t, 0.14, "triangle", f * 5.4, null, 0.18); hiss(g, t, 0.03, "highpass", 3000, 0.5); },
    flesh(x, z, d, k) { if (d > 35 || !room("flesh", 0.06, d)) return; const t = lag(d), g = out(x, z, 0.5 * k * loud(d), t, 0.14); hiss(g, t, 0.09, "lowpass", 900, 0.7, 260); tone(g, t, 0.09, "sine", 120, 55, 0.8); },
    thud(x, z, d, k) { if (d > 70 || !room("thud", 0.07, d)) return; const t = lag(d), g = out(x, z, 0.75 * k * loud(d, 9), t, 0.30); hiss(g, t, 0.16, "lowpass", 340, 0.6, 110); tone(g, t, 0.22, "sine", 82, 38, 1); },
    air(x, z, d, k) { if (d > 26 || !room("air", 0.08, d)) return; const t = lag(d), g = out(x, z, 0.16 * k * loud(d, 5), t, 0.22); hiss(g, t, 0.2, "bandpass", 700, 1.5, 1900); },
    crack(x, z, d, k) { if (d > 60 || !room("crack", 0.1, d)) return; const t = lag(d), g = out(x, z, 0.6 * k * loud(d), t, 0.2); hiss(g, t, 0.03, "highpass", 1200, 0.6); hiss(g, t + 0.03, 0.09, "bandpass", 1700, 2.2); tone(g, t, 0.05, "square", 420, 140, 0.4); },
    // a throat: a rough note through two hollows. up: a cry; else a bark of command
    shout(x, z, d, k, cry) { if (d > 90 || !room(cry ? "cry" : "shout", cry ? 0.16 : 0.22, d)) return; const t = lag(d), len = cry ? 0.45 + Math.random() * 0.4 : 0.26 + Math.random() * 0.18, g = out(x, z, 0.42 * k * loud(d, 11), t, len + 0.1), c = Snd.ctx, f = 125 + Math.random() * 75, a = c.createBiquadFilter(), b = c.createBiquadFilter(); a.type = b.type = "bandpass"; a.frequency.setValueAtTime(cry ? 820 : 620, t); a.frequency.linearRampToValueAtTime(cry ? 560 : 520, t + len); a.Q.value = 5; b.frequency.value = 1150 + Math.random() * 500; b.Q.value = 7; a.connect(g); b.connect(g); for (const q of [a, b]) { const o = tone(q, t, len, "sawtooth", f * (cry ? 1.5 : 1.15), f * (cry ? 1.05 : 0.9), 1.6); void o; hiss(q, t, len, "bandpass", 900, 0.8); } },
    neigh(x, z, d, k) { if (d > 110 || !room("neigh", 0.45, d)) return; const t = lag(d), g = out(x, z, 0.22 * k * loud(d, 14), t, 1.0), c = Snd.ctx, o = tone(g, t, 0.95, "sawtooth", 900 + Math.random() * 200, 430, 0.8), v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 13 + Math.random() * 4; vg.gain.value = 95; v.connect(vg); vg.connect(o.frequency); v.start(t); v.stop(t + 1); hiss(g, t, 0.8, "bandpass", 1500, 2, 800); },
    hoof(x, z, d, k) { if (!room("hoof", 0.04, 0)) return; const t = lag(d), g = out(x, z, 0.36 * k * loud(d, 10), t, 0.09); tone(g, t, 0.07, "sine", 105 + Math.random() * 40, 52, 1); hiss(g, t, 0.04, "lowpass", 700, 0.6); },
    snort(x, z, d, k) { if (d > 30 || !room("snort", 0.8, d)) return; const t = lag(d), g = out(x, z, 0.3 * k * loud(d), t, 0.4); hiss(g, t, 0.35, "bandpass", 420, 1.2, 240); },
    trumpet(x, z, d, k) { if (!room("trumpet", 0.7, 0)) return; const t = lag(d), g = out(x, z, 0.55 * k * loud(d, 26), t, 1.5), c = Snd.ctx, p = c.createBiquadFilter(); p.type = "bandpass"; p.frequency.value = 1050; p.Q.value = 0.9; p.connect(g); for (const f of [298, 304, 449]) { const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(f * 0.7, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.22); o.frequency.setValueAtTime(f * 1.5, t + 0.75); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 1.4); o.connect(p); o.start(t); o.stop(t + 1.5); } hiss(p, t, 1.2, "bandpass", 1500, 1); tone(g, t, 1.2, "sine", 46, 40, 0.7); },
    horn(x, z, d, s, k) { const t0 = lag(d) + 0.05, seq = k === "hold" ? [[1, 1.5]] : k === "back" ? [[1.335, 0.42], [1, 1.1]] : k === "charge" ? [[1, 0.2], [1.335, 0.2], [1.5, 1.2]] : [[1, 0.35], [1.335, 1.15]]; let t = t0; for (const [r, len] of seq) { const g = out(x, z, 0.42 * loud(d, 40), t, len + 0.12), c = Snd.ctx, p = c.createBiquadFilter(); p.type = "lowpass"; p.frequency.setValueAtTime(420, t); p.frequency.linearRampToValueAtTime(1500, t + 0.09); p.frequency.linearRampToValueAtTime(900, t + len); p.Q.value = 1.4; p.connect(g); for (const q of [1, 1.004, 2.003]) tone(p, t, len, "sawtooth", 175 * r * q * 0.94, 175 * r * q, q > 1.5 ? 0.3 : 0.7); t += len * 0.96; } },
  };
  CBZ.warlord.fieldSound = {
    play(k, x, z, s, extra) { if (!VOICE[k] || !sound()) return; try { VOICE[k](x, z, far(x, z), s == null ? 1 : s, extra); } catch (e) {} },
    ear(fn) { ear = fn || (() => CBZ.camera && CBZ.camera.position); },
    ready: sound, out, hiss, tone, loud, far, lag, S: Snd,
  };
})();
