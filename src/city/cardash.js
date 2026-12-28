/* ============================================================
   city/cardash.js — THE INSTRUMENTS OF A CAR, AND NOTHING THAT IS PAINTED ON.

   What a dash shows is read off the car it is in:

     speed      CBZ.speedRead (the one conversion; car.v is metres a second)
     revs       car._rev between the idle and the red line of the engine one
                HEARS (carsound.js VOICES), so the needle and the note agree
     fuel       CBZ.vehicleFuel (what the pump filled and the road burnt)
     heat, oil  a motor warms up as it runs; crashphys.js's lost water and oil
     distance   metres this car has really gone (car._odo), and this trip
     gear       P R N D and which one, from the box in cardyn.js
     lamps      only what is so: door, brake, tyres, oil, heat, motor, belt of
                aids at work, headlights, tank
     time       CBZ.clock, the one clock
     map        CBZ.cityMapPaint (hud.js): the city itself, and the way to the
                marker you set
     radio      CBZ.nightRadio, on the air or off it
     calls      in a car that answers them: who is wanted and where he was last
                seen, the fire engines and ambulances that are really out

   A FACE is a cell (CELLS): a picture with its own units, and the places its
   needles turn. playercars.js says which cells a room has and where they stand
   (cabinInfo.dash.on: { cell, w, h, p, q, round }), and wears them all on one
   sheet as they look with the key out (off). This file lays live glass and real
   needles over every one of them, in the car the player is in, and small ones
   in up to GUESTS running cars close enough to read. A hero car that draws its
   own clocks (dash.own) gets the needles alone. A motorbike's are the same
   cells (userData.bikeDash).

   LOOKS. The costume of a face by body style (BY_STYLE): what it is made of,
   its ink, its needles.

   PUBLIC  CBZ.carDash = { lookOf, dialsOf(cell), off(ctx, cell, w, h),
                           fit(vis, ci), board(car, vis, ci), leave(),
                           read(car), seg, lamp, audit }
   vehicles.js calls board / leave as the player gets in and out. A cab somebody
   built without a dash (a lorry, a bus, a baggage tractor) gets a board and a
   wheel from fit(), set where its driver reads it through the rim.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI, TAU = PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const phone = () => !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
  const fin = (v, d) => (Number.isFinite(v) ? v : d);
  const safe = (f, d) => { try { return f(); } catch (e) { return d; } };
  const SANS = "'Helvetica Neue',Helvetica,Arial,sans-serif";

  /* ============================================================
     1. THE CELLS. Each in units of its own; a needle's angle is
     counter-clockwise from +x, y up. A round face hangs in a tube.
     ============================================================ */
  const A0 = PI * 1.25, A1 = -PI * 0.25, M0 = PI * 1.02, M1 = -PI * 0.02;
  const at4 = (kind, cx, cy, r) => ({ kind: kind, cx: cx, cy: cy, r: r, a0: r > 40 ? A0 : M0, a1: r > 40 ? A1 : M1 });
  const FACE = { W: 512, H: 163 };
  const CELLS = {
    quiet: { W: 512, H: 163, hands: [at4("speed", 128, 84, 70), at4("tach", 384, 84, 70), at4("fuel", 227, 104, 26), at4("temp", 285, 104, 26)] },
    sport: { W: 512, H: 163, hands: [at4("speed", 82, 92, 58), at4("tach", 256, 82, 76), at4("fuel", 402, 101, 23), at4("temp", 458, 101, 23)] },
    speedo: { W: 172, H: 172, hands: [at4("speed", 86, 86, 78), at4("fuel", 86, 62, 19)] },      // the small one over the hub: under it the spokes of the wheel hide it
    tach: { W: 172, H: 172, hands: [at4("tach", 86, 86, 78), at4("temp", 86, 62, 19)] },
    glass: { W: 512, H: 163, hands: [], run: [0.05, 0.3] },
    bike: { W: 340, H: 163, hands: [], run: [0.05, 0.3] },
    wide: { W: 640, H: 396, hands: [], run: [0.1, 0.7] },
    map: { W: 640, H: 384, hands: [], run: [0.1, 0.7] },
    radio: { W: 320, H: 98, hands: [] },
    box: { W: 512, H: 261, hands: [], run: [0.5, 2] },
  };
  // where the dials of a cell lie, as parts of its width and height (playercars.js puts a car's hoods and rims round them)
  const dialsOf = (cell) => CELLS[cell].hands.map((d) => ({ kind: d.kind, x: d.cx / CELLS[cell].W, y: d.cy / CELLS[cell].H, r: d.r / CELLS[cell].W }));

  /* ============================================================
     2. THE COSTUMES. face what the dials are made of, ring their rim, ink the
     figures, glow the light behind them, hand the needles, num the figures'
     weight; tach a rev counter of another colour.
     ============================================================ */
  const LOOKS = {
    std:     { face: "#0a0d10", ring: "#59636c", ink: "#eef3f6", soft: "#93a0aa", glow: "#10202c", hand: 0xff4a26, red: "#ff3d2c", lcd: "#d9e6ee", num: "600" },
    sport:   { face: "#070708", ring: "#3a3d42", ink: "#ffffff", soft: "#a9a9ad", glow: "#210c0a", hand: 0xffc21c, red: "#ff2a1c", lcd: "#ffffff", num: "italic 700" },
    race:    { face: "#0b0b0a", ring: "#4b4a45", ink: "#f4efe0", soft: "#a29d8f", glow: "#1c1a14", hand: 0xff3a1e, red: "#ff2a1c", lcd: "#f4efe0", num: "700",
      tach: { face: "#d9a713", ring: "#8b6a0c", ink: "#141210", soft: "#4a3808", glow: "#e3b426", hand: 0xc4200e, red: "#c01810", num: "700" } },
    lux:     { face: "#070a10", ring: "#a99a78", ink: "#f3e9d2", soft: "#a89c80", glow: "#141a28", hand: 0xf1eee6, red: "#e2543c", lcd: "#f3e9d2", num: "500" },
    classic: { face: "#0d0f0c", ring: "#8d8f8a", ink: "#ece4c6", soft: "#a39b7e", glow: "#16241a", hand: 0xff7420, red: "#e8482c", lcd: "#ece4c6", num: "600", drums: true },
    work:    { face: "#101112", ring: "#44494d", ink: "#f0f0ea", soft: "#8f948f", glow: "#141a14", hand: 0xffffff, red: "#ff4a30", lcd: "#ffb44a", num: "600", drums: true },
    ev:      { face: "#04070a", ring: "#1c262e", ink: "#f4f8fa", soft: "#7f8d98", glow: "#0a1822", hand: 0xffffff, red: "#ff4a3a", lcd: "#f4f8fa", num: "300" },
    bike:    { face: "#04070a", ring: "#1c262e", ink: "#f4f8fa", soft: "#7f8d98", glow: "#0a1822", hand: 0xffffff, red: "#ff3a28", lcd: "#f4f8fa", num: "600" },
  };
  const BY_STYLE = {
    bike: "bike",
    "tesla-s": "ev", "tesla-3": "ev", "tesla-y": "ev", "tesla-x": "ev", cybertruck: "ev",
    ferrari: "race", enzo: "race", maratona: "race", artiglio: "sport", aventador: "sport", veyron: "sport", porsche: "sport", vortice: "sport", aurore: "sport", pursuit: "sport",
    kanzler: "lux", obelisk: "lux", massiv: "lux", kestrel: "lux", couronne: "lux", menhir: "lux", meridian: "lux", spinnaker: "lux",
    muscle: "classic", lowrider: "classic", saetta: "classic", lido: "classic", halcyon: "classic", schwinge: "classic",
    vista: "work", van: "work", semi: "work", ambulance: "work", towtruck: "work", firetruck: "work", bearcat: "work", armored: "work", tanker: "work", farmtruck: "work",
  };
  const lookOf = (style) => BY_STYLE[style] || "std";

  /* ============================================================
     3. READING THE CAR
     ============================================================ */
  function engineOf(car) {
    const V = CBZ.carAudio && CBZ.carAudio.VOICES, k = safe(() => CBZ.carVoice(car), "sedan"), f = (V && V[k]) || { rpm: [820, 6200] };
    const B = safe(() => CBZ.engineBay.kindOf(car), null), ev = !!f.ev || B === "ev";
    return { ev: ev, idle: ev ? 0 : f.rpm[0], red: ev ? 16000 : f.rpm[1] };
  }
  const h01 = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5);
  // the distance a car had behind it before you met it: a street car has a life, a new one the ferry's
  function odoOf(car) {
    if (car._odo != null) return car._odo;
    const p = car.pos || { x: 0, z: 0 }, u = h01(Math.round(p.x), Math.round(p.z), 0x0d0), mile = 1609.344;
    const feel = car._playerCarFeel, dear = feel && /super|sports/.test(feel.class || "");
    return (car._odo = (car._ownedByPlayer || car.owned || car._bought ? 4 + u * 30 : (dear ? 900 : 6000) + u * u * (dear ? 21000 : 128000)) * mile);
  }
  const AMB = 18, WORK = 90;                              // C: a cold motor, a warm one
  const now = () => fin(CBZ.now, performance.now() / 1000);
  function blank() {
    return { on: false, run: false, boot: 9, v: 0, n: 0, unit: "MPH", mph: 0, rpm: 0, idle: 800, red: 6200, ev: false, sel: "P", num: 0, fuel: 0, low: false, empty: false,
      range: 0, cap: 0, warm: 0, temp: AMB, oil: 1, thr: 0, power: 0, odo: 0, trip: 0, hdg: 0, clock: "", minute: 0, radio: "off", lamps: [], moved: false };
  }
  const _lamps = [];
  /* s is filled in place. rec carries what a car does not: its engine's numbers,
     whether it has been driven since somebody sat down. */
  function read(rec, dt) {
    const c = rec.car, s = rec.s, P = CBZ.player, mine = !!(P && P.driving && P._vehicle === c);
    const v = fin(c.v, Math.hypot(c.vx || 0, c.vz || 0)), av = Math.abs(v), hp = c.engineHp == null ? 100 : c.engineHp;
    const E = rec.eng || (rec.eng = engineOf(c)), D = c._dyn, F = CBZ.vehicleFuel ? CBZ.vehicleFuel(c) : null, Q = c._fluid;
    const was = s.on;
    s.ev = E.ev; s.idle = E.idle; s.red = E.red; s.v = v;
    s.on = !(c.dead || c._husk || c._exploded || c._flooded) && (mine || !!c.ai || !!c.npcDriver || av > 0.5);
    s.empty = !!(F && F.empty); s.run = s.on && hp > 0 && !s.empty;
    s.boot = s.on ? (was ? Math.min(9, s.boot + dt) : 0) : 9;
    const r = CBZ.speedRead ? CBZ.speedRead(v) : { n: Math.round(av * 2.237), unit: "MPH", mph: av * 2.237 };
    s.n = r.n; s.unit = r.unit; s.mph = r.mph;
    // the revs: the drive loop's own while somebody drives it there, else the same box read off its speed
    let rev = mine && Number.isFinite(c._rev) ? c._rev : null;
    if (rev == null) {
      if (rec.top == null) rec.top = safe(() => CBZ.cityCarDynamics(c).top, 50) || 50;
      const G = CBZ.carDyn && CBZ.carDyn.GEAR_TOP || [0.14, 0.3, 0.5, 0.74, 1.01], q = av / rec.top; let g = 0; while (g < G.length - 1 && q >= G[g]) g++;
      rev = Math.max(0.12, q / G[g]); s.num = g + 1;
    } else s.num = (c._gear | 0) + 1;
    s.rpm = !s.run ? 0 : E.ev ? av / 50 * E.red : E.idle + (E.red - E.idle) * clamp((rev - 0.12) / 0.88, 0, 1.06);
    s.thr = s.run && D && mine ? clamp(D.throttleOut || 0, 0, 1) : 0;
    s.power = !s.run || !D || !mine ? 0 : D.braking && v > 0.6 ? -clamp(-(D.ax || 0) / 9, 0.05, 1) : s.thr;
    if (!s.on) rec.moved = false; else if (!rec.moved && (av > 0.4 || s.thr > 0.02)) rec.moved = true;
    s.sel = !s.on || !rec.moved ? "P" : (D && mine ? D.reversing : v < -0.4) && v < 0.4 ? "R" : "D";
    s.fuel = F ? F.frac : 0; s.low = !!(F && F.low); s.range = F ? F.range : 0; s.cap = F ? F.capacity : 0;
    // the heat of the motor: a minute and a half of work from cold, a good while to lose it again
    const t = now();
    if (c._warm == null) { c._warm = c.ai || c.npcDriver || av > 1 ? 1 : 0; c._warmAt = t; }
    const gone = clamp(t - (c._warmAt || t), 0, 3600); c._warmAt = t;
    c._warm = s.run ? Math.min(1, c._warm + gone * (0.4 + rev) / 90) : c._warm * Math.exp(-gone / 260);
    s.temp = AMB + (WORK - AMB) * c._warm + (Q ? 46 * clamp(Q.hot || 0, 0, 1) : 0);
    s.oil = Q && Number.isFinite(Q.oil) ? clamp(Q.oil / 5, 0, 1) : 1;
    // the road behind it
    odoOf(c); if (dt > 0 && dt < 1 && s.on) { c._odo += av * dt; rec.trip += av * dt; }
    s.odo = c._odo; s.trip = rec.trip;
    const h = c.heading || 0; s.hdg = (Math.atan2(Math.sin(h), -Math.cos(h)) * 180 / PI + 360) % 360;
    s.clock = CBZ.clock ? CBZ.clock.text() : ""; s.minute = CBZ.clock ? CBZ.clock.minute() : 0;
    s.radio = radioOf(mine);
    // ---- the lamps: each of them is so, or it is dark
    const L = s.lamps; L.length = 0; if (!s.on) return s;
    const all = s.boot < 1.3, parts = c._parts, put = (k, on) => { if (on || all) L.push(k); };
    put("motor", !E.ev && (hp < 45 || !s.run) || (E.ev && hp < 45)); put("heat", s.temp > 114); if (!E.ev) put("oil", s.oil < 0.22 || !s.run);
    put("volt", !s.run); put("brake", !!c._handbrake); put("tyre", !!(c._flats | 0)); put("door", ajar(rec, t));
    put("aid", !!(D && mine && ((D.esc || 0) > 0.05 || (D.tcs || 0) > 0.05)) && (t * 6 | 0) % 2 === 0); put("fuel", s.low);
    if (c._lampsOn) L.push("beam");
    return s;
  }
  function ajar(rec, t) {
    if (t - (rec.doorAt || -9) < 0.3) return rec.door; rec.doorAt = t;
    const v = rec.vis; let open = false;
    if (rec.leaves == null) { rec.leaves = []; if (v) v.traverse((o) => { if (o.userData && o.userData.carDoor) rec.leaves.push(o); }); }
    for (const g of rec.leaves) if ((g._cbzOpenT || 0) > 0.04 || !g.visible && !g.parent) open = true;
    const d = rec.car._parts && rec.car._parts.doors; if (d) for (const k in d) if (d[k] > 0) open = true;
    return (rec.door = open);
  }
  function radioOf(mine) {
    const R = CBZ.nightRadio; if (!R || !R._page) return "off";
    const p = safe(() => R._page(), null); if (p && p.off && p.off.car && mine) return "off";
    const h = CBZ.clock ? CBZ.clock.hour() : 12; return h >= 20 || h < 6 ? "on" : "air";     // (Ghost City Radio is on the air from eight to six)
  }

  /* ============================================================
     4. DRAWING. Lamps, seven-segment figures, dials, the electric glass, the
     map, the radio. Everything is given a context already scaled to its units.
     ============================================================ */
  const LAMP = { motor: "#ffb020", heat: "#ff3b2a", oil: "#ff3b2a", volt: "#ff3b2a", brake: "#ff3b2a", tyre: "#ffb020", door: "#ff3b2a", aid: "#ffb020", fuel: "#ffb020", beam: "#36d873" };
  function lamp(x, k, cx, cy, z, col) {
    x.save(); x.translate(cx, cy); x.scale(z / 16, z / 16); x.strokeStyle = x.fillStyle = col || LAMP[k]; x.lineWidth = 1.5; x.lineJoin = x.lineCap = "round"; x.textAlign = "center"; x.textBaseline = "middle";
    const P = (...a) => { x.beginPath(); x.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) x.lineTo(a[i], a[i + 1]); };
    if (k === "motor") { P(-5, -3, -2, -3, -2, -5, 3, -5, 3, -3, 5, -1, 7, -1, 7, 4, 5, 4, 3, 5, -3, 5, -5, 3); x.closePath(); x.stroke(); P(-7, -1, -7, 3); x.stroke(); }
    else if (k === "heat") { P(0, -7, 0, 1); x.stroke(); x.beginPath(); x.arc(0, 3, 2.4, 0, TAU); x.fill(); P(0, -6, 3, -6); x.stroke(); P(0, -3, 3, -3); x.stroke(); P(-7, 6, -4, 5, -3, 6); x.stroke(); P(7, 6, 4, 5, 3, 6); x.stroke(); }
    else if (k === "oil") { P(-6, -1, 2, -1, 7, -4, 4, 4, -5, 4); x.closePath(); x.stroke(); P(-6, 1, -8, -2); x.stroke(); P(-3, -1, -3, -3, 0, -3); x.stroke(); }
    else if (k === "volt") { x.strokeRect(-7, -3, 14, 8); P(-5, -5, -3, -5); x.stroke(); P(3, -5, 5, -5); x.stroke(); P(-5, 1, -2, 1); x.stroke(); P(2, 1, 5, 1); x.stroke(); P(3.5, -0.5, 3.5, 2.5); x.stroke(); }
    else if (k === "brake") { x.beginPath(); x.arc(0, 0, 5, 0, TAU); x.stroke(); x.font = "700 8px " + SANS; x.fillText("P", 0, 0.5); x.beginPath(); x.arc(0, 0, 7.6, -0.7, 0.7); x.stroke(); x.beginPath(); x.arc(0, 0, 7.6, PI - 0.7, PI + 0.7); x.stroke(); }
    else if (k === "tyre") { x.beginPath(); x.arc(0, 0, 6, -PI * 0.3, PI * 1.3); x.stroke(); P(-4, 6, 4, 6); x.stroke(); x.font = "700 9px " + SANS; x.fillText("!", 0, 0); }
    else if (k === "door") { P(-3, -6, 3, -6, 4, 6, -4, 6); x.closePath(); x.stroke(); P(-4, 0, -8, 3); x.stroke(); P(4, 0, 8, 3); x.stroke(); }
    else if (k === "aid") { P(-4, -6, 4, -6, 5, -1, -5, -1); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(-4, 1); x.bezierCurveTo(-1, 3, -7, 4, -4, 7); x.moveTo(4, 1); x.bezierCurveTo(7, 3, 1, 4, 4, 7); x.stroke(); }
    else if (k === "fuel") { x.strokeRect(-5, -6, 7, 12); P(-3, -4, 0, -4); x.stroke(); P(2, 0, 5, 0, 5, 4, 7, 4, 7, -3, 4, -6); x.stroke(); }
    else if (k === "beam") { x.beginPath(); x.moveTo(0, -5); x.bezierCurveTo(8, -5, 8, 5, 0, 5); x.closePath(); x.stroke(); for (let i = -1; i <= 1; i++) { P(-2, i * 3.6, -7, i * 3.6 + 1.5); x.stroke(); } }
    x.restore();
  }
  // seven segments, as the figures of a cheap clock and a taximeter are made. right-aligned at x; returns its width
  const SEG = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, "-": 64, " ": 0, F: 113, U: 62, L: 56 };
  function seg(x, str, xr, y, h, on, off) {
    const w = h * 0.54, t = h * 0.13, adv = w + t * 1.7; let X = xr; str = String(str);
    for (let i = str.length - 1; i >= 0; i--) {
      const ch = str[i];
      if (ch === ":" || ch === ".") { X -= t * 1.9; x.fillStyle = on; if (ch === ":") { x.fillRect(X, y + h * 0.27, t, t); x.fillRect(X, y + h * 0.64, t, t); } else x.fillRect(X, y + h - t, t, t); X -= t * 0.4; continue; }
      const m = SEG[ch] || 0, L = X - w;
      const bar = (bit, ax, ay, bw, bh) => { const lit = m & bit; if (!lit && !off) return; x.fillStyle = lit ? on : off; x.fillRect(L + ax, y + ay, bw, bh); };
      bar(1, t * 0.6, 0, w - t * 1.2, t); bar(64, t * 0.6, h / 2 - t / 2, w - t * 1.2, t); bar(8, t * 0.6, h - t, w - t * 1.2, t);
      bar(2, w - t, t * 0.6, t, h / 2 - t * 0.9); bar(4, w - t, h / 2 + t * 0.3, t, h / 2 - t * 0.9); bar(32, 0, t * 0.6, t, h / 2 - t * 0.9); bar(16, 0, h / 2 + t * 0.3, t, h / 2 - t * 0.9);
      X -= adv;
    }
    return xr - X;
  }
  function word(x, t, px, py, size, col, align, weight) { x.fillStyle = col; x.font = (weight || "600") + " " + size + "px " + SANS; x.textAlign = align || "center"; x.textBaseline = "middle"; x.fillText(t, px, py); }

  // what a speedometer reads to, and in what steps
  function speedScale(rec) {
    const kmh = CBZ.CONFIG && CBZ.CONFIG.CAR_SPEED_UNIT === "kmh", k = kmh ? 3.6 : 2.23694;
    if (rec.top == null) rec.top = safe(() => CBZ.cityCarDynamics(rec.car).top, 50) || 50;
    const want = clamp(rec.top * k * 1.1, kmh ? 160 : 100, kmh ? 420 : 260), step = want > (kmh ? 260 : 190) ? 40 : 20, max = Math.ceil(want / step) * step;
    return { max: max, step: step, sub: 4, unit: kmh ? "km/h" : "mph" };
  }
  function tachScale(E) {
    if (E.red < 3500) { const max = Math.ceil(E.red / 500 + 0.8) * 0.5; return { max: max, step: 0.5, sub: 5, red: E.red / 1000 }; }
    const max = Math.ceil(E.red / 1000 + 0.55); return { max: max, step: max > 10 ? 2 : 1, sub: max > 10 ? 4 : 4, red: E.red / 1000 };
  }
  /* one round dial: rim, figures, marks, a red end. o { max step sub red label fmt } */
  function dial(x, d, K, o) {
    const a0 = d.a0, a1 = d.a1, cx = d.cx, cy = d.cy, r = d.r, g = x.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, K.glow); g.addColorStop(0.75, K.face); g.addColorStop(1, "#000");
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
    x.strokeStyle = K.ring; x.lineWidth = 2.2; x.beginPath(); x.arc(cx, cy, r - 1, 0, TAU); x.stroke();
    x.strokeStyle = "rgba(255,255,255,.10)"; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, r - 3.4, PI * 1.1, PI * 1.9); x.stroke();
    const at = (v) => a0 + (a1 - a0) * (v / o.max), n = Math.round(o.max / o.step);
    const mark = (a, r0, r1, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy - Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1); x.stroke(); };
    if (o.red != null && o.red < o.max) { x.strokeStyle = K.red; x.lineWidth = 4.5; x.beginPath(); x.arc(cx, cy, r - 8, -at(o.red), -at(o.max)); x.stroke(); }
    const size = (o.size || (n > 9 ? 11.5 : 13)) * (r > 64 ? 1 : r / 64), far0 = r > 64 ? 25 : 23;
    for (let i = 0; i <= n; i++) {
      const v = i * o.step, hot = o.red != null && v >= o.red - 1e-6, a = at(v);
      mark(a, r - 15, r - 5, 2.6, hot ? K.red : K.ink);
      word(x, o.fmt ? o.fmt(v) : String(Math.round(v)), cx + Math.cos(a) * (r - far0), cy - Math.sin(a) * (r - far0) + 0.5, size, hot ? K.red : K.ink, "center", K.num);
      if (i < n) for (let k = 1; k < o.sub; k++) { const q = at(v + o.step * k / o.sub); mark(q, r - (k * 2 === o.sub ? 12 : 9.5), r - 5, 1.2, K.soft); }
    }
    if (o.label) word(x, o.label, cx, cy + r * (o.low || 0.50), Math.min(9.5, r * 0.14), K.soft, "center", "600");
    x.fillStyle = "#15191c"; x.beginPath(); x.arc(cx, cy, Math.min(9, r * 0.13), 0, TAU); x.fill();
  }
  function mini(x, d, K, o) {
    const cx = d.cx, cy = d.cy, r = d.r, at = (t) => M0 + (M1 - M0) * t;
    x.strokeStyle = K.soft; x.lineWidth = 1.6; x.beginPath(); x.arc(cx, cy, r, -at(0), -at(1)); x.stroke();
    x.strokeStyle = K.red; x.lineWidth = 3.4; x.beginPath(); x.arc(cx, cy, r - 1.4, -at(o.bad[0]), -at(o.bad[1])); x.stroke();
    for (let i = 0; i <= 4; i++) { const a = at(i / 4), big = i % 2 === 0; x.strokeStyle = K.ink; x.lineWidth = big ? 2 : 1.2; x.beginPath(); x.moveTo(cx + Math.cos(a) * (r - (big ? 7 : 5)), cy - Math.sin(a) * (r - (big ? 7 : 5))); x.lineTo(cx + Math.cos(a) * r, cy - Math.sin(a) * r); x.stroke(); }
    word(x, o.a, cx - r + 5, cy + 8, 8.5, K.ink); word(x, o.b, cx + r - 5, cy + 8, 8.5, K.ink); lamp(x, o.icon, cx, cy + 9, 9, o.warn ? LAMP[o.icon] : K.soft);
    x.fillStyle = "#15191c"; x.beginPath(); x.arc(cx, cy, 3.6, 0, TAU); x.fill();
  }
  const MILE = 1609.344, dist = (m, kmh) => (kmh ? m / 1000 : m / MILE);
  const commas = (n) => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  /* THE DIALS: everything but the needles. x is scaled to the cell's units; dark: the key is out */
  const speedOf = (rec, more) => Object.assign({ label: rec.sp.unit }, rec.sp, more);
  const revsOf = (rec, more) => Object.assign({ label: "x1000 rpm", fmt: rec.tc.step < 1 ? (v) => (v % 1 ? v.toFixed(1) : String(v)) : null, size: rec.tc.step < 1 ? 11 : 0 }, rec.tc, more);
  const tank = (x, d, K, s) => mini(x, d, K, { a: "E", b: "F", icon: "fuel", bad: [0, 0.12], warn: s.on && s.low }), heat = (x, d, K, s) => mini(x, d, K, { a: "C", b: "H", icon: "heat", bad: [0.84, 1], warn: s.on && s.temp > 114 });
  const gearOf = (s) => (s.sel === "D" && !s.ev ? "D" + s.num : s.sel), isKmh = (s) => s.unit !== "MPH";
  function ground(x, C) { x.fillStyle = "#030405"; x.fillRect(0, 0, C.W, C.H); const g = x.createLinearGradient(0, 0, 0, C.H); g.addColorStop(0, "rgba(255,255,255,.05)"); g.addColorStop(0.35, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, C.W, C.H); }
  function odo(x, K, s, cx, y) { const O = dist(s.odo, isKmh(s)); if (K.drums) drums(x, O, cx, y - 7); else word(x, commas(O) + (isKmh(s) ? " km" : " mi"), cx, y, 12, K.lcd, "center", "600"); }
  // two alike under one hood, the tank and the heat between them
  function paintFace(x, K, s, rec, dark) {
    const H = CELLS.quiet.hands; ground(x, CELLS.quiet); dial(x, H[0], K, speedOf(rec)); dial(x, H[1], K, revsOf(rec)); tank(x, H[2], K, s); heat(x, H[3], K, s); if (dark || !s.on) return;
    // which gear, and beside it what is said
    word(x, gearOf(s), 256, 22, 25, K.lcd, "center", "700"); lampsRow(x, s.lamps, 256, 55, 17, 6); odo(x, K, s, 256, 131); word(x, s.clock, 256, 150, 12, K.lcd, "center", "600");
    word(x, dist(s.trip, isKmh(s)).toFixed(1), 128, 142, 10, K.lcd, "center", "600"); word(x, "trip", 128, 152, 7.5, K.soft);
  }
  // the revs in the middle, as large as they go; the speed on their left, everything else on their right
  function paintSport(x, K, s, rec, dark) {
    const H = CELLS.sport.hands, T = K.tach || K; ground(x, CELLS.sport); dial(x, H[0], K, speedOf(rec)); dial(x, H[1], T, revsOf(rec, { low: 0.38 }));
    x.strokeStyle = K.ring; x.lineWidth = 2.2; x.beginPath(); x.arc(430, 92, 57, 0, TAU); x.stroke(); tank(x, H[2], K, s); heat(x, H[3], K, s); if (dark || !s.on) return;
    word(x, gearOf(s), 430, 59, 24, K.lcd, "center", "700"); word(x, s.clock, 430, 131, 11.5, K.lcd, "center", "600"); odo(x, T.face !== K.face ? Object.assign({}, K, { lcd: T.ink }) : K, s, 256, 132);
    lampsRow(x, s.lamps.slice(0, 3), 150, 149, 15, 3); lampsRow(x, s.lamps.slice(3), 356, 149, 15, 3);
  }
  // two tubes: how fast and what is in the tank; the revs, the heat, the hour
  function paintSpeedo(x, K, s, rec, dark) {
    const H = CELLS.speedo.hands; ground(x, CELLS.speedo); dial(x, H[0], K, speedOf(rec, { low: 0.29 })); tank(x, H[1], K, s); if (dark || !s.on) return; odo(x, K, s, 86, 126);
  }
  function paintTach(x, K, s, rec, dark) {
    const H = CELLS.tach.hands; ground(x, CELLS.tach); dial(x, H[0], K, revsOf(rec, { low: 0.27 })); heat(x, H[1], K, s); if (dark || !s.on) return;
    word(x, gearOf(s), 86, 121, 15, K.lcd, "center", "700"); word(x, s.clock, 86, 137, 13, K.lcd, "center", "600"); lampsRow(x, s.lamps, 86, 152, 10, 5);
  }
  // the turning figures of an old one: six white on black, and a red tenth
  function drums(x, O, cx, y) {
    const t = Math.floor(O * 10), str = ("0000000" + t).slice(-7), w = 9.6, X = cx - w * 3.5;
    for (let i = 0; i < 7; i++) { const last = i === 6; x.fillStyle = last ? "#d9d3c4" : "#0b0b0b"; x.fillRect(X + i * w, y, w - 1, 14); x.strokeStyle = "#3a3b3a"; x.lineWidth = 0.8; x.strokeRect(X + i * w, y, w - 1, 14); word(x, str[i], X + i * w + (w - 1) / 2, y + 7.6, 11, last ? "#c5321e" : "#eceae0", "center", "700"); }
  }
  function lampsRow(x, L, cx, y, z, most) { const n = Math.min(most || 6, L.length), w = z + 2.5; for (let i = 0; i < n; i++) lamp(x, L[i], cx + (i - (n - 1) / 2) * w, y, z); }

  /* A MOTORCYCLE'S: the revs along the top, how fast under them, the lot at a glance. H is 163; it is as wide as the bike's is */
  function paintBike(x, K, s, rec, dark, W) {
    x.fillStyle = "#010203"; x.fillRect(0, 0, W, 163); if (dark || !s.on) return; x.fillStyle = "#070c10"; x.fillRect(0, 0, W, 163);
    const max = rec.tc.max, red = rec.tc.red, X = 12, L = W - 24, kmh = isKmh(s), f = clamp(s.rpm / 1000 / max, 0, 1), big = W > 300;
    x.fillStyle = "#18222a"; x.fillRect(X, 8, L, 20); x.fillStyle = "#4a1410"; x.fillRect(X + L * red / max, 8, L * (1 - red / max), 20);
    x.fillStyle = s.rpm / 1000 > red * 0.94 ? K.red : "#f4f8fa"; x.fillRect(X, 8, L * f, 20);
    for (let i = 1; i <= max; i++) { x.fillStyle = "#010203"; x.fillRect(X + L * i / max - 1.5, 8, 3, 20); if (i % 2 === 0 || max < 9) word(x, String(i), X + L * i / max - (i === max ? 8 : 0), 38, 13, i >= red ? K.red : K.soft); }
    word(x, s.sel === "D" ? String(s.num) : "N", big ? 36 : 28, 84, big ? 60 : 44, s.sel === "D" ? "#f4f8fa" : "#3fd77e", "center", "700");
    const u = big ? W * 0.60 : W - 12; word(x, String(s.n), u, 82, big ? 78 : 62, "#ffffff", "right", "700"); if (big) word(x, kmh ? "km/h" : "mph", u + 6, 106, 15, "#a7b4bd", "left", "600");
    if (big) { word(x, s.clock, W - 12, 60, 18, "#f4f8fa", "right", "600"); word(x, Math.round(kmh ? s.temp : s.temp * 1.8 + 32) + "\u00b0", W - 12, 84, 18, s.temp > 114 ? K.red : "#a7b4bd", "right", "600"); word(x, commas(dist(s.odo, kmh)) + (kmh ? " km" : " mi"), 12, 128, 14, "#a7b4bd", "left", "500"); lampsRow(x, s.lamps, W * 0.62, 128, 15, 5); }
    else word(x, s.clock, 12, 122, 17, "#f4f8fa", "left", "600");
    lamp(x, "fuel", 22, 149, 16, s.low ? LAMP.fuel : K.soft); const n = 10, w = (W - 50) / n; for (let i = 0; i < n; i++) { x.fillStyle = s.fuel * n > i + 0.05 ? (s.low ? "#ffb020" : "#f4f8fa") : "#18222a"; x.fillRect(38 + i * w, 142, w - 3, 14); }
  }
  /* THE ELECTRIC ONE: all glass */
  function paintGlass(x, K, s, rec, dark) {
    x.fillStyle = "#010203"; x.fillRect(0, 0, FACE.W, FACE.H); if (dark || !s.on) return;
    const g = x.createLinearGradient(0, 0, 0, FACE.H); g.addColorStop(0, "#0d1318"); g.addColorStop(1, "#04070a"); x.fillStyle = g; x.fillRect(0, 0, FACE.W, FACE.H);
    const kmh = s.unit !== "MPH";
    // (all of it stands where the rim leaves a hole: the corners of the glass, and the top of its sides, are behind the wheel)
    ["P", "R", "N", "D"].forEach((q, i) => word(x, q, 226 + i * 20, 15, 15, s.sel === q ? "#ffffff" : "#46535d", "center", s.sel === q ? "700" : "500"));
    lampsRow(x, s.lamps, 256, 34, 14, 6);
    // how fast
    word(x, String(s.n), 256, 83, 68, "#ffffff", "center", "400"); word(x, kmh ? "km/h" : "mph", 256, 123, 13, "#8e9ca6", "center", "500");
    // what is in it, and how far that goes
    const q = clamp(s.fuel, 0, 1), col = s.empty || q < 0.06 ? "#ff4a3a" : s.low ? "#ffb020" : "#3fd77e";
    x.strokeStyle = "#7f8d98"; x.lineWidth = 1.6; x.strokeRect(100, 52, 64, 22); x.fillStyle = "#7f8d98"; x.fillRect(165, 58, 4, 10); x.fillStyle = col; x.fillRect(103, 55, 58 * q, 16);
    word(x, Math.round(q * 100) + "%", 68, 92, 18, "#f4f8fa", "left", "600"); word(x, Math.round(dist(s.range, kmh)) + (kmh ? " km" : " mi"), 68, 113, 14, "#a7b4bd", "left", "500");
    // the time, the way it is going, the road behind it
    const deg = Math.round(s.hdg) % 360, car = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
    word(x, car + " " + deg + "\u00b0", 412, 64, 14, "#a7b4bd", "right", "500"); word(x, s.clock, 444, 92, 18, "#f4f8fa", "right", "600");
    word(x, commas(dist(s.odo, kmh)) + (kmh ? " km" : " mi"), 444, 113, 14, "#a7b4bd", "right", "500");
    // what the pedal asks of it: to the right it drives, to the left it takes some back
    const X = 256, W = 150, y = 143; x.fillStyle = "#18222a"; x.fillRect(X - W, y - 3, W * 2, 7);
    if (s.power > 0) { x.fillStyle = "#f4f8fa"; x.fillRect(X, y - 3, W * s.power, 7); } else if (s.power < 0) { x.fillStyle = "#3fd77e"; x.fillRect(X + W * s.power, y - 3, -W * s.power, 7); }
    x.fillStyle = "#7f8d98"; x.fillRect(X - 0.8, y - 7, 1.6, 15);
  }

  /* THE MAP in the middle of the dash: the way one is going is up. bar: what stands under it on the left */
  function turnOf(route, c) {
    const N = CBZ.navigation, pr = N && N.next ? safe(() => N.next(route, c.pos), null) : null; if (!pr) return null;
    const p = route.points; let d = Math.hypot(p[pr.index].x - c.pos.x, p[pr.index].z - c.pos.z), i = pr.index, ax = p[i].x - c.pos.x, az = p[i].z - c.pos.z;
    if (Math.hypot(ax, az) < 6 && i > 0) { ax = p[i].x - p[i - 1].x; az = p[i].z - p[i - 1].z; }
    for (; i < p.length - 1; i++) {
      const bx = p[i + 1].x - p[i].x, bz = p[i + 1].z - p[i].z, lb = Math.hypot(bx, bz), la = Math.hypot(ax, az); if (lb < 0.5) continue;
      if (la > 0.5) { const cos = (ax * bx + az * bz) / (la * lb), side = (-az * bx + ax * bz) / (la * lb); if (cos < 0.88) return { way: cos < -0.75 ? 2 : side > 0 ? 1 : -1, d: d, left: pr.remaining, onto: streetAt(p[i].x + bx / lb * Math.min(lb, 16), p[i].z + bz / lb * Math.min(lb, 16)) }; }
      d += lb; ax = bx; az = bz;
    }
    return { way: 0, d: d, left: pr.remaining };
  }
  // the name of the street at a place, as its sign has it
  function streetAt(x, z) {
    const A = CBZ.city && CBZ.city.arena, L = A && A.roads; let best = null, bd = 1e9; if (!L) return "";
    for (const r of L) { if (!r || !r.name || !(r.len > 0)) continue; const a = Math.abs(r.vertical ? x - r.x : z - r.z), b = Math.abs(r.vertical ? z - r.z : x - r.x); if (a < (r.w || 12) / 2 + 3 && b < r.len / 2 + 2 && a < bd) { bd = a; best = r; } }
    return best ? best.name : "";
  }
  const far = (m, kmh) => (kmh ? (m < 950 ? Math.max(10, Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1) + " km") : m * 3.28084 < 950 ? Math.max(20, Math.round(m * 3.28084 / 20) * 20) + " ft" : (m / MILE).toFixed(1) + " mi");
  function paintNav(x, K, s, rec, dark, W, H, left) {
    const c = rec.car; x.fillStyle = "#010203"; x.fillRect(0, 0, W, H); if (dark || !s.on) return;
    const kmh = isKmh(s), h = c.heading || 0, cx = W / 2, cy = H * 0.60, want = 95 + Math.abs(s.v) * 4.2; rec.zoom = rec.zoom ? rec.zoom + (want - rec.zoom) * 0.12 : want;
    const sc = cy / rec.zoom, P = CBZ.cityMapPaint;
    x.save(); x.beginPath(); x.rect(0, 0, W, H - 54); x.clip(); x.fillStyle = (P && P.SEA) || "#142b38"; x.fillRect(0, 0, W, H);
    if (P) safe(() => P(x, { x: c.pos.x, z: c.pos.z, yaw: h + PI, R: Math.hypot(W / 2, cy) / sc, sc: sc, cx: cx, cy: cy, route: rec.mine }), 0);
    // the next pump, where it really stands
    const G = CBZ.nearestFuelStation ? safe(() => CBZ.nearestFuelStation(c.pos.x, c.pos.z), null) : null;
    if (G) { const dx = (G.x - c.pos.x) * sc, dz = (G.z - c.pos.z) * sc, a = h + PI, px = cx + dx * Math.cos(a) - dz * Math.sin(a), py = cy + dx * Math.sin(a) + dz * Math.cos(a); if (px > 12 && px < W - 12 && py > 12 && py < H - 70) { x.fillStyle = s.low ? "#ffb020" : "#2c6cd2"; x.beginPath(); x.arc(px, py, 13, 0, TAU); x.fill(); lamp(x, "fuel", px, py, 16, "#ffffff"); } }
    x.fillStyle = "#4ce8ff"; x.strokeStyle = "#04121c"; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy - 19); x.lineTo(cx + 14, cy + 15); x.lineTo(cx, cy + 7); x.lineTo(cx - 14, cy + 15); x.closePath(); x.fill(); x.stroke();
    // north, as the card in a compass has it
    { const a = h + PI, nx = W - 34 + Math.sin(a) * 15, ny = 34 - Math.cos(a) * 15; x.fillStyle = "rgba(4,9,13,.78)"; x.beginPath(); x.arc(W - 34, 34, 24, 0, TAU); x.fill(); word(x, "N", nx, ny, 15, "#ff6a55", "center", "700"); x.fillStyle = "#dfe7ec"; x.beginPath(); x.arc(W - 34, 34, 3, 0, TAU); x.fill(); }
    // the next turn of the way he set
    const R = rec.mine && CBZ.fullMap && CBZ.fullMap.route ? safe(() => CBZ.fullMap.route(), null) : null, T = R && R.points && R.points.length > 1 ? turnOf(R, c) : null;
    if (T) {
      x.fillStyle = "rgba(8,64,44,.94)"; x.fillRect(12, 12, 250, 74); x.save(); x.translate(50, 50); x.strokeStyle = "#fff"; x.fillStyle = "#fff"; x.lineWidth = 7; x.lineCap = "butt"; x.lineJoin = "round"; x.beginPath();
      if (T.way === 0) { x.moveTo(0, 24); x.lineTo(0, -8); x.stroke(); x.beginPath(); x.moveTo(0, -26); x.lineTo(13, -6); x.lineTo(-13, -6); } else if (T.way === 2) { x.moveTo(-10, 24); x.lineTo(-10, -8); x.arc(0, -8, 10, PI, 0); x.lineTo(10, 6); x.stroke(); x.beginPath(); x.moveTo(10, 22); x.lineTo(23, 4); x.lineTo(-3, 4); } else { const q = T.way; x.moveTo(-q * 10, 24); x.lineTo(-q * 10, -10); x.lineTo(q * 8, -10); x.stroke(); x.beginPath(); x.moveTo(q * 26, -10); x.lineTo(q * 6, -23); x.lineTo(q * 6, 3); } x.closePath(); x.fill(); x.restore();
      word(x, far(T.d, kmh), 88, 40, 29, "#fff", "left", "700"); word(x, T.way === 0 ? "to the marker" : T.onto || far(T.left, kmh) + " to go", 88, 68, 16, "#b9e3cf", "left", "500");
    }
    if (rec.nt2 !== s.minute || !rec.str || (rec.nk = (rec.nk | 0) + 1) % 5 === 0) { rec.nt2 = s.minute; rec.str = streetAt(c.pos.x, c.pos.z) || " "; }
    if (rec.str !== " ") { x.font = "600 19px " + SANS; const w = x.measureText(rec.str).width + 28; x.fillStyle = "rgba(4,9,13,.82)"; x.fillRect(cx - w / 2, H - 92, w, 30); word(x, rec.str, cx, H - 76, 19, "#f4f8fa"); }
    x.restore();
    // the bar under it: the tank, the radio, the time (in the corner his arm is not before)
    x.fillStyle = "#070b0e"; x.fillRect(0, H - 54, W, 54); x.fillStyle = "#1c2830"; x.fillRect(0, H - 54, W, 2);
    word(x, s.clock, W - 16, H - 26, 28, "#f4f8fa", "right", "600");
    word(x, s.radio === "on" ? "Ghost City Radio" : s.radio === "air" ? "No signal" : "Radio off", W / 2, H - 26, 20, s.radio === "on" ? "#4ce8ff" : "#6c7a84", "center", "500");
    if (left) { word(x, left, 16, H - 26, 20, "#a7b4bd", "left", "500"); return; }
    lamp(x, s.ev ? "volt" : "fuel", 28, H - 27, 24, s.low ? "#ffb020" : "#8e9ca6"); word(x, s.low && G ? far(G.dist, kmh) : Math.round(dist(s.range, kmh)) + (kmh ? " km" : " mi"), 50, H - 26, 24, s.low ? "#ffb020" : "#f4f8fa", "left", "600");
  }

  /* THE SHEET OF GLASS of a car that has nothing else: how fast it goes, what is in it, and the map beside them */
  function paintWide(x, K, s, rec, dark) {
    const W = 640, H = 396, L = 214, kmh = isKmh(s); if (dark || !s.on) { x.fillStyle = "#010203"; x.fillRect(0, 0, W, H); return; }
    if (rec.pod) { paintNav(x, K, s, rec, false, W, H); return; }      // (its speed stands behind the wheel)
    x.save(); x.translate(L, 0); paintNav(x, K, s, rec, false, W - L, H, dist(s.trip, kmh).toFixed(1) + (kmh ? " km" : " mi")); x.restore();
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0d1318"); g.addColorStop(1, "#04070a"); x.fillStyle = g; x.fillRect(0, 0, L - 2, H); x.fillStyle = "#1c2830"; x.fillRect(L - 2, 0, 2, H);
    ["P", "R", "N", "D"].forEach((q, i) => word(x, q, 47 + i * 40, 28, 25, s.sel === q ? "#ffffff" : "#46535d", "center", s.sel === q ? "700" : "500"));
    word(x, String(s.n), L / 2, 108, 104, "#ffffff", "center", "400"); word(x, kmh ? "km/h" : "mph", L / 2, 168, 20, "#8e9ca6", "center", "500");
    { const Y = 190, w = 78; x.fillStyle = "#18222a"; x.fillRect(L / 2 - w, Y, w * 2, 6); if (s.power > 0) { x.fillStyle = "#f4f8fa"; x.fillRect(L / 2, Y, w * s.power, 6); } else if (s.power < 0) { x.fillStyle = "#3fd77e"; x.fillRect(L / 2 + w * s.power, Y, -w * s.power, 6); } x.fillStyle = "#7f8d98"; x.fillRect(L / 2 - 1, Y - 3, 2, 12); }
    lampsRow(x, s.lamps, L / 2, 224, 25, 6);
    const q = clamp(s.fuel, 0, 1), col = s.empty || q < 0.06 ? "#ff4a3a" : s.low ? "#ffb020" : "#3fd77e";
    x.strokeStyle = "#7f8d98"; x.lineWidth = 2; x.strokeRect(22, 252, 104, 30); x.fillStyle = "#7f8d98"; x.fillRect(128, 260, 5, 14); x.fillStyle = col; x.fillRect(26, 256, 96 * q, 22); word(x, Math.round(q * 100) + "%", L - 18, 268, 24, "#f4f8fa", "right", "600");
    word(x, Math.round(dist(s.range, kmh)) + (kmh ? " km" : " mi"), 22, 308, 21, "#a7b4bd", "left", "500"); { const deg = Math.round(s.hdg) % 360; word(x, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8] + " " + deg + "\u00b0", L - 18, 308, 21, "#a7b4bd", "right", "500"); }
    x.fillStyle = "#1c2830"; x.fillRect(0, H - 54, L, 2); word(x, commas(dist(s.odo, kmh)) + (kmh ? " km" : " mi"), 22, H - 26, 20, "#a7b4bd", "left", "500");
  }

  /* THE RADIO of a plain car, 320 x 98: its clock, and what it plays */
  function paintDin(x, K, s, rec, dark) {
    x.fillStyle = "#050605"; x.fillRect(0, 0, 320, 98); if (dark || !s.on) return;
    const work = K === LOOKS.work, on = work ? "#ffa43a" : "#7ff0b4", off = "rgba(255,255,255,.035)", t = s.clock.split(" ");
    x.fillStyle = work ? "#160d04" : "#06140d"; x.fillRect(4, 4, 312, 90);
    seg(x, t[0], 132, 24, 46, on, off); word(x, t[1] || "", 138, 32, 14, on, "left", "700");
    word(x, s.radio === "on" ? "GHOST CITY" : s.radio === "air" ? "NO SIGNAL" : "RADIO OFF", 306, s.radio === "on" ? 36 : 48, 21, on, "right", "700"); if (s.radio === "on") word(x, "RADIO", 306, 62, 16, on, "right", "600");
  }

  /* THE COMPUTER of a car that answers calls, 512 x 261: every line of it is out there now. */
  const CALL = { ambulance: ["MEDIC", "#ff8a7a"], firetruck: ["FIRE", "#ffb44a"] };
  function calls(rec) {
    const c = rec.car, L = [], g = CBZ.game || {}, d = (x, z) => Math.hypot(x - c.pos.x, z - c.pos.z), U = CBZ.cityEmergencyUnits ? CBZ.cityEmergencyUnits() : [];
    if ((g.wanted | 0) > 0) { const k = g.cityLastKnown, P = CBZ.player, at = k && Number.isFinite(k.x) ? k : P && P.pos; if (at) L.push({ k: "WANTED", col: "#ff5a4a", n: g.wanted | 0, x: at.x, z: at.z, d: d(at.x, at.z) }); }
    for (const e of U) if (e && e !== c && !e.dead && Number.isFinite(e.tx) && e.target) { const q = CALL[e.kind]; if (q && !L.some((o) => o.k === q[0] && Math.hypot(o.x - e.tx, o.z - e.tz) < 12)) L.push({ k: q[0], col: q[1], n: 0, x: e.tx, z: e.tz, d: d(e.tx, e.tz) }); }
    return L.slice(0, 1).concat(L.slice(1).sort((a, b) => a.d - b.d)).slice(0, 4);
  }
  function paintBox(x, K, s, rec, dark) {
    x.fillStyle = "#010203"; x.fillRect(0, 0, 512, 261); if (dark || !s.on) return;
    const c = rec.car, kmh = isKmh(s), L = calls(rec), deg = Math.round(s.hdg) % 360;
    x.fillStyle = "#071019"; x.fillRect(0, 0, 512, 261); x.fillStyle = "#12324c"; x.fillRect(0, 0, 512, 40); word(x, streetAt(c.pos.x, c.pos.z) || "Off the road", 14, 21, 21, "#f4f8fa", "left", "700"); word(x, s.clock, 498, 21, 21, "#f4f8fa", "right", "600");
    if (!L.length) word(x, "No calls", 256, 128, 28, "#5f7687", "center", "600");
    L.forEach((o, i) => { const y = 62 + i * 41; x.fillStyle = i & 1 ? "#0a1723" : "#0d1d2c"; x.fillRect(8, y - 18, 496, 37); word(x, o.k, 20, y, 19, o.col, "left", "700"); if (o.n) for (let k = 0; k < Math.min(6, o.n); k++) word(x, "\u2605", 114 + k * 15, y, 16, "#ffd24a"); word(x, streetAt(o.x, o.z) || "off the road", o.n ? 212 : 114, y, 18, "#dfe7ec", "left", "500"); word(x, far(o.d, kmh), 494, y, 18, "#a7b4bd", "right", "600"); });
    x.fillStyle = "#0a1a28"; x.fillRect(0, 225, 512, 36); word(x, s.n + (kmh ? " km/h" : " mph"), 14, 244, 19, "#dfe7ec", "left", "600"); word(x, ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8] + " " + deg + "\u00b0", 200, 244, 19, "#a7b4bd", "center", "600"); word(x, "FUEL " + Math.round(s.fuel * 100) + "%", 498, 244, 19, s.low ? "#ffb020" : "#a7b4bd", "right", "600");
  }

  const PAINT = { quiet: paintFace, sport: paintSport, speedo: paintSpeedo, tach: paintTach, glass: paintGlass, wide: paintWide, radio: paintDin, box: paintBox,
    map: (x, K, s, rec, dark) => paintNav(x, K, s, rec, dark, 640, 384), bike: (x, K, s, rec, dark, U) => paintBike(x, K, s, rec, dark, U.W) };

  /* ============================================================
     5. THE FLEET'S GLASS WITH THE KEY OUT, a cell at a time on the sheet of
     playercars.js: dials one can still make out by daylight, their needles on
     the stops; and plain black glass for every screen.
     ============================================================ */
  const OFF_LOOK = { sport: "race", speedo: "classic", tach: "classic" };
  function off(x, cell, w, h) {
    const C = CELLS[cell], K = LOOKS[OFF_LOOK[cell] || "std"];
    if (!C.hands.length) { const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, "#07090b"); g.addColorStop(0.5, "#030405"); g.addColorStop(1, "#050708"); x.fillStyle = g; x.fillRect(0, 0, w, h); return; }
    const rec = { sp: { max: 140, step: 20, sub: 4, unit: CBZ.CONFIG && CBZ.CONFIG.CAR_SPEED_UNIT === "kmh" ? "km/h" : "mph" }, tc: { max: 8, step: 1, sub: 4, red: 6.5 } };
    x.save(); x.scale(w / C.W, h / C.H); PAINT[cell](x, K, blank(), rec, true); x.lineCap = "butt";
    for (const d of C.hands) { const L = d.r * 0.84, hand = d.kind === "tach" && K.tach ? K.tach.hand : K.hand; x.strokeStyle = "#" + ("000000" + hand.toString(16)).slice(-6); x.lineWidth = d.r > 40 ? 3.4 : 2; x.beginPath(); x.moveTo(d.cx, d.cy); x.lineTo(d.cx + Math.cos(d.a0) * L, d.cy - Math.sin(d.a0) * L); x.stroke(); }
    x.fillStyle = "rgba(2,3,4,.72)"; x.fillRect(0, 0, C.W, C.H); x.restore();
  }

  /* ============================================================
     6. LIVE GLASS. A canvas that keeps its picture, its texture, its material.
     ============================================================ */
  function Glass(w, h, U) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const x = cv.getContext("2d"), t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.95 }); m._shared = true;
    return { U: U, m: m, t: t, paint: function (fn, K, s, rec) { x.setTransform(w / U.W, 0, 0, h / U.H, 0, 0); x.save(); fn(x, K, s, rec, false, U); x.restore(); t.needsUpdate = true; } };
  }
  // one set for the player's car, one for each guest; a face is made when first wanted, and kept
  const sets = [], FINE = { quiet: 2, sport: 2, speedo: 2, tach: 2, glass: 2, bike: 1.5, wide: 1.6, box: 1.5 };
  function glassOf(slot, cell, U) {
    const S = sets[slot] || (sets[slot] = {}), key = cell + (U === CELLS[cell] ? "" : U.W); if (S[key]) return S[key];
    const k = (FINE[cell] || 1) * (slot ? 0.5 : phone() ? 0.6 : 1); return (S[key] = Glass(Math.round(U.W * k), Math.round(U.H * k), U));
  }
  const plane = new THREE.PlaneGeometry(1, 1), round = new THREE.CircleGeometry(0.5, 40); plane.rotateY(PI); round.rotateY(PI);          // (they face the seats)
  const handGeo = new THREE.BoxGeometry(1, 1, 1); handGeo.translate(0.5, 0, 0); plane._shared = round._shared = handGeo._shared = true;      // (every car's: a crash bends a copy, city/crashdeform.js)
  const handMats = {};
  const handMat = (hex) => handMats[hex] || (handMats[hex] = (function () { const m = new THREE.MeshLambertMaterial({ color: 0x1a1210, emissive: hex, emissiveIntensity: 0.95 }); m._shared = true; return m; })());

  // a needle: it turns in the plane of its face, r long
  function needle(rec, g, d, x, y, z, r) {
    const small = d.kind === "fuel" || d.kind === "temp", K = d.kind === "tach" && rec.K.tach || rec.K, piv = new THREE.Group(), b = new THREE.Mesh(handGeo, handMat(K.hand)); piv.position.set(x, y, z);
    b.scale.set(r * (small ? 0.80 : 0.84), Math.max(0.0012, r * (small ? 0.09 : 0.05)), 0.002); b.castShadow = false; b.userData.noSeal = true; piv.add(b);
    piv.userData.d = { kind: d.kind, max: d.max, a0: d.a0 == null ? A0 : d.a0, a1: d.a1 == null ? A1 : d.a1 }; piv.userData.t = 0; piv.rotation.z = PI - piv.userData.d.a0; g.add(piv); rec.hands.push(piv);
  }
  function mount(car, vis, ci, slot) {
    const I = ci && ci.dash; if (!I || typeof document === "undefined") return null;
    const g = new THREE.Group(); if (I.at) { g.position.set(I.at.x, I.at.y, I.at.z); g.rotation.x = I.at.rx || 0; }
    const rec = { car: car, vis: vis, slot: slot, mine: !slot, I: I, K: LOOKS[I.look], s: blank(), g: g, hands: [], faces: [], trip: 0, eng: engineOf(car), moved: false, zoom: 0, pod: I.on.some((q) => q.cell === "glass") };
    rec.sp = speedScale(rec); rec.tc = tachScale(rec.eng); g.name = "dash_live"; g.userData.noSeal = true;
    for (const q of I.on) {
      const C = CELLS[q.cell], U = q.cell === "bike" ? { W: Math.round(163 * q.w / q.h), H: 163 } : C, G = glassOf(slot, q.cell, U), f = new THREE.Group(), m = new THREE.Mesh(q.round ? round : plane, G.m);
      f.position.fromArray(q.p); f.quaternion.fromArray(q.q); m.position.z = -0.0012; m.scale.set(q.w, q.h, 1); m.castShadow = m.receiveShadow = false; m.userData.noSeal = true; m.userData.carScreen = 0.03; m.name = "dash_" + q.cell; f.add(m); g.add(f);
      for (const d of C.hands) needle(rec, f, d, (0.5 - d.cx / C.W) * q.w, (0.5 - d.cy / C.H) * q.h, -0.004, d.r / C.W * q.w);
      rec.faces.push({ cell: q.cell, C: C, G: G, t: 9, fp: "" });
    }
    for (const d of I.own || []) needle(rec, g, d, d.x, d.y, d.z, d.r);      // (the car's own file drew the face)
    (I.at && vis.getObjectByName("cab_board") || {}).parent ? vis.getObjectByName("cab_board").parent.add(g) : vis.add(g); return rec;
  }
  /* A SEAT WITH NO BOARD IN FRONT OF IT (a coach, a lorry of the army's, a
     tractor on the airfield, whatever else is registered as a car with a body
     of its own): the first time somebody sits down there it has what such a
     machine has, a hooded board over the column and a wheel that turns.
     ci.board { x, y, z, w, rx } says where the board stands; else on the dash
     its seat model has worked out. */
  let shell = null; const shells = {};
  function housing(w, h) {
    const k = Math.round(w * 100); if (shells[k]) return shells[k]; const L = [];
    const box = (c, x, y, z, sx, sy, sz) => { const q = new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), n = q.attributes.position.count, a = new Float32Array(n * 3).fill(c); q.setAttribute("color", new THREE.BufferAttribute(a, 3)); q.deleteAttribute("uv"); L.push(q); };
    box(0.020, 0, 0, 0.045, w + 0.035, h + 0.035, 0.08); box(0.002, 0, 0, 0.003, w + 0.004, h + 0.004, 0.002); box(0.014, 0, h / 2 + 0.020, -0.012, w + 0.05, 0.010, 0.13);
    for (const s of [1, -1]) box(0.016, s * (w / 2 + 0.020), 0.004, 0.0, 0.010, h + 0.03, 0.10); box(0.014, 0, -h / 2 - 0.07, 0.05, 0.12, 0.12, 0.07);
    const q = THREE.BufferGeometryUtils.mergeGeometries(L); q._shared = true; q._cbzFar = { out: 34, in: 28 }; return (shells[k] = q);
  }
  function fit(vis, ci) {
    if (!vis || !ci || ci.dash || !ci.wheel || !ci.eye) return null;
    const W = ci.wheel, b = ci.board || {}, w = b.w || 0.30, h = w * FACE.H / FACE.W, old = vis.getObjectByName("cab_board"); if (old && old.parent) old.parent.remove(old);
    const at = { x: fin(b.x, W.x), y: fin(b.y, fin(ci.dashTopY, W.y + 0.04)), z: fin(b.z, fin(ci.dashFaceZ, W.z + 0.16) - 0.05), rx: fin(b.rx, 0.18) }, I = { look: "work", on: [{ cell: "quiet", w: w, h: h, p: [0, 0, 0], q: [0, 0, 0, 1] }], own: null, at: at }; ci.dash = I;
    // read THROUGH the wheel: its top edge no higher than his eye finds it under the rim
    { const E = ci.eye, rk = fin(W.rake, 0.42), ty = W.y + (W.r - 0.026) * Math.cos(rk), tz = W.z + (W.r - 0.026) * Math.sin(rk), see = E.y + (ty - E.y) * (at.z - E.z) / Math.max(0.05, tz - E.z); at.y = Math.min(at.y, see - h / 2 * Math.cos(at.rx)); }
    const g = new THREE.Mesh(housing(w, h), shell || (shell = Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { _shared: true })));
    g.name = "cab_board"; g.position.set(at.x, at.y, at.z); g.rotation.x = at.rx; g.castShadow = false; vis.add(g);
    if (!vis.getObjectByName("cabin_steer_spin") && CBZ.carSteerWheel) { const o = vis.getObjectByName(ci.steerName || "cabin_steer"); if (o) o.name = "cab_wheel_old"; if (o) o.visible = false; vis.add(CBZ.carSteerWheel(W)); ci.steerName = "cabin_steer"; }
    return I;
  }
  function unmount(rec) { if (!rec) return; if (rec.g.parent) rec.g.parent.remove(rec.g); rec.g.traverse((o) => { if (o.isMesh && !o.geometry._shared) o.geometry.dispose(); }); rec.car = null; }

  /* the needles. A hand has weight: it follows, it does not jump. With the key
     turned a sporting one runs once round the dial, as they do. */
  function hands(rec, dt) {
    const s = rec.s, sweep = (rec.K === LOOKS.sport || rec.K === LOOKS.race) && s.on && s.boot < 1.1 ? Math.sin(s.boot / 1.1 * PI) : 0;
    for (const p of rec.hands) {
      const d = p.userData.d; let q = 0, k = 14;
      if (d.max) { q = !s.on ? 0 : (d.kind === "speed" ? s.mph : s.rpm / 1000) / d.max; k = d.kind === "speed" ? 14 : 20; }      // (figures the car's file painted)
      else if (d.kind === "speed") q = s.on ? (rec.sp.unit === "mph" ? s.mph : s.mph * 1.609344) / rec.sp.max : 0; else if (d.kind === "tach") { q = s.rpm / 1000 / rec.tc.max; k = 20; }
      else if (d.kind === "fuel") { q = s.on ? s.fuel : 0; k = 3; } else { q = s.on ? (s.temp - 50) / 80 : 0; k = 3; }
      q = Math.max(clamp(q, 0, 1.02), sweep); p.userData.t += (q - p.userData.t) * (1 - Math.exp(-dt * k)); p.rotation.z = PI - (d.a0 + (d.a1 - d.a0) * p.userData.t);      // (the dial's angle as the driver sees it)
    }
  }
  function tick(rec, dt, near) {
    const s = read(rec, dt), K = rec.K, kmh = isKmh(s); hands(rec, dt); if (kmh !== (rec.sp.unit === "km/h")) { rec.sp = speedScale(rec); for (const f of rec.faces) f.fp = ""; }
    let drawn = 0;
    for (const f of rec.faces) {
      f.t += dt; const run = f.C.run; if (run) { if (f.t < run[near ? 0 : 1] * (phone() && f.cell !== "glass" && f.cell !== "bike" ? 2 : 1) || drawn && f.t < 1) continue; }      // (one moving picture a frame)
      else { if (f.t < 0.08) continue; const p = f.cell === "radio" ? s.on + s.clock + s.radio : [s.on, s.sel, s.num, s.lamps.join(), Math.floor(dist(s.odo, kmh) * (K.drums ? 10 : 1)), Math.floor(dist(s.trip, kmh) * 10), s.clock, s.low].join("|"); if (p === f.fp) continue; f.fp = p; }
      f.t = 0; if (run) drawn++; f.G.paint(PAINT[f.cell], K, s, rec);
    }
  }

  /* ============================================================
     7. WHO IS LOOKED AT: the player's car, and the two running ones beside it
     that are near enough to read through their glass.
     ============================================================ */
  let mine = null, scan = 0; const GUESTS = 2, NEAR = 7.5, guests = [];
  function board(car, vis, ci) { if (mine && mine.car === car && mine.vis === vis) return mine; leave(); dropGuest(car); mine = mount(car, vis, ci, 0); return mine; }
  function leave() { unmount(mine); mine = null; }
  function dropGuest(car) { for (let i = guests.length - 1; i >= 0; i--) if (!car || guests[i].car === car) { unmount(guests[i]); guests.splice(i, 1); } }
  const visOf = (c) => c._playerCarVisual || (c.group && c.group.userData && c.group.userData.carVisual) || null;
  const _c = [];
  function look(dt) {
    if ((scan -= dt) > 0 || phone()) return; scan = 0.5;
    const L = CBZ.cityCars, cam = CBZ.camera; if (!L || !cam) return; const e = cam.matrixWorld.elements; _c.length = 0;
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || !c.pos || c.dead || c._proxy || !(c.ai || c.npcDriver) || mine && mine.car === c) continue; const dx = c.pos.x - e[12], dz = c.pos.z - e[14], d = dx * dx + dz * dz; if (d < NEAR * NEAR) { c._dashD = d; _c.push(c); } }
    _c.sort((a, b) => a._dashD - b._dashD); _c.length = Math.min(_c.length, GUESTS);
    for (let i = guests.length - 1; i >= 0; i--) { const G = guests[i], v = visOf(G.car); if (_c.indexOf(G.car) < 0 || v !== G.vis) { unmount(G); guests.splice(i, 1); } }
    for (const c of _c) { if (guests.some((G) => G.car === c)) continue; const v = visOf(c); if (!v || !v.userData._cabinBuilt) continue; const ci = CBZ.carCabinInfo ? CBZ.carCabinInfo(c) : v.userData.cabinInfo; let k = 1; while (guests.some((G) => G.slot === k)) k++; const G = mount(c, v, ci, k); if (G) guests.push(G); }
  }
  // two wheels have no cabin to be sat in (city/vehicles.js seatDriver): their clock comes on with the rider
  function rider() {
    const P = CBZ.player, c = P && P.driving ? P._vehicle : null; if (mine) { if (mine.bike && mine.car !== c) leave(); return; }
    const v = c && visOf(c), D = v && v.userData && v.userData.bikeDash; if (D && board(c, v, { dash: D })) mine.bike = true;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(41.2, function (dt) {
    rider();
    if (mine) { if (mine.car.group && mine.g.parent) tick(mine, dt, !!(CBZ.carFpActive && CBZ.carFpActive())); else leave(); }
    look(dt); for (const G of guests) tick(G, dt, false);
  });

  CBZ.carDash = {
    lookOf: lookOf, dialsOf: dialsOf, off: off, fit: fit, board: board, leave: leave, seg: seg, lamp: lamp, LOOKS: LOOKS,
    // what the instruments of a car say, for whoever asks (a test, a mission)
    read: function (car) { return mine && mine.car === car ? mine.s : read({ car: car, s: blank(), trip: 0, vis: visOf(car) }, 0); },
    live: function () { return mine; }, guests: function () { return guests; },
    audit: function () { return { live: !!mine, look: mine ? mine.I.look : null, faces: mine ? mine.faces.map((f) => f.cell) : [], hands: mine ? mine.hands.length : 0, guests: guests.length, sets: sets.filter(Boolean).length }; },
  };
})();
