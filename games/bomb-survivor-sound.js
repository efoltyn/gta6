/* ============================================================
   games/bomb-survivor-sound.js — WHAT THE NIGHT SOUNDS LIKE.

   Everything here is made on the page's one audio context (micro.sfx) out of
   oscillators and one noise buffer. The voices that run all night (engines
   overhead, your own four, the siren, the fires, the hose) are built once and
   only ever turned up and down.

     BombSound(G) -> S
       S.step(dt)                    once a frame
       S.own(on, rpm[4], strain)     the four engines you sit between
       S.drone(k, pitch)             heavies overhead, k 0..1
       S.siren(want)                 0 off, 1 rising and falling, 2 steady (the
                                     all clear). It winds up and runs down.
       S.whistle(t, k)               a bomb coming: t s to go, k how near
       S.bang(d,k) flak(d) gun(d) rumble(d,s) thud(d) groan(d) glass(d) clink()
       S.voice(n, deep)              n syllables out of an intercom
       S.muffle(k)                   0 in the open, 1 under a street
       S.fire(fires) hose(k) dig() bell() splash() crackle()
   ============================================================ */
(function () {
  "use strict";
  window.BombSound = function (G) {
    const CBZ = G.CBZ, sfx = CBZ.micro.sfx, S = {}, clamp = G.clamp;
    let ctx = null, out = null, lp = null, N = null, V = null;
    function noiseBuf() { const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
    function gain(v, to) { const g = ctx.createGain(); g.gain.value = v; g.connect(to || out); return g; }
    function osc(type, f, to) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; }
    function filt(type, f, q, to) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(to); return b; }
    function noise(to) { const s = ctx.createBufferSource(); s.buffer = N; s.loop = true; s.connect(to); s.start(0, Math.random() * 1.5); return s; }
    S.start = function () {
      if (V) return; ctx = sfx.resume && sfx.resume(); if (!ctx) return;
      // one filter between the whole night and your ears: a cellar shuts it
      lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 18000; lp.Q.value = 0.3;
      try { sfx.master.disconnect(); sfx.master.connect(lp); lp.connect(ctx.destination); } catch (e) {}
      out = sfx.master; N = noiseBuf(); V = {};
      const og = V.ownG = gain(0), ol = filt("lowpass", 420, 0.8, og); V.own = [0, 1, 2, 3].map(function (i) { const g = gain(0.24, ol); return { a: osc("sawtooth", 58 + i * 0.7, g), b: osc("triangle", 29 + i * 0.35, g), g: g }; }); V.wind = gain(0, og); noise(filt("bandpass", 700, 0.4, V.wind));
      const dg = V.droneG = gain(0), dl = V.droneL = filt("lowpass", 260, 0.6, dg); V.drone = [47, 47.9, 48.6, 95.3].map(function (f, i) { return osc(i === 3 ? "triangle" : "sawtooth", f, gain(i === 3 ? 0.3 : 0.34, dl)); });
      const sg = V.sirG = gain(0), sf = filt("bandpass", 620, 0.6, sg); V.sir = [osc("sawtooth", 60, gain(0.6, sf)), osc("sawtooth", 72, gain(0.42, sf))]; V.sirV = 0;
      V.fireG = gain(0); noise(filt("lowpass", 380, 0.5, V.fireG)); V.hoseG = gain(0); noise(filt("highpass", 1700, 0.5, V.hoseG));
      V.wh = []; for (let i = 0; i < 3; i++) { const g = gain(0); V.wh.push({ g: g, o: osc("triangle", 1500, g), n: null, t: 0, T: 1, k: 0 }); }
    };
    const on = function () { return V && !sfx.muted; };
    const set = function (p, v, tau) { if (Math.abs(p._w - v) < 1e-4) return; p._w = v; p.setTargetAtTime(v, ctx.currentTime, tau || 0.08); };
    let want = 0, sT = 0, muff = 0, muffNow = 0, crk = 0;
    S.siren = function (w) { want = w; }; S.sirenSpeed = function () { return V ? V.sirV : 0; };
    S.step = function (dt) {
      if (!on()) return;
      sT += dt;
      // a siren is a wheel: it takes seconds to come up and longer to run down
      const target = want === 2 ? 1 : want === 1 ? (Math.sin(sT * 0.85) > -0.25 ? 1 : 0.45) : 0;
      V.sirV += clamp(target - V.sirV, -dt * 0.17, dt * 0.30);
      const v = V.sirV; set(V.sir[0].frequency, 50 + 420 * v, 0.03); set(V.sir[1].frequency, (50 + 420 * v) * 1.2, 0.03); set(V.sirG.gain, v < 0.03 ? 0 : 0.16 * Math.pow(v, 1.7), 0.05);
      muffNow += (muff - muffNow) * Math.min(1, dt * 5); if (lp) set(lp.frequency, 18000 * Math.pow(0.018, muffNow), 0.05);
      for (const w of V.wh) { if (w.k <= 0) continue; w.t += dt; const u = clamp(w.t / w.T, 0, 1); set(w.o.frequency, 1750 - 1150 * u * u, 0.02); set(w.g.gain, w.k * 0.2 * (0.15 + 0.85 * u * u), 0.03); if (u >= 1) { w.k = 0; set(w.g.gain, 0, 0.012); } }
    };
    S.muffle = function (k) { muff = k; };
    S.own = function (o, rpm, strain) { if (!on()) return; set(V.ownG.gain, o ? 0.30 : 0, 0.3); if (!o) return; for (let i = 0; i < 4; i++) { const r = rpm[i], w = V.own[i]; set(w.a.frequency, 20 + 44 * r + i * 0.8, 0.2); set(w.b.frequency, 10 + 22 * r + i * 0.4, 0.2); set(w.g.gain, 0.26 * clamp(r * 1.2, 0, 1), 0.15); } set(V.wind.gain, 0.05 + 0.2 * clamp(strain, 0, 1), 0.2); };
    S.drone = function (k, pitch) { if (!on()) return; set(V.droneG.gain, 0.42 * clamp(k, 0, 1), 0.4); const p = pitch || 1; set(V.drone[0].frequency, 47 * p, 0.4); set(V.drone[1].frequency, 47.9 * p, 0.4); set(V.drone[2].frequency, 48.7 * p, 0.4); set(V.droneL.frequency, 160 + 380 * clamp(k, 0, 1), 0.4); };
    S.whistle = function (t, k) { if (!on() || k < 0.05) return; let b = null; for (const w of V.wh) if (w.k <= 0) { b = w; break; } if (!b) return; b.t = 0; b.T = Math.max(0.3, t); b.k = Math.min(1, k); };
    function hit(f0, f1, dur, g, type, q) { if (!on() || g < 0.004) return; const t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = N; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type || "lowpass"; f.Q.value = q || 0.7; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); const a = ctx.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(a); a.connect(out); s.start(t, Math.random() * 1.6); s.stop(t + dur + 0.05); }
    function sub(f0, f1, dur, g) { if (!on() || g < 0.004) return; const t = ctx.currentTime, o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(a); a.connect(out); o.start(t); o.stop(t + dur + 0.05); }
    const at = function (d, ref) { return ref / (ref + Math.max(0, d)); };
    // sound is slow: a bomb two streets off is seen first
    function later(d, fn) { const t = d / 340; if (t < 0.05) fn(); else PEND.push({ t: Math.min(4, t), fn: fn }); }
    const PEND = []; S.tick = function (dt) { for (let i = PEND.length - 1; i >= 0; i--) if ((PEND[i].t -= dt) <= 0) { const f = PEND[i].fn; PEND.splice(i, 1); f(); } };
    S.bang = function (d, k) { later(d, function () { const g = at(d, 190) * (k || 1); hit(d < 120 ? 2600 : 900, 60, 1.6 + d / 900, 0.85 * g); sub(74, 26, 0.9, 0.95 * g); if (d < 160) hit(5200, 700, 0.18, 0.5 * g, "highpass"); }); };
    let lastFlak = 0; S.flak = function (d) { if (!on() || ctx.currentTime - lastFlak < 0.045) return; lastFlak = ctx.currentTime; const g = at(d, 95); if (d < 70) { hit(3400, 160, 0.42, 0.75 * g); sub(130, 40, 0.3, 0.7 * g); if (d < 40) S.patter(); } else later(d * 0.4, function () { hit(700, 90, 0.7, 0.5 * g); sub(84, 40, 0.4, 0.34 * g); }); };
    S.patter = function () { for (let i = 0; i < 6; i++) PEND.push({ t: 0.03 + Math.random() * 0.25, fn: function () { hit(4200, 1800, 0.05, 0.2, "bandpass", 3); } }); };       // splinters on the skin
    S.gun = function (d) { const g = at(d, 40); hit(d < 60 ? 3000 : 1100, 120, 0.22, 0.6 * g); sub(140, 48, 0.16, 0.55 * g); };
    S.guns = function (d) { const g = at(d, 40); hit(2600, 500, 0.07, 0.34 * g); };
    S.rumble = function (d, s) { later(d, function () { const g = at(d, 120); hit(300, 60, s, 0.75 * g); hit(1200, 200, s * 0.7, 0.28 * g); sub(48, 24, s * 0.7, 0.5 * g); }); };
    S.thud = function (d) { const g = at(d, 60); sub(80, 30, 0.35, 0.8 * g); hit(500, 80, 0.3, 0.35 * g); };
    S.groan = function (d) { if (!on()) return; const g = at(d, 60) * 0.4; for (let i = 0; i < 3; i++) PEND.push({ t: i * 0.8, fn: function () { sfx.tone(150 + Math.random() * 60, 0.7, { type: "sawtooth", gain: g * 0.4, slideTo: 60 + Math.random() * 30 }); hit(240, 120, 0.8, g, "bandpass", 4); } }); };
    S.glass = function (d) { const g = at(d, 40); hit(6000, 3000, 0.5, 0.4 * g, "highpass"); for (let i = 0; i < 4; i++) PEND.push({ t: 0.1 + Math.random() * 0.4, fn: function () { sfx.tone(2200 + Math.random() * 2600, 0.12, { type: "triangle", gain: 0.05 * g }); } }); };
    S.clink = function (d) { const g = at(d || 2, 14); sfx.tone(1250, 0.06, { type: "square", gain: 0.045 * g }); hit(2600, 900, 0.08, 0.28 * g, "bandpass", 2); };
    S.dig = function () { hit(1500, 300, 0.16, 0.24, "bandpass", 1.2); };
    S.crack = function (d) { hit(5200, 900, 0.09, 0.4 * at(d || 5, 30), "bandpass", 1.5); };
    S.splash = function (d) { hit(1600, 260, 1.4, 0.6 * at(d || 40, 120)); };
    S.scrape = function (k) { hit(1900, 700, 0.25, 0.4 * k, "bandpass", 1.6); };
    S.bell = function (d) { const g = at(d || 20, 30) * 0.12; sfx.tone(1180, 0.5, { type: "triangle", gain: g }); sfx.tone(1770, 0.35, { type: "sine", gain: g * 0.6 }); };
    S.tick1 = function (d) { sfx.tone(2400, 0.02, { type: "square", gain: 0.03 * at(d, 6) }); };
    S.hose = function (k) { if (on()) set(V.hoseG.gain, 0.12 * clamp(k, 0, 1), 0.15); };
    S.fire = function (fires) { if (!on()) return; const c = CBZ.camera.position; let g = 0; for (const f of fires) { const d = Math.hypot(f.x - c.x, f.y - c.y, f.z - c.z); g += f.size * at(d, 22) * (d < 160 ? 1 : 0); } set(V.fireG.gain, clamp(g * 0.16, 0, 0.32), 0.2); crk -= 1 / 60; if (g > 0.25 && crk <= 0) { crk = 0.08 + Math.random() * 0.4 / g; hit(3800, 1500, 0.04, 0.12 * Math.min(1, g), "bandpass", 3); } };
    /* A VOICE OUT OF A HEADSET: syllables through a telephone's band, clipped,
       with the click of the switch each side. The words are over his head;
       this is that somebody is speaking them. */
    let talkT = 0;
    S.voice = function (n, deep, dry) {
      if (!on()) return; const t0 = Math.max(ctx.currentTime, talkT); if (t0 - ctx.currentTime > 1.5) return;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = dry ? 900 : 1500; f.Q.value = dry ? 0.5 : 1.1; const a = ctx.createGain(); a.gain.value = 0; f.connect(a); a.connect(out);
      const o = ctx.createOscillator(); o.type = "sawtooth"; const F = ctx.createBiquadFilter(); F.type = "bandpass"; F.Q.value = 3.5; o.connect(F); F.connect(f); const base = deep || 118; let t = t0 + 0.05;
      if (!dry) hitAt(t0, 0.025, 0.16);
      for (let i = 0; i < n; i++) { const d = 0.09 + Math.random() * 0.1; o.frequency.setValueAtTime(base * (1.12 - 0.22 * i / n + Math.random() * 0.14), t); F.frequency.setValueAtTime(420 + Math.random() * 1500, t); F.frequency.linearRampToValueAtTime(420 + Math.random() * 1500, t + d); a.gain.setValueAtTime(0.0001, t); a.gain.linearRampToValueAtTime(dry ? 0.3 : 0.4, t + 0.025); a.gain.linearRampToValueAtTime(0.02, t + d); t += d + (Math.random() < 0.2 ? 0.07 : 0.012); }
      a.gain.linearRampToValueAtTime(0, t + 0.03); o.start(t0); o.stop(t + 0.06); if (!dry) hitAt(t, 0.03, 0.12); talkT = t + 0.12;
    };
    function hitAt(t, dur, g) { const s = ctx.createBufferSource(); s.buffer = N; const a = ctx.createGain(); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur); const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1400; s.connect(f); f.connect(a); a.connect(out); s.start(t); s.stop(t + dur + 0.02); }
    S.quiet = function () { want = 0; if (!V) return; S.own(false, [0, 0, 0, 0], 0); S.drone(0, 1); S.hose(0); set(V.fireG.gain, 0, 0.5); };
    return S;
  };
})();
