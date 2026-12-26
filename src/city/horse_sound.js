/* ============================================================
   city/horse_sound.js: CBZ.horseSound, WHAT A HORSE AND A RACE SOUND LIKE.

   Every foot that comes down is heard as that foot (city/wildlife/beast_move.js
   says when and where): a thud on turf, a clop on a road, so a walk has four
   beats, a trot two, and a gallop its drum roll with the gap in it. A field of
   ten is ten horses' feet, thinned by distance to what an ear can tell apart.

     step(x, z, v, kg, hard)       one foot down
     voice("neigh"|"snort"|"blow", x, z)
     gate(x, z)                    the stalls spring open, and the bell
     bugle(x, z)                   the call to the post
     crack(x, z)                   a whip
     whistle(x, z)                 two fingers in the mouth: up, then over and up again
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const R = Math.random, clamp = (v, a, b) => (v < a ? a : v > b ? b : v); let bank = null, budget = 0, at = 0;
  const ctxOf = () => { const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); return c && c.state === "running" ? c : null; };
  function buf(c, secs, f) { const n = Math.floor(c.sampleRate * secs), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let pk = 1e-6; for (let i = 0; i < n; i++) { d[i] = f(i / c.sampleRate, i); pk = Math.max(pk, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= .9 / pk; return b; }
  function hooves(c) {
    const S = { soft: [], hard: [] };
    for (let k = 0; k < 5; k++) {
      let l = 0, l2 = 0, ph = 0; const f0 = 96 + k * 9, g = .035 + k * .004;
      S.soft.push(buf(c, .19, (t) => { ph += (f0 * Math.exp(-t * 9) + 34) / c.sampleRate; l += (R() * 2 - 1 - l) * .09; l2 += (l - l2) * .3; return Math.sin(ph * 6.2832) * Math.exp(-t / .045) + l2 * 3.4 * Math.exp(-t / g) + (R() * 2 - 1) * .05 * Math.exp(-t / .09) * Math.min(1, t / .02); }));
      const a = 780 + k * 90, b = 1490 + k * 130; let r1 = 0, r2 = 0;
      S.hard.push(buf(c, .13, (t) => { r1 = Math.sin(6.2832 * a * t) * Math.exp(-t / .016); r2 = Math.sin(6.2832 * b * t) * Math.exp(-t / .009); const n = (R() * 2 - 1) * Math.exp(-t / .004); return r1 + r2 * .6 + n * .8 + Math.sin(6.2832 * 150 * t) * .5 * Math.exp(-t / .03); }));
    }
    return S;
  }
  // where it is heard: how loud, which ear
  function ear(c, x, z, near, far, vol) {
    const p = CBZ.player && CBZ.player.pos; if (!p) return null; const cam = CBZ.camera, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > far) return null;
    const g = c.createGain(); g.gain.value = vol * (d < near ? 1 : near / d) * clamp((far - d) / (far * .25), 0, 1); let out = g;
    if (c.createStereoPanner && cam) { const e = cam.matrixWorld.elements, s = c.createStereoPanner(); s.pan.value = clamp((dx * e[0] + dz * e[2]) / Math.max(4, d), -1, 1) * .8; g.connect(s); out = s; }
    out.connect(CBZ.audioSfxBus()); return g;
  }
  function step(x, z, v, kg, hard) {
    const c = ctxOf(); if (!c) return; const t = c.currentTime; budget = Math.min(10, budget + (t - at) * 55); at = t; const p = CBZ.player && CBZ.player.pos; if (!p) return; const d = Math.hypot(x - p.x, z - p.z);
    if (budget < 1 + clamp(d / 12, 0, 6)) return; const g = ear(c, x, z, 5, 85, (.10 + clamp(v / 17, 0, 1) * .34) * clamp((kg || 450) / 480, .15, 1.4)); if (!g) return; budget--;
    if (!bank) bank = hooves(c); const L = hard ? bank.hard : bank.soft, s = c.createBufferSource(); s.buffer = L[(R() * L.length) | 0]; s.playbackRate.value = (.9 + R() * .22) * Math.pow(480 / clamp(kg || 480, 60, 900), .22); s.connect(g); s.start(t + R() * .006);
  }
  let noise = null; const air = (c) => { if (!noise) noise = buf(c, 1.2, () => R() * 2 - 1); const s = c.createBufferSource(); s.buffer = noise; s.loop = true; return s; };
  let lastV = 0;
  function voice(kind, x, z) {
    const c = ctxOf(); if (!c || c.currentTime - lastV < .7) return false; const g = ear(c, x, z, 9, kind === "neigh" ? 160 : 45, kind === "neigh" ? .34 : .3); if (!g) return false; lastV = c.currentTime; const t = c.currentTime + .01;
    if (kind === "neigh") {                                          // high, shaking, falling to a nicker
      const dur = 1.35 + R() * .5, top = 900 + R() * 260, o = c.createOscillator(), o2 = c.createOscillator(), a = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), lf = c.createOscillator(), lg = c.createGain(), lg2 = c.createGain(); o.type = "sawtooth"; o2.type = "triangle";
      for (const q of [o, o2]) { q.frequency.setValueAtTime(top * .62, t); q.frequency.linearRampToValueAtTime(top, t + .16); q.frequency.linearRampToValueAtTime(top * .82, t + dur * .5); q.frequency.exponentialRampToValueAtTime(top * .26, t + dur); }
      lf.frequency.setValueAtTime(9, t); lf.frequency.linearRampToValueAtTime(15, t + dur); lg.gain.setValueAtTime(18, t); lg.gain.linearRampToValueAtTime(95, t + dur * .6); lf.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency); lg2.gain.value = .3; lf.connect(lg2); lg2.connect(a.gain);
      f1.type = "bandpass"; f1.frequency.value = 1250; f1.Q.value = 1.1; f2.type = "peaking"; f2.frequency.value = 2700; f2.gain.value = 9; f2.Q.value = 2; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.7, t + .07); a.gain.setValueAtTime(.7, t + dur * .55); a.gain.linearRampToValueAtTime(0, t + dur);
      const n = air(c), ng = c.createGain(); ng.gain.value = .12; n.connect(ng); ng.connect(f1); o.connect(f1); o2.connect(f1); f1.connect(f2); f2.connect(a); a.connect(g); for (const q of [o, o2, lf, n]) { q.start(t); q.stop(t + dur + .02); }
    } else {                                                         // air through big soft nostrils
      const dur = kind === "snort" ? .55 : .3, n = air(c), f = c.createBiquadFilter(), a = c.createGain(), lf = c.createOscillator(), lg = c.createGain(); f.type = "bandpass"; f.frequency.setValueAtTime(950, t); f.frequency.exponentialRampToValueAtTime(380, t + dur); f.Q.value = .7;
      lf.frequency.value = kind === "snort" ? 27 : 0; lg.gain.value = kind === "snort" ? .5 : 0; lf.connect(lg); lg.connect(a.gain); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.9, t + .04); a.gain.exponentialRampToValueAtTime(.001, t + dur); n.connect(f); f.connect(a); a.connect(g); n.start(t, R()); n.stop(t + dur); lf.start(t); lf.stop(t + dur);
    } return true;
  }
  function gate(x, z) {
    const c = ctxOf(), g = c && ear(c, x, z, 22, 420, .5); if (!g) return; const t = c.currentTime + .01;
    for (const f of [310, 523, 987, 1741, 2690]) { const o = c.createOscillator(), a = c.createGain(); o.type = "triangle"; o.frequency.value = f * (.98 + R() * .04); a.gain.setValueAtTime(.35, t); a.gain.exponentialRampToValueAtTime(.001, t + .12 + 130 / f); o.connect(a); a.connect(g); o.start(t); o.stop(t + .6); }
    const n = air(c), a = c.createGain(); a.gain.setValueAtTime(1, t); a.gain.exponentialRampToValueAtTime(.001, t + .09); n.connect(a); a.connect(g); n.start(t); n.stop(t + .1);
    for (let i = 0; i < 26; i++) for (const f of [1870, 2960]) { const o = c.createOscillator(), b = c.createGain(), q = t + .05 + i * .046; o.frequency.value = f; b.gain.setValueAtTime(.16, q); b.gain.exponentialRampToValueAtTime(.001, q + .07 + (i === 25 ? .5 : 0)); o.connect(b); b.connect(g); o.start(q); o.stop(q + .6); }
  }
  /* "First Call", as every racetrack has blown it for a hundred and fifty years */
  const CALL = [[0, 1], [5, 1], [9, 1], [12, 2], [12, 2], [12, 2], [9, 1], [9, 1], [9, 1], [5, 1], [9, 1], [5, 1], [0, 4], [0, 1], [5, 1], [9, 1], [12, 2], [12, 2], [12, 2], [9, 1], [9, 1], [9, 1], [0, 2], [0, 1], [0, 1], [5, 5]];
  function bugle(x, z) {
    const c = ctxOf(), g = c && ear(c, x, z, 40, 480, .30); if (!g) return; let t = c.currentTime + .1; const u = .118;
    for (const [n, l] of CALL) { const f = 392 * Math.pow(2, n / 12), d = l * u, e = Math.max(.07, d - .03), o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), a = c.createGain(), vb = c.createOscillator(), vg = c.createGain(); o.type = "sawtooth"; o2.type = "square"; o.frequency.setValueAtTime(f * .985, t); o.frequency.linearRampToValueAtTime(f, t + .03); o2.frequency.value = f * 1.002; vb.frequency.value = 5.4; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(l > 3 ? f * .008 : 0, t + e); vb.connect(vg); vg.connect(o.frequency);
      lp.type = "lowpass"; lp.Q.value = 1.2; lp.frequency.setValueAtTime(700, t); lp.frequency.linearRampToValueAtTime(f * 6.5, t + .035); lp.frequency.linearRampToValueAtTime(f * 4, t + e); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.55, t + .018); a.gain.setValueAtTime(.48, t + e * .7); a.gain.linearRampToValueAtTime(0, t + e + .02);
      const q = c.createGain(); q.gain.value = .22; o2.connect(q); q.connect(lp); o.connect(lp); lp.connect(a); a.connect(g); for (const s of [o, o2, vb]) { s.start(t); s.stop(t + e + .04); } t += d; }
  }
  function crack(x, z) { const c = ctxOf(), g = c && ear(c, x, z, 6, 70, .22); if (!g) return; const t = c.currentTime, n = air(c), f = c.createBiquadFilter(), a = c.createGain(); f.type = "highpass"; f.frequency.value = 1500; a.gain.setValueAtTime(1, t); a.gain.exponentialRampToValueAtTime(.001, t + .05); n.connect(f); f.connect(a); a.connect(g); n.start(t, R()); n.stop(t + .06); }
  function whistle(x, z) {
    const c = ctxOf(), g = c && ear(c, x, z, 8, 200, .20); if (!g) return; const t = c.currentTime + .02, o = c.createOscillator(), a = c.createGain(), n = air(c), f = c.createBiquadFilter(), b = c.createGain(), F = [[0, 1250], [.09, 2350], [.26, 2420], [.33, 1500], [.40, 1480], [.52, 2650], [.78, 2720], [.86, 2300]];
    for (const q of [o.frequency, f.frequency]) { q.setValueAtTime(F[0][1], t); for (const [d, h] of F.slice(1)) q.linearRampToValueAtTime(h, t + d); }
    for (const [d, v] of [[0, 0], [.04, .8], [.27, .75], [.34, .12], [.42, .3], [.53, 1], [.76, .8], [.88, 0]]) d ? a.gain.linearRampToValueAtTime(v, t + d) : a.gain.setValueAtTime(v, t);
    f.type = "bandpass"; f.Q.value = 6; b.gain.value = .5; n.connect(f); f.connect(b); b.connect(a); o.connect(a); a.connect(g); for (const q of [o, n]) { q.start(t); q.stop(t + .9); }
  }
  CBZ.horseSound = { step: step, whistle: whistle, voice: voice, gate: gate, bugle: bugle, crack: crack };
})();
