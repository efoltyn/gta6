/* ============================================================
   systems/carsound.js — WHAT A CAR SOUNDS LIKE.

   Every car had the same engine: two recordings, played faster for a supercar
   and slower for a truck. Measured through a phone's speaker the Saetta and
   the Lido were one decibel apart, the electric cars burned petrol, and a
   crash was the sound of a punch. Nothing said how fast you were going but
   the engine, and nobody else's car made a sound at all.

   THE ENGINE IS BUILT, NOT PLAYED. An exhaust note is its cylinders: which one
   fires when, out of which pipe. A V8 with a crossed crank fires left, right,
   right, left, right, left, left, right, and that limp is its burble; a V12
   fires every sixty degrees and sings. So each kind of engine has its firing
   order here, and thirty-two turns of it are laid down pulse by pulse in two
   loops, once with the throttle open and once on the overrun. The revs are the
   speed they are played at. What does NOT move with the revs is the car: its
   pipes and its body, three resonances in hertz, after the loops. That is what
   an ear knows a car by, and why it works at every speed.

   ROUND IT: what it breathes, what whistles (a turbo, a gear, an electric
   motor), the pops when a hot one shuts its throttle.
   UNDER IT: the road by what it is made of (city/groundgrip.js KIND) and how
   fast it goes by, water, stones, snow, the tyres' cry on what is hard and
   their scrabble on what is loose, metal along a wall, the wind.
   BESIDE IT: the two or three nearest cars of the others, as they come, pass
   and go.
   AND ITS END: a crash by how fast it was.

   A PHONE'S SPEAKER gives nothing back under four hundred hertz, where most of
   an engine is. Loops are pulses, with their overtones up to the top, and on a
   phone (`small`) the weight goes from the bottom, which only eats the
   loudness, to where that speaker speaks.

   No recordings: the first car on a phone used to be another one than the
   second, because its files were still on the way.

     CBZ.carAudio = {
       start(), stop()
       drive(st)     every driven frame: { voice, rev 0..1, throttle 0..1, v m/s,
                     gear, shifted, skid 0..1, scrape 0..1, ground: kind, wet,
                     snow, tone (0.94..1.06, this one of its kind), open 0..1 }
       update(rev, throttle, skid, voice, shifted)     the short form (boats, the speedway)
       crash(ms, { dist })      ms: how hard, m/s
       land(ms)                 the wheels come down
       VOICES, loops(layout), state() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
  // its own stream of chance: a sound never moves the world's
  let seed = 90210; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const exp = Math.exp, sin = Math.sin;

  /* ---- 1. THE CYLINDERS ------------------------------------------------- */
  // degrees of the two turns at which one fires, and which pipe it goes to
  const even = (n, banks) => { const o = []; for (let i = 0; i < n; i++) o.push([720 / n * i, banks ? banks[i % banks.length] : 0]); return o; };
  const LAYOUT = {
    i4: { fire: even(4), uneven: 0.10, soft: 0.55 },
    i4hi: { fire: even(4), uneven: 0.14, soft: 0.38 },
    v6: { fire: even(6, [0, 1]), uneven: 0.16, soft: 0.55 },
    flat6: { fire: even(6, [0, 1]), uneven: 0.30, soft: 0.34 },
    i6d: { fire: even(6), uneven: 0.12, soft: 0.50, knock: 0.75 },                                   // a diesel: every stroke a hammer blow
    v8c: { fire: even(8, [0, 1, 1, 0, 1, 0, 0, 1]), uneven: 0.34, soft: 0.46 },                        // the crossed crank
    v8q: { fire: even(8, [0, 1, 1, 0, 1, 0, 0, 1]), uneven: 0.12, soft: 0.90 },                        // the same, behind three silencers
    v8f: { fire: even(8, [0, 1]), uneven: 0.16, soft: 0.30 },                                         // the flat one: two fours screaming in turn
    v12: { fire: even(12, [0, 1]), uneven: 0.19, soft: 0.28 },
    v12c: { fire: even(12, [0, 1]), uneven: 0.22, soft: 0.34 },                                       // an old one: no two of its trumpets the same length
    v12q: { fire: even(12, [0, 1]), uneven: 0.05, soft: 1.10 },
    i8: { fire: even(8, [0, 0, 1, 1]), uneven: 0.27, soft: 0.27 },                                    // eight in a row, two pairs of open pipes
    w16: { fire: even(16, [0, 1, 1, 0]), uneven: 0.09, soft: 0.42 },                                  // so many blows that they run together
    i8l: { fire: even(8), uneven: 0.20, soft: 0.40 },                                                  // eight in a row into one long pipe
    twin: { fire: [[0, 0], [315, 0]], uneven: 0.05, soft: 0.60 },                                     // forty-five degrees apart: potato, potato
  };
  const TURNS = 32, CYCLE = 1470, REF = 3600, RATE = 44100;       // thirty-two times two crank turns, at 3,600 a minute, 44.1 kHz
  const made = new Map();
  function loops(name) { const it = loopSteps(name); let r; while (!(r = it.next()).done) {} return r.value; }
  // (a few turns at a time, for the car he is walking up to: `soon`. Nobody else's chance gets into it between two of them)
  function* loopSteps(name) {
    let L = made.get(name); if (L) return L;
    const Y = LAYOUT[name] || LAYOUT.i4, n = TURNS * CYCLE, on = new Float32Array(n), off = new Float32Array(n); seed = 4001 + name.length * 77 + name.charCodeAt(name.length - 1) * 13 + Y.fire.length;
    // each cylinder its own length of pipe and its own strength, the same every turn: that is the half orders one hears as character
    const cyl = Y.fire.map((f) => ({ at: f[0] / 720 * CYCLE, bank: f[1], late: (rnd() - 0.5) * 60 * Y.uneven + f[1] * 34 * Y.uneven * 2, amp: 1 + (rnd() - 0.5) * 1.5 * Y.uneven, dull: 1 + f[1] * Y.uneven }));
    const lay = function (d, at, amp, soft, hiss, len) {
      // (every fall is a multiplication, not an exponential: a V12 is three hundred thousand of these, and it is laid while one gets in)
      const t1 = 13 * soft + 5, t2 = 1.2 + 3.2 * soft, back = Math.round(62 + 40 * soft), a1 = exp(-1 / t1), a2 = exp(-1 / t2), a3 = exp(-1 / (t1 * 1.9)), a4 = exp(-1 / (t2 * 2.4)), a5 = exp(-1 / (t1 * 2.6));
      let nz = 0, e1 = amp, e2 = amp, e3 = 0, e4 = 0, e5 = amp * hiss, j = ((at | 0) + n * 4) % n;
      for (let i = 0; i < len; i++) {
        if (i === back) e3 = e4 = 0.42 * amp;
        nz += (rnd() * 2 - 1 - nz) * 0.55;                             // the gas itself: a rush behind every blow
        d[j] += e1 - e2 - e3 + e4 + e5 * nz;
        e1 *= a1; e2 *= a2; e3 *= a3; e4 *= a4; e5 *= a5; if (++j === n) j = 0;
      }
    };
    for (let c = 0; c < TURNS; c++) { if (c && c % 4 === 0) { const s = seed; yield; seed = s; } for (const y of cyl) {
      const at = c * CYCLE + y.at + y.late;
      lay(on, at + (rnd() - 0.5) * 7, y.amp * (0.95 + rnd() * 0.10), Y.soft * y.dull, 0.25, 300);
      if (Y.knock) lay(on, at + 6, Y.knock * (0.5 + rnd() * 0.5), 0.05, 1.6, 90);
      // on the overrun nothing burns but what is left over: weaker, duller, no two alike, now and then a miss or a late one
      const k = rnd(); lay(off, at + (rnd() - 0.5) * 15, y.amp * (k < 0.06 ? 0.15 : k > 0.95 ? 1.5 : 0.62 + rnd() * 0.40), Y.soft * 1.9 * y.dull + 0.25, 0.20, 420);
      if (Y.knock) lay(off, at + 6, Y.knock * 0.45 * rnd(), 0.05, 1.4, 90);
    } }
    { const s = seed; yield; seed = s; }
    for (const d of [on, off]) { let m = 0, e = 0; for (let i = 0; i < n; i++) m += d[i]; m /= n; for (let i = 0; i < n; i++) { d[i] -= m; e += d[i] * d[i]; } const g = 0.20 / Math.sqrt(e / n || 1); for (let i = 0; i < n; i++) d[i] *= g; }
    made.set(name, L = { on: on, off: off }); return L;
  }

  /* ---- 2. THE VOICES ------------------------------------------------------
     rpm    idle and red line          vol   how much of it there is
     pipe, body, rasp   [Hz, how narrow, dB]: what does not move with the revs
     open   Hz the throttle lets out on top of `shut`
     lump   how unevenly it idles      bite   how hard it is driven into its own silencer
     air    [Hz, dB-ish] what it breathes      pops, turbo, gear   0..1
     hush   how much of the road and the wind one hears inside it (1: all) */
  const V = {
    sedan:  { lay: "i4",    rpm: [820, 6200],  vol: 0.096, pipe: [128, 1.6, 9],  body: [430, 1.3, 7],  rasp: [1350, 1.0, 3], shut: 700,  open: 3400, lump: 0.010, bite: 1.2, air: [620, 0.20], pops: 0,    turbo: 0,    gear: 0,    hush: 0.75 },
    v6:     { lay: "v6",    rpm: [700, 6400],  vol: 0.090, pipe: [112, 1.6, 9],  body: [365, 1.3, 7],  rasp: [1150, 1.0, 4], shut: 650,  open: 3600, lump: 0.008, bite: 1.3, air: [540, 0.22], pops: 0,    turbo: 0,    gear: 0,    hush: 0.70 },
    truck:  { lay: "v8q",   rpm: [620, 5000],  vol: 0.098, pipe: [92, 1.7, 10],  body: [300, 1.3, 8],  rasp: [900, 1.0, 4],  shut: 620,  open: 2600, lump: 0.012, bite: 1.5, air: [430, 0.26], pops: 0,    turbo: 0,    gear: 0,    hush: 0.80 },
    diesel: { lay: "i6d",   rpm: [600, 2300],  vol: 0.238, pipe: [82, 1.8, 10],  body: [250, 1.4, 8],  rasp: [1500, 0.9, 6], shut: 900,  open: 2600, lump: 0.006, bite: 1.8, air: [520, 0.30], pops: 0,    turbo: 0.55, gear: 0.10, hush: 0.70 },
    muscle: { lay: "v8c",   rpm: [700, 6300],  vol: 0.096, pipe: [102, 2.2, 12], body: [395, 1.6, 10], rasp: [1300, 1.1, 8], shut: 800,  open: 4200, lump: 0.030, bite: 2.6, air: [480, 0.30], pops: 0.45, turbo: 0,    gear: 0,    hush: 0.95 },
    limo:   { lay: "v8q",   rpm: [560, 6000],  vol: 0.048, pipe: [84, 1.5, 9],  body: [270, 1.2, 6],  rasp: [760, 1.0, 2],  shut: 460,  open: 2000, lump: 0.003, bite: 1.1, air: [360, 0.12], pops: 0,    turbo: 0,    gear: 0,    hush: 0.34 },
    flat6:  { lay: "flat6", rpm: [900, 8400],  vol: 0.115, pipe: [172, 2.0, 9],  body: [610, 1.7, 9],  rasp: [2100, 1.2, 8], shut: 1000, open: 6200, lump: 0.012, bite: 2.2, air: [860, 0.34], pops: 0.35, turbo: 0,    gear: 0.10, hush: 1.0 },
    sports: { lay: "v8f",   rpm: [950, 8600],  vol: 0.135, pipe: [205, 2.0, 9],  body: [780, 1.8, 10], rasp: [2500, 1.3, 7], shut: 1000, open: 6800, lump: 0.009, bite: 2.2, air: [940, 0.34], pops: 0.50, turbo: 0,    gear: 0.12, hush: 1.0 },
    v12:    { lay: "v12",   rpm: [1000, 8800], vol: 0.084, pipe: [230, 1.8, 8],  body: [900, 1.6, 9],  rasp: [2800, 1.2, 7], shut: 1000, open: 7200, lump: 0.006, bite: 1.9, air: [1000, 0.38], pops: 0.45, turbo: 0,   gear: 0.14, hush: 1.0 },
    hyper:  { lay: "v12",   rpm: [1100, 9800], vol: 0.095, pipe: [290, 2.2, 9],  body: [1180, 2.0, 11], rasp: [3400, 1.4, 9], shut: 1300, open: 9000, lump: 0.007, bite: 3.0, air: [1250, 0.50], pops: 0.90, turbo: 0,  gear: 0.42, hush: 1.0 },       // the Saetta: nothing between it and one's ears but glass; its gears sing
    spyder: { lay: "v12c",  rpm: [820, 7300],  vol: 0.121, pipe: [150, 1.9, 9],  body: [520, 1.9, 11], rasp: [1500, 1.1, 6], shut: 900,  open: 4600, lump: 0.022, bite: 1.7, air: [430, 0.95], pops: 0.30, turbo: 0,    gear: 0.22, hush: 1.5 },       // the Lido: twelve brass trumpets under a thin lid, and no roof
    hush:   { lay: "v12q",  rpm: [500, 5600],  vol: 0.027, pipe: [70, 1.3, 9],  body: [215, 1.1, 5],  rasp: [620, 1.0, 1],  shut: 380,  open: 1500, lump: 0.001, bite: 1.0, air: [300, 0.08], pops: 0,    turbo: 0,    gear: 0,    hush: 0.20 },       // the Obelisk: one looks at the needle to know that it runs
    massif: { lay: "v8c",   rpm: [640, 6500],  vol: 0.130, pipe: [78, 2.4, 13],  body: [222, 1.8, 11], rasp: [660, 1.0, 8],  shut: 700,  open: 3400, lump: 0.018, bite: 3.0, air: [420, 0.34], pops: 0.80, turbo: 0.80, gear: 0,    hush: 0.60 },       // the Massiv: out of both flanks under the doors, two turbos over it
    tender: { lay: "v12q",  rpm: [520, 5900],  vol: 0.040, pipe: [76, 1.4, 10], body: [236, 1.2, 7],  rasp: [700, 1.0, 2],  shut: 420,  open: 2100, lump: 0.002, bite: 1.1, air: [330, 0.14], pops: 0,    turbo: 0,    gear: 0,    hush: 1.10 },       // the Spinnaker: one hears the water it is not on
    eight:  { lay: "i8",    rpm: [950, 7900],  vol: 0.158, pipe: [168, 2.3, 12], body: [560, 1.9, 12], rasp: [1900, 1.2, 10], shut: 1200, open: 6400, lump: 0.026, bite: 3.2, air: [560, 0.60], pops: 0.85, turbo: 0,    gear: 0.46, hush: 1.35 },      // the Schwinge: pipes that end under the door, gears cut straight
    menhir: { lay: "v12q",  rpm: [520, 6000],  vol: 0.034, pipe: [66, 1.5, 11], body: [205, 1.2, 7],  rasp: [600, 1.0, 2],  shut: 400,  open: 1900, lump: 0.001, bite: 1.2, air: [310, 0.10], pops: 0,    turbo: 0.22, gear: 0,    hush: 0.18 },
    w16:    { lay: "w16",   rpm: [820, 7100],  vol: 0.112, pipe: [118, 2.3, 12], body: [470, 1.7, 10], rasp: [1750, 1.1, 6], shut: 850,  open: 4600, lump: 0.006, bite: 2.7, air: [620, 0.70], pops: 0.40, turbo: 0.95, gear: 0.10, hush: 0.62 },       // the Couronne: a waterfall behind a wall, four turbos drawing breath
    talon:  { lay: "v8f",   rpm: [1200, 9200], vol: 0.128, pipe: [240, 2.2, 10], body: [980, 2.0, 11], rasp: [3000, 1.4, 9], shut: 1200, open: 8000, lump: 0.010, bite: 2.9, air: [1050, 0.42], pops: 0.80, turbo: 0.45, gear: 0.50, hush: 1.05 },      // the Artiglio: a flat crank with short pipes; over it the whine of its motors
    blown8: { lay: "i8l",   rpm: [600, 5600],  vol: 0.124, pipe: [108, 2.1, 12], body: [360, 1.8, 10], rasp: [1150, 1.1, 7], shut: 800,  open: 3800, lump: 0.016, bite: 2.0, air: [560, 0.80], pops: 0.25, turbo: 0.60, gear: 0.46, hush: 0.90 },       // the Halcyon: a deep even beat, and the blower's gears howling over it
    bike:   { lay: "i4hi",  rpm: [1150, 11500], vol: 0.110, pipe: [260, 1.9, 8], body: [880, 1.6, 9],  rasp: [2900, 1.2, 7], shut: 1100, open: 6800, lump: 0.012, bite: 2.2, air: [1100, 0.34], pops: 0.25, turbo: 0,   gear: 0.16, hush: 1.6 },
    twin:   { lay: "twin",  rpm: [780, 5600],  vol: 0.189, pipe: [104, 2.2, 12], body: [345, 1.6, 9],  rasp: [1150, 1.0, 7], shut: 850,  open: 3600, lump: 0.030, bite: 2.8, air: [520, 0.26], pops: 0.50, turbo: 0,    gear: 0,    hush: 1.6 },
    ev:     { ev: true,     rpm: [0, 16000],   vol: 0.055, shut: 5200, open: 5200, lump: 0, air: [500, 0], pops: 0, turbo: 0, gear: 0, hush: 0.62 },
  };

  /* ---- 3. THE GROUND ------------------------------------------------------
     roar  the tread on the road: [Hz, how much]       grain  stones, crumbs, crust: [Hz, how much]
     cry   how much of a slide is a cry (the rest is scrabble) */
  const GROUND = {
    asphalt: { roar: [640, 1.00], grain: [2600, 0.00], cry: 1.00 },
    setts:   { roar: [420, 1.70], grain: [900, 0.55],  cry: 0.55 },
    dirt:    { roar: [330, 1.30], grain: [1900, 1.00], cry: 0.00 },
    grass:   { roar: [260, 1.10], grain: [700, 0.35],  cry: 0.00 },
    sand:    { roar: [230, 1.20], grain: [3400, 0.45], cry: 0.00 },
    packed:  { roar: [360, 0.70], grain: [1300, 0.50], cry: 0.06 },
    snow:    { roar: [210, 0.75], grain: [820, 0.80],  cry: 0.00 },
  };

  /* ---- 4. THE STUFF IT IS MADE OF, once ---------------------------------- */
  let C = null, buf = null;
  const small = () => !!CBZ.isMobileDevice || CBZ.deviceClass === "phone";
  function ctxNow() { const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); return c && c.state !== "suspended" && c.state !== "closed" ? c : null; }
  function buffer(d) { const b = C.createBuffer(1, d.length, RATE); b.getChannelData(0).set(d); return b; }
  function stuff(c) {
    if (buf && C === c) return buf; C = c; seed = 1777; buf = { eng: new Map(), wave: new Map() };
    // wind and road: a noise that does not repeat to the ear, five hertz to the top, a shade of red in it
    const n = RATE * 2.3 | 0, a = new Float32Array(n); let q = 0; for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; q += (w - q) * 0.16; a[i] = w * 0.42 + q * 1.1; }
    for (let i = 0; i < 2000; i++) { const t = i / 2000; a[i] = a[i] * t + a[n - 2000 + i] * (1 - t); } buf.noise = buffer(a.subarray(0, n - 2000));
    // stones: single knocks, none like the last
    const m = RATE * 1.9 | 0, g = new Float32Array(m); for (let k = 0; k < 620; k++) { const s = Math.pow(rnd(), 2.2) * 0.9 + 0.08; ring(g, rnd() * m | 0, s, 0.10 + rnd() * 0.55, 40 + rnd() * 240, true); } buf.grain = buffer(g);
    // a panel giving way: a hundred buckles that come thick and then thin, over the rush of the metal
    const p = RATE * 1.25 | 0, h = new Float32Array(p); for (let k = 0; k < 190; k++) { const at = Math.pow(rnd(), 2.6) * p * 0.86 | 0, s = (0.25 + rnd() * 0.75) * Math.exp(-at / (p * 0.34)), f = 0.035 + Math.pow(rnd(), 1.6) * 0.34; ring(h, at, s, f, 110 + rnd() * 900, false); }
    let z = 0, w = 1.5; const fall = exp(-1 / (p * 0.13)); for (let i = 0; i < p; i++) { z += (rnd() * 2 - 1 - z) * 0.45; const y = (h[i] * 0.55 + z * w) * 1.15; h[i] = y / Math.sqrt(1 + y * y); w *= fall; } buf.crush = buffer(h);
    // a pop in a hot pipe
    const r = RATE * 0.11 | 0, x = new Float32Array(r); z = 0; for (let i = 0; i < r; i++) { z += (rnd() * 2 - 1 - z) * 0.5; x[i] = (Math.sin(i * 0.030 * Math.exp(-i / 2600)) * 0.9 + z * 1.4) * Math.exp(-i / 520) * Math.min(1, i / 9); } buf.pop = buffer(x);
    return buf;
  }
  // something struck, ringing out: f radians a sample, l samples to a third
  function ring(d, at, s, f, l, round) {
    const n = d.length, q = exp(-1 / l), c = 2 * q * Math.cos(f), k = -q * q; let y1 = s * q * sin(f), y2 = 0, j = at, N = l * 3 | 0; if (!round) N = Math.min(N, n - at);
    for (let i = 0; i < N; i++) { d[j] += y2; const y = c * y1 + k * y2; y2 = y1; y1 = y; if (++j === n) j = 0; }
  }
  const engBuf = (name) => { let b = buf.eng.get(name); if (!b) { if (buf.eng.size > 4) for (const k of buf.eng.keys()) if (k !== "i4") { buf.eng.delete(k); made.delete(k); break; }          // (380 KB each: the last five one drove)
    const L = loops(name); buf.eng.set(name, b = { on: buffer(L.on), off: buffer(L.off) }); } return b; };
  // a soft wall: what is loud is pressed, and what is pressed grows overtones. A shade lopsided, as a pipe is
  function wave(bite) {
    const k = Math.round(bite * 10); let c = buf.wave.get(k); if (c) return c; const N = 1024; c = new Float32Array(N); const b = k / 10, top = Math.tanh(b * 1.0);
    for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1; c[i] = (x >= 0 ? Math.tanh(b * x) : Math.tanh(b * 0.82 * x) / 0.90) / top; } buf.wave.set(k, c); return c;
  }

  /* ---- 5. YOUR CAR ------------------------------------------------------- */
  const gain = (v) => { const g = C.createGain(); g.gain.value = v == null ? 0.0001 : v; return g; };
  const filt = (type, f, q, db) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; if (db != null) b.gain.value = db; return b; };
  const src = (b, rate, off) => { const s = C.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate || 1; s.start(C.currentTime, off || 0); return s; };
  const chain = (...n) => { for (let i = 0; i + 1 < n.length; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const to = (p, v, tau, eps) => {
    const tol = eps != null ? eps : Math.max(0.001, Math.abs(v) * 0.015);
    if (p._lv !== undefined && Math.abs(v - p._lv) <= tol) return;
    p._lv = v;
    p.setTargetAtTime(v, C.currentTime, tau);
  };
  const now = () => (typeof performance !== "undefined" ? performance.now() : 0) * 0.001;

  let rig = null, fed = 0;
  function start() {
    const c = ctxNow(), out = CBZ.audioLoopBus && CBZ.audioLoopBus(); if (rig || !c || !out) return; stuff(c); const R = { all: [], voice: "", f: 0.17, load: 0, spool: 0, gear: 0, rev: 0.17, hot: 0, popT: 0, wob: 0, gust: 1 }, s = small();
    const own = (x) => { R.all.push(x); return x; };
    // the car's own noise stands apart from the road's: a shift, a dead engine, touches only the first
    R.eng = gain(); R.eng.connect(out);
    R.pre = gain(1); R.sh = C.createWaveShaper(); R.sh.curve = wave(1.5); R.p1 = filt("peaking", 120, 1.6, 0); R.p2 = filt("peaking", 430, 1.4, 0); R.p3 = filt("peaking", 1500, 1, 0); R.lp = filt("lowpass", 1500, 0.4); R.hp = filt("highpass", s ? 95 : 38, 0.5);
    R.sp = filt("highshelf", s ? 520 : 900, 0.7, s ? 5 : 0);          // the small speaker: up where it speaks
    chain(R.pre, R.sh, R.p1, R.p2, R.p3, R.lp, R.hp, R.sp, R.eng);
    R.on = gain(); R.off = gain(); R.on.connect(R.pre); R.off.connect(R.pre);
    // what it breathes, in time with its valves
    R.airF = filt("bandpass", 600, 0.9); R.air = gain(); R.beat = gain(0); own(src(buf.noise, 1, 0.4)).connect(R.airF); chain(R.airF, R.air, R.eng); R.beat.connect(R.air.gain);
    // what whistles
    R.w1 = C.createOscillator(); R.w1.type = "triangle"; R.w1.frequency.value = 400; R.w2 = C.createOscillator(); R.w2.type = "sine"; R.w2.frequency.value = 800; R.g1 = gain(); R.g2 = gain(); R.w1.connect(R.g1); R.w2.connect(R.g2); R.g1.connect(R.eng); R.g2.connect(R.eng); R.w1.start(); R.w2.start(); own(R.w1); own(R.w2);
    // the road, the water on it, the stones in it, the wind
    const nz = own(src(buf.noise, 0.83, 1.1)); R.roarF = filt("bandpass", 600, 0.55); R.roar = gain(); nz.connect(R.roarF); chain(R.roarF, R.roar, out);
    R.wetF = filt("highpass", 2600, 0.3); R.wet = gain(); nz.connect(R.wetF); chain(R.wetF, R.wet, out);
    R.stone = own(src(buf.grain, 1, 0.2)); R.stoneF = filt("bandpass", 1900, 0.8); R.stones = gain(); chain(R.stone, R.stoneF, R.stones, out);
    R.windF = filt("bandpass", 520, 0.5); R.wind = gain(); own(src(buf.noise, 0.61, 1.7)).connect(R.windF); chain(R.windF, R.wind, out);
    // the tyres' cry: two tones that rub against each other, broken by the tread; and metal along a wall
    R.cry = gain(); R.cryF = filt("bandpass", 1150, 3.2); R.c1 = C.createOscillator(); R.c2 = C.createOscillator(); R.c1.type = R.c2.type = "sawtooth"; R.c1.frequency.value = 610; R.c2.frequency.value = 655; const rough = gain(900), rasp = gain(0.55); nz.connect(rasp); rasp.connect(R.cryF); R.stone.connect(rough); rough.connect(R.c1.frequency); rough.connect(R.c2.frequency); R.c1.connect(R.cryF); R.c2.connect(R.cryF); chain(R.cryF, R.cry, out); R.c1.start(); R.c2.start(); own(R.c1); own(R.c2);
    R.scrF = filt("bandpass", 2300, 2.2); R.scr = gain(); nz.connect(R.scrF); R.stone.connect(R.scrF); chain(R.scrF, R.scr, out);
    fed = now(); rig = R; starter(R);
  }
  function starter(R) {
    // a starter turns it over four times and it catches: the crank is the loop itself, dragged
    R.crank = C.currentTime + 0.42;
  }
  function stop() {
    const R = rig; rig = null; if (!R || !C) return; const t = C.currentTime;
    const outs = [R.eng, R.roar, R.wet, R.stones, R.wind, R.cry, R.scr];
    for (const g of outs) { try { g.gain._lv = undefined; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, 0.06); } catch (e) {} }
    for (const s of R.all.concat([R.sOn, R.sOff])) if (s) { try { s.stop(t + 0.5); } catch (e) {} }
    setTimeout(function () {
      for (const n of outs) { try { n.disconnect(); } catch (e) {} }
      for (const n of [R.pre, R.sh, R.p1, R.p2, R.p3, R.lp, R.hp, R.sp, R.on, R.off, R.airF, R.air, R.beat, R.g1, R.g2, R.roarF, R.wetF, R.stoneF, R.windF, R.cryF, R.scrF]) {
        if (n) { try { n.disconnect(); } catch (e) {} }
      }
      for (const s of R.all.concat([R.sOn, R.sOff])) if (s) { try { s.disconnect(); } catch (e) {} }
    }, 600);
  }
  function shot(b, out, vol, rate, at, dur, f) {
    const s = C.createBufferSource(), g = gain(vol); s.buffer = b; s.playbackRate.value = rate; if (f) chain(s, f, g, out); else chain(s, g, out);
    const t = at || C.currentTime; if (dur) { g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0.0001, t + dur, dur * 0.35); s.start(t); s.stop(t + dur * 3); } else s.start(t); return s;
  }
  function voiceOn(R, name) {
    const F = V[name] || V.sedan; R.voice = name; R.F = F; const s = small(), t = C.currentTime;
    for (const q of [R.sOn, R.sOff]) if (q) { try { q.stop(t + 0.02); } catch (e) {} } R.sOn = R.sOff = null;
    if (F.ev) return;
    const b = engBuf(F.lay); R.sOn = src(b.on, 0.25); R.sOff = src(b.off, 0.25); R.sOn.connect(R.on); R.sOn.connect(R.beat); R.sOff.connect(R.off);
    R.sh.curve = wave(F.bite);
    for (const [f, q] of [[R.p1, F.pipe], [R.p2, F.body], [R.p3, F.rasp]]) { f.Q.value = q[1]; f.gain.value = q[2]; }
    // a pipe that speaks under two hundred hertz says nothing out of a phone: the body and the rasp carry it there
    if (s) { R.p1.gain.value = F.pipe[2] * 0.45; R.p2.gain.value = F.body[2] + 2; R.p3.gain.value = F.rasp[2] + 1.5; }
  }
  const st0 = { voice: "sedan", rev: 0, throttle: 0, skid: 0, v: 0 };
  function update(rev, throttle, skid, voice, shifted) { st0.voice = V[voice] ? voice : "sedan"; st0.rev = rev; st0.throttle = +throttle || 0; st0.skid = skid; st0.shifted = shifted; st0.v = 0; st0.water = true; drive(st0); }
  function drive(S) {
    if (!ctxNow()) return; if (!rig) start(); const R = rig; if (!R) return; const T = now(), dt = clamp(T - fed, 0.001, 0.1); fed = T;
    if (S.voice !== R.voice || !R.F) voiceOn(R, V[S.voice] ? S.voice : "sedan"); const F = R.F, s = small(), tone = S.tone || 1, t = C.currentTime, v = Math.abs(S.v || 0);
    const rev = clamp(((S.rev || 0) - 0.17) / 0.79, 0, 1.12), want = clamp(+S.throttle || 0, 0, 1);
    R.load += (want - R.load) * Math.min(1, dt * (want > R.load ? 16 : 9)); const load = R.load;
    if (F.ev) electric(R, F, v, load, want, tone); else burning(R, F, S, rev, load, want, tone, dt, t);
    ground(R, F, S, v, dt, s);
  }
  function burning(R, F, S, rev, load, want, tone, dt, t) {
    // it does not idle like a clock
    R.wob += ((rnd() - 0.5) * 2 - R.wob) * Math.min(1, dt * 9); const idle = 1 - clamp(rev * 5, 0, 1);
    let rpm = lerp(F.rpm[0], F.rpm[1], rev) * tone * (1 + R.wob * F.lump * (0.35 + idle * 1.6)); const crank = t < R.crank;
    if (crank) rpm = 230 + 60 * Math.sin((R.crank - t) * 58);
    const rate = clamp(rpm / REF, 0.03, 4), tau = S.shifted ? 0.022 : 0.030; to(R.sOn.playbackRate, rate, tau); to(R.sOff.playbackRate, rate, tau);
    // open throttle, shut throttle: not louder and softer, two different sounds
    const open = clamp(load * 1.15, 0, 1); to(R.on.gain, Math.sqrt(open) * 1.05, 0.03); to(R.off.gain, Math.sqrt(1 - open * 0.92) * (0.62 + idle * 0.18), 0.04);
    to(R.pre.gain, 0.80 + load * 0.55 + rev * 0.20, 0.05);
    to(R.p1.frequency, F.pipe[0] * tone, 0.1); to(R.p2.frequency, F.body[0] * tone, 0.1); to(R.p3.frequency, F.rasp[0] * tone, 0.1);
    to(R.lp.frequency, clamp(F.shut * (1.35 + rev * 1.3) + F.open * load * (0.35 + rev * 0.65), 200, 16000), 0.05);
    const vol = F.vol * 0.36 * (0.52 + idle * 1.0 + rev * 0.20 + load * (0.20 + rev * 0.24)) * (crank ? 0.9 : 1);
    if (S.shifted) { R.eng.gain._lv = undefined; R.eng.gain.cancelScheduledValues(t); R.eng.gain.setTargetAtTime(vol * 0.28, t, 0.012); R.eng.gain.setTargetAtTime(vol, t + 0.085, 0.030); if (F.pops > 0.6 && want > 0.7) pop(R, F, t + 0.05, 1.1); }
    else if (!(R.cutTo > t)) to(R.eng.gain, vol, 0.045); if (S.shifted) R.cutTo = t + 0.13;
    // down a gear with the foot off: a stab of gas between the two, for those that do it
    if (S.gear < R.gear && want < 0.3 && F.pops > 0.3 && rev > 0.25) R.load = Math.max(R.load, 0.55); R.gear = S.gear || 0;
    to(R.airF.frequency, F.air[0] * (0.75 + rev * 0.85), 0.06); const air = F.air[1] * (0.05 + load * (0.30 + rev * 0.65)); to(R.air.gain, air * 0.75, 0.05); to(R.beat.gain, air * 2.6, 0.05);
    // a turbo takes half a second to wake and lets go with a sigh
    if (F.turbo) { const w = load * clamp(rev * 1.6, 0, 1); if (R.spool > 0.45 && want < 0.1 && !(R.sigh > t)) { R.sigh = t + 0.9; sigh(R, R.spool * F.turbo, t); } R.spool += (w - R.spool) * Math.min(1, dt * (w > R.spool ? 2.4 : 3.4)); to(R.w1.frequency, 1800 + R.spool * 5200, 0.05); to(R.g1.gain, 0.0001 + F.turbo * R.spool * R.spool * 0.085, 0.05); }
    // straight-cut gears: they sing with the wheels, not with the engine
    else if (F.gear) { to(R.w1.frequency, clamp(140 + rpm * 0.31, 60, 6000), 0.03); to(R.g1.gain, 0.0001 + F.gear * (0.012 + 0.055 * rev * (0.35 + load * 0.65)), 0.06); } else to(R.g1.gain, 0.0001, 0.1);
    to(R.g2.gain, 0.0001, 0.1);
    // pops: hot, high, and the throttle shut
    if (F.pops) { if (load > 0.55 && rev > 0.45) R.hot = Math.min(1.5, R.hot + dt * 2); else if (want < 0.08 && R.hot > 0 && rev > 0.16) { R.hot -= dt * 1.1; R.popT -= dt; if (R.popT <= 0) { pop(R, F, t + rnd() * 0.02, clamp(R.hot, 0.25, 1)); R.popT = 0.05 + rnd() * 0.26 / F.pops; } } else R.hot = Math.max(0, R.hot - dt * (want < 0.08 ? 3 : 0.6)); }
  }
  function pop(R, F, at, k) { shot(buf.pop, R.p2, (0.30 + rnd() * 0.45) * k * F.pops * 1.5, (0.75 + rnd() * 0.7) * (F.body[0] > 700 ? 1.45 : 1), at); }
  function sigh(R, k, t) { const f = filt("bandpass", 4200, 0.8); f.frequency.setValueAtTime(5200, t); f.frequency.setTargetAtTime(1500, t, 0.11); shot(buf.noise, R.eng, k * 0.9, 1, t, 0.17, f); }
  // no pistons: a tone that climbs with the wheels, its shadow a fifth over it, and nothing at all when it stands
  function electric(R, F, v, load, want, tone) {
    const k = clamp(v / 3, 0, 1), push = 0.30 + load * 0.70 + (want < 0.05 ? 0.14 : 0); to(R.eng.gain, F.vol * (0.4 + k * 0.6), 0.06);
    to(R.w1.frequency, (170 + v * 27) * tone, 0.03); to(R.w2.frequency, (170 + v * 27) * 2.51 * tone, 0.03); to(R.g1.gain, 0.0001 + k * push * 0.62, 0.05); to(R.g2.gain, 0.0001 + k * push * 0.34, 0.05);
    to(R.on.gain, 0.0001, 0.05); to(R.off.gain, 0.0001, 0.05); to(R.air.gain, 0.0001, 0.05); to(R.beat.gain, 0, 0.05);
  }
  function ground(R, F, S, v, dt, s) {
    const G = GROUND[S.ground] || GROUND.asphalt, dry = S.water ? 0 : 1, down = S.air ? 0 : dry, wet = clamp(S.wet || 0, 0, 1) * (S.ground === "asphalt" || S.ground === "setts" || !S.ground ? 1 : 0.35), h = F.hush, q = clamp(v / 27, 0, 3), skid = clamp(S.skid || 0, 0, 1), loose = 1 - G.cry;
    // the tread: nothing at a walk, as loud as a quiet engine at sixty, twice that at a hundred and twenty
    const roar = down * h * G.roar[1] * 0.105 * Math.pow(q, 1.25) * (s ? 0.85 : 1); to(R.roarF.frequency, G.roar[0] * (0.7 + 0.45 * Math.min(1.8, q)) * (s ? 1.5 : 1), 0.08); to(R.roar.gain, 0.0001 + roar * (1 + wet * 0.4), 0.08);
    if (wet > 0.2 && skid > 0.1) to(R.wet.gain, 0.0001 + wet * (0.03 + skid * 0.10), 0.04);
    else to(R.wet.gain, 0.0001 + down * wet * (0.35 + h * 0.65) * 0.060 * Math.pow(q, 1.1), 0.08);
    const pebbles = down * G.grain[1] * (0.45 + h * 0.4) * (0.20 * Math.pow(Math.min(1.4, q), 0.8) + skid * loose * 0.22); to(R.stoneF.frequency, G.grain[0] * (0.8 + 0.4 * Math.min(1.5, q)), 0.08); to(R.stone.playbackRate, clamp(0.35 + q * 0.75 + skid * loose * 0.4, 0.2, 2), 0.08); to(R.stones.gain, 0.0001 + pebbles, 0.05);
    // the wind goes with the square of it, in gusts, and through an open car it is most of what one hears
    R.gust += ((0.72 + rnd() * 0.56) - R.gust) * Math.min(1, dt * 3.2); const open = S.open == null ? 0 : S.open; to(R.windF.frequency, (330 + 330 * Math.min(2, v / 40)) * (s ? 1.7 : 1), 0.1); to(R.wind.gain, 0.0001 + dry * (h * 0.65 + open * 1.1) * 0.080 * Math.pow(v / 40, v < 40 ? 2.1 : 1.1) * R.gust, 0.09);
    // rubber cries on what is hard and dry, hisses in the wet, and scrabbles on the rest (stones, above)
    const cry = (S.air ? 0 : skid * skid) * G.cry * (1 - wet * 0.72), hz = (520 + skid * 260 + Math.min(1, v / 30) * 130) * (1 + (R.gust - 1) * 0.30); to(R.c1.frequency, hz, 0.05); to(R.c2.frequency, hz * 1.071, 0.05); to(R.cryF.frequency, hz * 1.95, 0.05); to(R.cry.gain, 0.0001 + cry * 0.15, skid > 0.05 ? 0.035 : 0.08);
    to(R.scr.gain, 0.0001 + clamp(S.scrape || 0, 0, 1) * 0.34, 0.03);
  }
  // the wheels come down after a jump, or into a hole: the springs, the arches, the tool box
  function land(ms) {
    if (!ctxNow() || !CBZ.audioSfxBus) return; stuff(CBZ.getAudioCtx()); const k = clamp((ms - 1.2) / 8, 0, 1); if (k <= 0) return; const out = CBZ.audioSfxBus(), t = C.currentTime;
    thud(out, 0.12 + k * 0.40, 105, 46, 0.11 + k * 0.07, t); shot(buf.crush, out, 0.03 + k * 0.15, 1.25 - k * 0.3, t + 0.012, 0.05 + k * 0.12, filt("lowpass", 1500 + k * 1500, 0.5));
  }
  function thud(out, g, f0, f1, dur, t) {
    const o = C.createOscillator(), a = gain(0.0001); o.type = "triangle"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); a.gain.setValueAtTime(g, t); a.gain.setTargetAtTime(0.0001, t + dur * 0.35, dur * 0.4); chain(o, a, out); o.start(t); o.stop(t + dur * 4);
  }

  /* ---- 6. A CRASH ---------------------------------------------------------
     By how hard (m/s, what a wall at that speed would do). A car park at five
     miles an hour is plastic and a bump; at twenty a wing goes; at forty it
     is half a second of steel giving way, the glass after it, and then small
     things coming to rest. Three hits, not one: the front meets it, the car
     follows, what was loose arrives. */
  let lastCrash = -1;
  function crash(ms, o) {
    const c = ctxNow(), out = CBZ.audioSfxBus && CBZ.audioSfxBus(); if (!c || !out) return; stuff(c); const t = c.currentTime, d = (o && o.dist) || 0; if (d > 170 || (t - lastCrash < 0.09 && !(ms > crash.last * 1.4))) return; lastCrash = t; crash.last = ms;
    const k = clamp(ms / 20, 0.04, 1.25), far = 1 / (1 + Math.pow(d / 13, 1.35)), bus = gain(far), dull = filt("lowpass", clamp(15000 / (1 + d / 16), 700, 15000), 0.3); chain(dull, bus, out); const s = small(), at = t + d / 343;
    const len = 0.05 + 0.62 * Math.pow(k, 1.15), g = 0.045 + 0.40 * Math.min(1.1, Math.pow(k, 0.85));
    thud(dull, g * (s ? 0.5 : 1), lerp(150, 92, Math.min(1, k)), lerp(70, 34, Math.min(1, k)), 0.07 + 0.17 * Math.min(1, k), at);
    if (s) thud(dull, g * 0.55, 420, 190, 0.045 + 0.05 * k, at);                                                   // (what a phone can say of it: the panel's boom)
    shot(buf.crush, dull, g * 0.95, 1.35 - 0.55 * Math.min(1, k), at, len, filt("lowpass", 1100 + 7000 * Math.min(1, k * 1.3), 0.4));
    if (k > 0.22) shot(buf.crush, dull, g * 0.55, 0.78 - 0.2 * Math.min(1, k), at + 0.045 + 0.04 * k, len * 0.9, filt("peaking", 700, 1.2, 6));
    if (k > 0.32) for (let i = 0, n = Math.round(3 + k * 7); i < n; i++) shot(buf.grain, dull, (0.03 + rnd() * 0.08) * Math.min(1, k), 0.7 + rnd() * 0.9, at + len * 0.7 + rnd() * (0.5 + k * 0.9), 0.05 + rnd() * 0.09, filt("highpass", 900 + rnd() * 1600, 0.4));
    if (CBZ.sfx) { if (k > 0.10) CBZ.sfx("car_metal", { dist: d || undefined, volume: Math.min(1, 0.20 + k * 0.7) * far, pitch: 1.18 - 0.4 * Math.min(1, k) }); }
  }
  crash.last = 0;

  /* ---- 7. THE OTHERS ------------------------------------------------------
     The two nearest that move (three, off a phone): their tyres, their engine
     under it, a voice each that falls as they pass. Chosen five times a second,
     moved every frame. */
  const pass = []; let pickT = 0;
  function passer() {
    const c = C, out = CBZ.audioLoopBus(), P = { car: null, k: 0, stop: null }; P.g = gain(); P.lp = filt("lowpass", 5000, 0.3); P.pan = c.createStereoPanner ? c.createStereoPanner() : gain(1); chain(P.lp, P.pan, P.g, out);
    P.n = src(buf.noise, 0.8 + pass.length * 0.13, 0.3 + pass.length * 0.6); P.nf = filt("bandpass", 720, 0.45); P.ng = gain(); chain(P.n, P.nf, P.ng, P.lp); P.e = src(engBuf("i4").on, 0.5); P.ef = filt("peaking", 380, 1.2, 8); P.eg = gain(); chain(P.e, P.ef, P.eg, P.lp); return P;
  }
  function others(dt) {
    const g = CBZ.game, L = CBZ.cityCars, cam = CBZ.camera && CBZ.camera.position; const c = ctxNow(); if (!c || !L || !cam || !g || g.state !== "playing" || !CBZ.audioLoopBus || !CBZ.audioLoopBus()) return quiet(); stuff(c); const n = small() ? 2 : 3, ear = CBZ.player && CBZ.player.pos ? CBZ.player.pos : cam;
    if ((pickT -= dt) <= 0) {
      pickT = 0.2; const best = [];
      // (CBZ.moreCars: what is no city car and has an engine, and one marked `idle` is heard standing: the prison's trash truck)
      const X = CBZ.moreCars, nx = X ? X.length : 0;
      for (let i = 0; i < L.length + nx; i++) { const q = i < L.length ? L[i] : X[i - L.length]; if (!q || q.player || q.dead || !q.pos) continue; const s = Math.hypot(q.vx || 0, q.vz || 0) || Math.abs(q.v || 0); if (s < 2.5 && !q.idle) continue; const dx = q.pos.x - ear.x, dz = q.pos.z - ear.z, d2 = dx * dx + dz * dz; if (d2 > 60 * 60) continue; const w = d2 / (4 + s); let j = best.length; while (j > 0 && best[j - 1][0] > w) j--; if (j < n) { best.splice(j, 0, [w, q]); if (best.length > n) best.pop(); } }
      if (best.length && !pass.length) for (let i = 0; i < n; i++) pass.push(passer());
      for (const P of pass) if (P.car && !best.some((b) => b[1] === P.car)) P.go = true;
      for (const b of best) if (!pass.some((P) => P.car === b[1])) { const P = pass.find((p) => !p.car || (p.go && p.k < 0.02)); if (P) { P.car = b[1]; P.go = false; P.k = 0; P.big = /truck|semi|bus|tanker|fire|armou?red|van/i.test((b[1].model && (b[1].model.name + " " + (b[1].model.body || ""))) || ""); P.ev = CBZ.engineBay && CBZ.engineBay.kindOf && CBZ.engineBay.kindOf(b[1]) === "ev"; } } else pass.find((P) => P.car === b[1]).go = false;
    }
    const Y = CBZ.player && CBZ.player._vehicle, uvx = (Y && Y.vx) || 0, uvz = (Y && Y.vz) || 0, fx = cam.x, m = CBZ.camera.matrixWorld && CBZ.camera.matrixWorld.elements;
    for (const P of pass) {
      const q = P.car; if (!q) { if (P.g.gain._lv !== 0.0001) to(P.g.gain, 0.0001, 0.05, 0); continue; }
      const dx = q.pos.x - ear.x, dz = q.pos.z - ear.z, d = Math.max(1.5, Math.hypot(dx, dz)), qx = q.vx || Math.sin(q.heading || 0) * (q.v || 0), qz = q.vz || Math.cos(q.heading || 0) * (q.v || 0), s = Math.hypot(qx, qz);
      P.k += ((P.go || q.dead ? 0 : 1) - P.k) * Math.min(1, dt * 7); if (P.k < 0.01 && P.go) { P.car = null; P.go = false; continue; }
      const away = ((qx - uvx) * dx + (qz - uvz) * dz) / d, dop = clamp(343 / (343 + away), 0.80, 1.25), near = Math.pow(Math.min(1, 5.5 / d), 1.15), side = m ? clamp((dx * m[0] + dz * m[2]) / d, -1, 1) : 0, inside = Y ? 0.55 : 1;
      to(P.g.gain, 0.0001 + P.k * near * inside * (P.big ? 0.62 : 0.42), 0.05); if (P.pan.pan) to(P.pan.pan, side * Math.min(0.85, d / 6), 0.05); to(P.lp.frequency, clamp(9000 / (1 + d / 22), 700, 9000) * (away > 0 ? 0.8 : 1), 0.06);
      to(P.nf.frequency, (P.big ? 420 : 760) * (0.7 + Math.min(1.4, s / 26) * 0.5) * dop, 0.05); to(P.ng.gain, 0.62 * Math.pow(Math.min(2, s / 20), 1.3), 0.06);
      const gear = s / 7.5, frac = 0.42 + 0.34 * (gear - Math.floor(gear)); to(P.e.playbackRate, (P.big ? 0.30 : 0.62) * (0.7 + frac) * dop, 0.07); to(P.eg.gain, P.ev ? 0.0001 : (P.big ? 0.60 : 0.30), 0.08);
    }
  }
  function quiet() { for (const P of pass) if (C && C.state !== "closed") { P.car = null; P.k = 0; if (P.g.gain._lv !== 0.0001) { P.g.gain._lv = 0.0001; try { P.g.gain.setTargetAtTime(0.0001, C.currentTime, 0.05); } catch (e) {} } } }

  // made while the world is, not when somebody first drives past (audio.js initAudio)
  function ready() { const c = CBZ.getAudioCtx && CBZ.getAudioCtx(); if (!c || c.state === "closed") return; stuff(c); engBuf("i4"); }

  let coming = null;
  function soon(voice) {
    const F = V[voice]; if (!F || F.ev || !buf || coming && !coming.done || buf.eng.has(F.lay) || !CBZ.inPieces) return;
    coming = CBZ.inPieces((function* () { yield* loopSteps(F.lay); if (buf) engBuf(F.lay); })(), { name: "an engine's sound" });
  }
  CBZ.carAudio = { ready: ready, soon: soon, start: start, stop: stop, update: update, drive: drive, crash: crash, land: land, others: others, VOICES: V, GROUND: GROUND, loops: loops, state: function () { return rig ? rig.voice || "on" : null; } };
  // whoever drove stopped feeding it (out of the car, dead, another mode): it does not drone on
  if (CBZ.onAlways) CBZ.onAlways(86.1, function (dt) { const g = CBZ.game || {}; if (rig && (g.state !== "playing" || now() - fed > 0.4)) stop(); others(dt || 0.016); });
})();
