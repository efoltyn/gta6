/* ============================================================
   city/cardash.js — THE INSTRUMENTS OF A CAR, AND NOTHING THAT IS PAINTED ON.

   One shared picture used to stand in every car of the city: a "D" that never
   changed, a tank two thirds full, a street map of nowhere with a route on it.
   It is gone. What a dash shows here is read off the car it is in:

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

   WHO HAS WHAT. The car the player is in (at the wheel or beside it) gets the
   live glass at full size. Up to GUESTS other running cars close enough to read
   get a small one. Every other car shows its glass as it is when the key is
   out: dark, needles on their stops (paintOff, one picture for the fleet).

   LOOKS. The costume of a dash by body style (BY_STYLE): twin dials for most
   (std, sport, lux, classic, work), all glass for the electric ones (ev) and
   the motorcycles (bike, in the clock box of the bike itself).
   Twin dials keep the places the hero cars build their rims round
   (cluster.dials[0] speed, [1] revs), and their needles are real needles that
   move every frame; the face behind them is repainted only when something on it
   changes. The middle of the dash is a map screen (nav) or, in a car too old
   or too plain for one, a radio with a clock (din).

   PUBLIC  CBZ.carDash = { lookOf, layout, off, fit(vis, ci), board(car, vis, ci),
                           leave(), read(car), seg, audit }
   playercars.js asks layout() while it builds a cabin and off() for the fleet's
   glass; vehicles.js calls board / leave as the player gets in and out. A cab
   somebody built without a dash (a lorry, a coach, a baggage tractor) gets a
   board and a wheel from fit(), set where its driver reads it through the rim.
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
     1. WHERE THINGS STAND ON A CLUSTER. The face is 512 x 163 of its own
     units. Angles are the needle's: counter-clockwise from +x, y up.
     ============================================================ */
  const FACE = { W: 512, H: 163 };
  const A0 = PI * 1.25, A1 = -PI * 0.25;
  const DIALS = [{ kind: "speed", cx: 128, cy: 84, r: 72 }, { kind: "tach", cx: 384, cy: 84, r: 72 }];
  const MINIS = [{ kind: "fuel", cx: 227, cy: 104, r: 26 }, { kind: "temp", cx: 285, cy: 104, r: 26 }];
  const M0 = PI * 1.02, M1 = -PI * 0.02;

  /* ============================================================
     2. THE COSTUMES. face what the dials are made of, ring their rim, ink the
     figures, glow the light behind them, hand the needles, num the figures'
     weight; max the least a speedometer reads to (mph).
     ============================================================ */
  const LOOKS = {
    std:     { face: "#0a0d10", ring: "#59636c", ink: "#eef3f6", soft: "#93a0aa", glow: "#10202c", hand: 0xff4a26, red: "#ff3d2c", lcd: "#d9e6ee", num: "600", mid: "nav" },
    sport:   { face: "#070708", ring: "#3a3d42", ink: "#ffffff", soft: "#a9a9ad", glow: "#210c0a", hand: 0xffc21c, red: "#ff2a1c", lcd: "#ffffff", num: "italic 700", mid: "nav" },
    lux:     { face: "#070a10", ring: "#a99a78", ink: "#f3e9d2", soft: "#a89c80", glow: "#141a28", hand: 0xf1eee6, red: "#e2543c", lcd: "#f3e9d2", num: "500", mid: "nav" },
    classic: { face: "#0d0f0c", ring: "#8d8f8a", ink: "#ece4c6", soft: "#a39b7e", glow: "#16241a", hand: 0xff7420, red: "#e8482c", lcd: "#ece4c6", num: "600", mid: "din", drums: true },
    work:    { face: "#101112", ring: "#44494d", ink: "#f0f0ea", soft: "#8f948f", glow: "#141a14", hand: 0xffffff, red: "#ff4a30", lcd: "#ffb44a", num: "600", mid: "din", drums: true },
    ev:      { face: "#04070a", ring: "#1c262e", ink: "#f4f8fa", soft: "#7f8d98", glow: "#0a1822", hand: 0xffffff, red: "#ff4a3a", lcd: "#f4f8fa", num: "300", mid: "nav", glass: true },
    bike:    { face: "#04070a", ring: "#1c262e", ink: "#f4f8fa", soft: "#7f8d98", glow: "#0a1822", hand: 0xffffff, red: "#ff3a28", lcd: "#f4f8fa", num: "600", mid: null, glass: true, bike: true },
  };
  const BY_STYLE = {
    bike: "bike",
    "tesla-s": "ev", "tesla-3": "ev", "tesla-y": "ev", "tesla-x": "ev", cybertruck: "ev",
    ferrari: "sport", enzo: "sport", aventador: "sport", veyron: "sport", porsche: "sport", vortice: "sport", aurore: "sport", pursuit: "sport",
    kanzler: "lux", obelisk: "lux", massiv: "lux", kestrel: "lux",
    muscle: "classic", lowrider: "classic", saetta: "classic", lido: "classic",
    vista: "work", van: "work", semi: "work", ambulance: "work", towtruck: "work", firetruck: "work", bearcat: "work", armored: "work", tanker: "work", farmtruck: "work",
  };
  const lookOf = (style) => BY_STYLE[style] || "std";

  /* The places a cabin needs (playercars.js dressCabin), in the car's own frame:
     the face stands at (x, y, z) looking aft, w wide; its u runs to the driver's
     right, which is -X. `radio`: the car brings a set of its own. */
  function layout(style, at) {
    const look = lookOf(style), w = at.w, h = w * FACE.H / FACE.W;
    const put = (d, a0, a1) => ({
      kind: d.kind, a0: a0, a1: a1, max: d.kind === "speed" ? 160 : 8,
      x: at.x + w * 0.5 - (d.cx / FACE.W) * w, y: at.y + h * 0.5 - (d.cy / FACE.H) * h, z: at.z - 0.004, r: (d.r / FACE.W) * w,
    });
    return {
      look: look, face: { x: at.x, y: at.y, z: at.z, w: w, h: h },
      dials: DIALS.map((d) => put(d, A0, A1)), minis: MINIS.map((d) => put(d, M0, M1)),
      mid: at.radio ? null : LOOKS[look].mid,
    };
  }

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
  function dial(x, d, K, o, a0, a1) {
    const cx = d.cx, cy = d.cy, r = d.r, g = x.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    g.addColorStop(0, K.glow); g.addColorStop(0.75, K.face); g.addColorStop(1, "#000");
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
    x.strokeStyle = K.ring; x.lineWidth = 2.2; x.beginPath(); x.arc(cx, cy, r - 1, 0, TAU); x.stroke();
    x.strokeStyle = "rgba(255,255,255,.10)"; x.lineWidth = 1; x.beginPath(); x.arc(cx, cy, r - 3.4, PI * 1.1, PI * 1.9); x.stroke();
    const at = (v) => a0 + (a1 - a0) * (v / o.max), n = Math.round(o.max / o.step);
    const mark = (a, r0, r1, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy - Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1); x.stroke(); };
    if (o.red != null && o.red < o.max) { x.strokeStyle = K.red; x.lineWidth = 4.5; x.beginPath(); x.arc(cx, cy, r - 8, -at(o.red), -at(o.max)); x.stroke(); }
    const size = o.size || (n > 9 ? 11.5 : 13);
    for (let i = 0; i <= n; i++) {
      const v = i * o.step, hot = o.red != null && v >= o.red - 1e-6, a = at(v);
      mark(a, r - 15, r - 5, 2.6, hot ? K.red : K.ink);
      word(x, o.fmt ? o.fmt(v) : String(Math.round(v)), cx + Math.cos(a) * (r - 25), cy - Math.sin(a) * (r - 25) + 0.5, size, hot ? K.red : K.ink, "center", K.num);
      if (i < n) for (let k = 1; k < o.sub; k++) { const q = at(v + o.step * k / o.sub); mark(q, r - (k * 2 === o.sub ? 12 : 9.5), r - 5, 1.2, K.soft); }
    }
    if (o.label) word(x, o.label, cx, cy + r * 0.50, 9.5, K.soft, "center", "600");
    x.fillStyle = "#15191c"; x.beginPath(); x.arc(cx, cy, 9, 0, TAU); x.fill();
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

  /* THE TWIN DIALS: everything but the needles */
  function paintFace(x, K, s, rec, dark) {
    x.fillStyle = "#030405"; x.fillRect(0, 0, FACE.W, FACE.H);
    const g = x.createLinearGradient(0, 0, 0, FACE.H); g.addColorStop(0, "rgba(255,255,255,.05)"); g.addColorStop(0.35, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, FACE.W, FACE.H);
    dial(x, DIALS[0], K, Object.assign({ label: rec.sp.unit }, rec.sp), A0, A1);
    dial(x, DIALS[1], K, Object.assign({ label: "x1000 rpm", fmt: rec.tc.step < 1 ? (v) => (v % 1 ? v.toFixed(1) : String(v)) : null, size: rec.tc.step < 1 ? 11 : 0 }, rec.tc), A0, A1);
    mini(x, MINIS[0], K, { a: "E", b: "F", icon: "fuel", bad: [0, 0.12], warn: s.low }); mini(x, MINIS[1], K, { a: "C", b: "H", icon: "heat", bad: [0.84, 1], warn: s.temp > 114 });
    if (dark || !s.on) return;
    // which gear, and beside it what is said
    const kmh = s.unit !== "MPH", big = s.sel === "D" && !s.ev ? "D" + s.num : s.sel;
    word(x, big, 256, 22, 25, K.lcd, "center", "700");
    lampsRow(x, s, 256, 55, 17);
    const O = dist(s.odo, kmh), T = dist(s.trip, kmh);
    if (K.drums) drums(x, O, 256, 124); else word(x, commas(O) + (kmh ? " km" : " mi"), 256, 131, 12, K.lcd, "center", "600");
    word(x, s.clock, 256, 150, 12, K.lcd, "center", "600");
    word(x, T.toFixed(1), 128, 142, 10, K.lcd, "center", "600"); word(x, "trip", 128, 152, 7.5, K.soft);
  }
  // the turning figures of an old one: six white on black, and a red tenth
  function drums(x, O, cx, y) {
    const t = Math.floor(O * 10), str = ("0000000" + t).slice(-7), w = 9.6, X = cx - w * 3.5;
    for (let i = 0; i < 7; i++) { const last = i === 6; x.fillStyle = last ? "#d9d3c4" : "#0b0b0b"; x.fillRect(X + i * w, y, w - 1, 14); x.strokeStyle = "#3a3b3a"; x.lineWidth = 0.8; x.strokeRect(X + i * w, y, w - 1, 14); word(x, str[i], X + i * w + (w - 1) / 2, y + 7.6, 11, last ? "#c5321e" : "#eceae0", "center", "700"); }
  }
  function lampsRow(x, s, cx, y, z) { const L = s.lamps, n = Math.min(6, L.length), w = z + 2.5; for (let i = 0; i < n; i++) lamp(x, L[i], cx + (i - (n - 1) / 2) * w, y, z); }

  /* A MOTORCYCLE'S: the revs along the top, how fast under them, the lot at a glance */
  function paintBike(x, K, s, rec) {
    x.fillStyle = "#010203"; x.fillRect(0, 0, FACE.W, FACE.H); if (!s.on) return;
    x.fillStyle = "#070c10"; x.fillRect(0, 0, FACE.W, FACE.H);
    const max = rec.tc.max, red = rec.tc.red, X = 14, W = 484, kmh = s.unit !== "MPH", f = clamp(s.rpm / 1000 / max, 0, 1);
    x.fillStyle = "#18222a"; x.fillRect(X, 8, W, 22); x.fillStyle = "#4a1410"; x.fillRect(X + W * red / max, 8, W * (1 - red / max), 22);
    x.fillStyle = s.rpm / 1000 > red * 0.94 ? K.red : "#f4f8fa"; x.fillRect(X, 8, W * f, 22);
    for (let i = 1; i <= max; i++) { x.fillStyle = "#010203"; x.fillRect(X + W * i / max - 1.5, 8, 3, 22); if (max < 12 || i % 2 === 0) word(x, String(i), X + W * i / max - (i === max ? 8 : 0), 41, 14, i >= red ? K.red : K.soft); }
    word(x, s.sel === "D" ? String(s.num) : "N", 52, 96, 74, s.sel === "D" ? "#f4f8fa" : "#3fd77e", "center", "700");
    word(x, String(s.n), 268, 92, 82, "#ffffff", "right", "700"); word(x, kmh ? "km/h" : "mph", 276, 112, 18, "#a7b4bd", "left", "600");
    word(x, s.clock, 498, 66, 21, "#f4f8fa", "right", "600"); word(x, Math.round(kmh ? s.temp : s.temp * 1.8 + 32) + "\u00b0", 498, 94, 21, s.temp > 114 ? K.red : "#a7b4bd", "right", "600");
    word(x, commas(dist(s.odo, kmh)) + (kmh ? " km" : " mi"), 14, 148, 15, "#a7b4bd", "left", "500"); lampsRow(x, s, 236, 146, 17);
    lamp(x, "fuel", 366, 144, 18, s.low ? LAMP.fuel : K.soft); for (let i = 0; i < 8; i++) { x.fillStyle = s.fuel * 8 > i + 0.05 ? (s.low ? "#ffb020" : "#f4f8fa") : "#18222a"; x.fillRect(384 + i * 14.5, 135, 11.5, 18); }
  }
  /* THE ELECTRIC ONE: all glass */
  function paintGlass(x, K, s, rec) {
    x.fillStyle = "#010203"; x.fillRect(0, 0, FACE.W, FACE.H); if (!s.on) return;
    const g = x.createLinearGradient(0, 0, 0, FACE.H); g.addColorStop(0, "#0d1318"); g.addColorStop(1, "#04070a"); x.fillStyle = g; x.fillRect(0, 0, FACE.W, FACE.H);
    const kmh = s.unit !== "MPH";
    // (all of it stands where the rim leaves a hole: the corners of the glass are behind the wheel)
    // the row over it: the lever, the lamps, the time
    ["P", "R", "N", "D"].forEach((q, i) => word(x, q, 108 + i * 18, 17, 15, s.sel === q ? "#ffffff" : "#46535d", "center", s.sel === q ? "700" : "500"));
    lampsRow(x, s, 256, 17, 17); word(x, s.clock, 414, 17, 16, "#f4f8fa", "right", "600");
    x.fillStyle = "#1a242c"; x.fillRect(60, 31, 392, 1);
    // how fast
    word(x, String(s.n), 256, 78, 74, "#ffffff", "center", "400"); word(x, kmh ? "km/h" : "mph", 256, 121, 13, "#8e9ca6", "center", "500");
    // what is in it, and how far that goes
    const q = clamp(s.fuel, 0, 1), col = s.empty || q < 0.06 ? "#ff4a3a" : s.low ? "#ffb020" : "#3fd77e";
    x.strokeStyle = "#7f8d98"; x.lineWidth = 1.6; x.strokeRect(64, 52, 74, 24); x.fillStyle = "#7f8d98"; x.fillRect(139, 59, 4, 10); x.fillStyle = col; x.fillRect(67, 55, 68 * q, 18);
    word(x, Math.round(q * 100) + "%", 64, 92, 17, "#f4f8fa", "left", "600"); word(x, Math.round(dist(s.range, kmh)) + (kmh ? " km" : " mi"), 64, 112, 14, "#a7b4bd", "left", "500");
    // the way it is going
    const deg = Math.round(s.hdg) % 360, car = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
    word(x, car, 448, 62, 24, "#f4f8fa", "right", "600"); word(x, deg + "\u00b0", 448, 84, 13, "#a7b4bd", "right", "500");
    word(x, commas(dist(s.odo, kmh)) + (kmh ? " km" : " mi"), 448, 112, 13, "#a7b4bd", "right", "500");
    // what the pedal asks of it: to the right it drives, to the left it takes some back
    const X = 256, W = 150, y = 143; x.fillStyle = "#18222a"; x.fillRect(X - W, y - 3, W * 2, 7);
    if (s.power > 0) { x.fillStyle = "#f4f8fa"; x.fillRect(X, y - 3, W * s.power, 7); } else if (s.power < 0) { x.fillStyle = "#3fd77e"; x.fillRect(X + W * s.power, y - 3, -W * s.power, 7); }
    x.fillStyle = "#7f8d98"; x.fillRect(X - 0.8, y - 7, 1.6, 15);
  }

  /* THE MAP in the middle of the dash, 640 x 384: the way one is going is up */
  const NAV = { W: 640, H: 384 };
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
  function paintNav(x, K, s, rec) {
    const W = NAV.W, H = NAV.H, c = rec.car; x.fillStyle = "#010203"; x.fillRect(0, 0, W, H); if (!s.on) return;
    const kmh = s.unit !== "MPH", h = c.heading || 0, cx = W / 2, cy = H * 0.60, want = 95 + Math.abs(s.v) * 4.2; rec.zoom = rec.zoom ? rec.zoom + (want - rec.zoom) * 0.12 : want;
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
    // the bar under it: the time, the radio, the tank
    x.fillStyle = "#070b0e"; x.fillRect(0, H - 54, W, 54); x.fillStyle = "#1c2830"; x.fillRect(0, H - 54, W, 2);
    word(x, s.clock, 18, H - 26, 28, "#f4f8fa", "left", "600");
    word(x, s.radio === "on" ? "Ghost City Radio" : s.radio === "air" ? "No signal" : "Radio off", W / 2, H - 26, 20, s.radio === "on" ? "#4ce8ff" : "#6c7a84", "center", "500");
    lamp(x, s.ev ? "volt" : "fuel", W - 128, H - 27, 24, s.low ? "#ffb020" : "#8e9ca6"); word(x, s.low && G ? far(G.dist, kmh) : Math.round(dist(s.range, kmh)) + (kmh ? " km" : " mi"), W - 16, H - 26, 24, s.low ? "#ffb020" : "#f4f8fa", "right", "600");
  }

  /* THE RADIO of a plain car, 320 x 84: its clock, and what it plays */
  const DIN = { W: 320, H: 84 };
  function paintDin(x, K, s) {
    x.fillStyle = "#050605"; x.fillRect(0, 0, DIN.W, DIN.H); if (!s.on) return;
    const on = K === LOOKS.work ? "#ffa43a" : "#7ff0b4", off = "rgba(255,255,255,.035)", t = s.clock.split(" ");
    x.fillStyle = K === LOOKS.work ? "#160d04" : "#06140d"; x.fillRect(4, 4, DIN.W - 8, DIN.H - 8);
    seg(x, t[0], 128, 16, 40, on, off); word(x, t[1] || "", 134, 24, 13, on, "left", "700");
    word(x, s.radio === "on" ? "GHOST CITY" : s.radio === "air" ? "NO SIGNAL" : "RADIO OFF", 304, 30, 20, on, "right", "700"); if (s.radio === "on") word(x, "RADIO", 304, 54, 15, on, "right", "600");
  }

  /* ============================================================
     5. THE FLEET'S GLASS WITH THE KEY OUT: 512 x 512, three strips. Dials one
     can still make out by daylight, their needles on the stops; and plain
     black glass for every screen.
     ============================================================ */
  const OFF = { W: 512, H: 512, std: [0, 0, 512, 163], classic: [0, 166, 512, 163], glass: [24, 350, 460, 140] };
  function off(x) {
    x.fillStyle = "#020304"; x.fillRect(0, 0, OFF.W, OFF.H);
    const g = x.createLinearGradient(0, 330, 512, 512); g.addColorStop(0, "#07090b"); g.addColorStop(0.5, "#030405"); g.addColorStop(1, "#050708"); x.fillStyle = g; x.fillRect(0, 330, 512, 182);
    const s = blank(), rec = { sp: { max: 140, step: 20, sub: 4, unit: CBZ.CONFIG && CBZ.CONFIG.CAR_SPEED_UNIT === "kmh" ? "km/h" : "mph" }, tc: { max: 8, step: 1, sub: 4, red: 6.5 } };
    for (const [k, y] of [["std", 0], ["classic", 166]]) {
      const K = LOOKS[k]; x.save(); x.translate(0, y); x.beginPath(); x.rect(0, 0, 512, 163); x.clip(); paintFace(x, K, s, rec, true);
      for (const d of DIALS.concat(MINIS)) { const a = d.r > 40 ? A0 : M0, L = d.r * 0.84; x.strokeStyle = "#" + ("000000" + K.hand.toString(16)).slice(-6); x.lineWidth = d.r > 40 ? 3.4 : 2; x.beginPath(); x.moveTo(d.cx, d.cy); x.lineTo(d.cx + Math.cos(a) * L, d.cy - Math.sin(a) * L); x.stroke(); }
      x.fillStyle = "rgba(2,3,4,.72)"; x.fillRect(0, 0, 512, 163); x.restore();
    }
  }
  const offRect = (look, mid) => (mid || LOOKS[look].glass ? OFF.glass : look === "classic" || look === "work" ? OFF.classic : OFF.std);

  /* ============================================================
     6. LIVE GLASS. A canvas that keeps its picture, its texture, its material.
     ============================================================ */
  function Glass(w, h, U) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const x = cv.getContext("2d"), t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.95 }); m._shared = true;
    return { w: w, h: h, t: t, m: m, paint: function (fn, K, s, rec) { x.save(); x.setTransform(w / U.W, 0, 0, h / U.H, 0, 0); fn(x, K, s, rec); x.restore(); t.needsUpdate = true; } };
  }
  // one set for the player's car, one for each guest; made when first wanted, kept
  const sets = [];
  function setOf(i) {
    if (sets[i]) return sets[i];
    const k = i ? 0.5 : phone() ? 0.5 : 1;
    return (sets[i] = { face: Glass(1024 * k, 326 * k, FACE), nav: null, din: null,
      mid: function (kind) { return this[kind] || (this[kind] = kind === "nav" ? Glass(NAV.W * (i ? 0.4 : k), NAV.H * (i ? 0.4 : k), NAV) : Glass(DIN.W, DIN.H, DIN)); } });
  }
  const plane = new THREE.PlaneGeometry(1, 1); plane.rotateY(PI);          // (faces the seats)
  const handGeo = new THREE.BoxGeometry(1, 1, 1); handGeo.translate(0.5, 0, 0); plane._shared = handGeo._shared = true;      // (every car's: a crash bends a copy, city/crashdeform.js)
  const handMats = {};
  const handMat = (hex) => handMats[hex] || (handMats[hex] = (function () { const m = new THREE.MeshLambertMaterial({ color: 0x1a1210, emissive: hex, emissiveIntensity: 0.95 }); m._shared = true; return m; })());

  function mount(car, vis, ci, slot) {
    const I = ci && ci.dash; if (!I || typeof document === "undefined") return null;
    const S = setOf(slot), K = LOOKS[I.look], g = new THREE.Group(); if (I.at) { g.position.set(I.at.x, I.at.y, I.at.z); g.rotation.x = I.at.rx || 0; }
    const rec = { car: car, vis: vis, slot: slot, mine: !slot, I: I, K: K, s: blank(), S: S, g: g, hands: [], trip: 0, fp: "", ft: 9, nt: 9, eng: engineOf(car), moved: false, zoom: 0 };
    rec.sp = speedScale(rec); rec.tc = tachScale(rec.eng); g.name = "dash_live"; g.userData.noSeal = true;
    const quad = (G, x, y, z, w, h, rx, ry) => { const m = new THREE.Mesh(plane, G.m); m.position.set(x, y, z); m.rotation.set(rx || 0, ry || 0, 0); m.scale.set(w, h, 1); m.castShadow = m.receiveShadow = false; m.userData.noSeal = true; m.userData.carScreen = 0.03; g.add(m); return m; };
    const F = I.face; quad(S.face, F.x, F.y, F.z, F.w, F.h).name = "dash_face";
    if (I.mid && I.midAt) { const q = I.midAt; rec.mid = S.mid(I.mid); quad(rec.mid, q.x, q.y, q.z, q.w, q.h, q.rx, q.ry).name = "dash_mid"; }
    if (!K.glass) for (const d of I.dials.concat(I.minis)) {
      const small = d.kind === "fuel" || d.kind === "temp", piv = new THREE.Group(), b = new THREE.Mesh(handGeo, handMat(K.hand)); piv.position.set(d.x, d.y, d.z);
      b.scale.set(d.r * (small ? 0.80 : 0.84), Math.max(0.0012, d.r * (small ? 0.09 : 0.05)), 0.002); b.castShadow = false; b.userData.noSeal = true; piv.add(b);
      piv.userData.d = d; piv.userData.t = 0; g.add(piv); rec.hands.push(piv);
    }
    // the fleet's dark glass steps aside while this one is lit
    rec.dark = vis.getObjectByName("cabin_screens"); if (rec.dark) rec.dark.visible = false;
    const B = I.at && vis.getObjectByName("cab_board"); (B && B.parent || vis).add(g); return rec;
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
    const at = { x: fin(b.x, W.x), y: fin(b.y, fin(ci.dashTopY, W.y + 0.04)), z: fin(b.z, fin(ci.dashFaceZ, W.z + 0.16) - 0.05), rx: fin(b.rx, 0.18) }, I = layout("semi", { x: 0, y: 0, z: 0, w: w, radio: true }); I.at = at; ci.dash = I;
    // read THROUGH the wheel: its top edge no higher than his eye finds it under the rim
    { const E = ci.eye, rk = fin(W.rake, 0.42), ty = W.y + (W.r - 0.026) * Math.cos(rk), tz = W.z + (W.r - 0.026) * Math.sin(rk), see = E.y + (ty - E.y) * (at.z - E.z) / Math.max(0.05, tz - E.z); at.y = Math.min(at.y, see - h / 2 * Math.cos(at.rx)); }
    const g = new THREE.Mesh(housing(w, h), shell || (shell = Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true }), { _shared: true })));
    g.name = "cab_board"; g.position.set(at.x, at.y, at.z); g.rotation.x = at.rx; g.castShadow = false; vis.add(g);
    if (!vis.getObjectByName("cabin_steer_spin") && CBZ.carSteerWheel) { const o = vis.getObjectByName(ci.steerName || "cabin_steer"); if (o) o.name = "cab_wheel_old"; if (o) o.visible = false; vis.add(CBZ.carSteerWheel("semi", W)); ci.steerName = "cabin_steer"; }
    return I;
  }
  function unmount(rec) { if (!rec) return; if (rec.dark) rec.dark.visible = true; if (rec.g.parent) rec.g.parent.remove(rec.g); rec.g.traverse((o) => { if (o.isMesh && !o.geometry._shared) o.geometry.dispose(); }); rec.car = null; }

  /* the needles. A hand has weight: it follows, it does not jump. With the key
     turned a sporting one runs once round the dial, as they do. */
  function hands(rec, dt) {
    const s = rec.s, sweep = rec.K === LOOKS.sport && s.on && s.boot < 1.1 ? Math.sin(s.boot / 1.1 * PI) : 0;
    for (const p of rec.hands) {
      const d = p.userData.d; let q = 0, k = 14;
      if (d.kind === "speed") q = s.on ? (rec.sp.unit === "mph" ? s.mph : s.mph * 1.609344) / rec.sp.max : 0; else if (d.kind === "tach") { q = s.rpm / 1000 / rec.tc.max; k = 20; }
      else if (d.kind === "fuel") { q = s.on ? s.fuel : 0; k = 3; } else { q = s.on ? (s.temp - 50) / 80 : 0; k = 3; }
      q = Math.max(clamp(q, 0, 1.02), sweep); p.userData.t += (q - p.userData.t) * (1 - Math.exp(-dt * k)); p.rotation.z = PI - (d.a0 + (d.a1 - d.a0) * p.userData.t);      // (the dial's angle as the driver sees it)
    }
  }
  function tick(rec, dt, near) {
    const s = read(rec, dt), K = rec.K; if (!K.glass) hands(rec, dt);
    rec.ft += dt; rec.nt += dt;
    if (K.glass) { if (rec.ft > (near ? 0.05 : 0.3)) { rec.ft = 0; rec.S.face.paint(K.bike ? paintBike : paintGlass, K, s, rec); } }
    else if (rec.ft > 0.08) {
      const kmh = s.unit !== "MPH", f = [s.on, s.sel, s.num, s.lamps.join(), Math.floor(dist(s.odo, kmh) * (K.drums ? 10 : 1)), Math.floor(dist(s.trip, kmh) * 10), s.clock, s.unit, s.low].join("|");
      if (f !== rec.fp) { rec.fp = f; rec.ft = 0; if ((s.unit !== "MPH") !== (rec.sp.unit === "km/h")) rec.sp = speedScale(rec); rec.S.face.paint(paintFace, K, s, rec); }
    }
    if (!rec.mid) return;
    if (rec.I.mid === "nav") { if (rec.nt > (near ? (phone() ? 0.2 : 0.1) : 0.7)) { rec.nt = 0; rec.mid.paint(paintNav, K, s, rec); } }
    else if (rec.nt > 0.25) { const f = [s.on, s.clock, s.radio].join("|"); if (f !== rec.mf) { rec.mf = f; rec.nt = 0; rec.mid.paint(paintDin, K, s); } }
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
    for (const c of _c) { if (guests.some((G) => G.car === c)) continue; const v = visOf(c); if (!v || !v.getObjectByName("cabin_screens")) continue; const ci = CBZ.carCabinInfo ? CBZ.carCabinInfo(c) : v.userData.cabinInfo; let k = 1; while (guests.some((G) => G.slot === k)) k++; const G = mount(c, v, ci, k); if (G) guests.push(G); }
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
    lookOf: lookOf, layout: layout, off: off, OFF: OFF, offRect: offRect, fit: fit, board: board, leave: leave, seg: seg, lamp: lamp, LOOKS: LOOKS,
    // what the instruments of a car say, for whoever asks (a test, a mission)
    read: function (car) { return mine && mine.car === car ? mine.s : read({ car: car, s: blank(), trip: 0, vis: visOf(car) }, 0); },
    live: function () { return mine; }, guests: function () { return guests; },
    audit: function () { return { live: !!mine, look: mine ? mine.I.look : null, mid: mine ? mine.I.mid : null, guests: guests.length, sets: sets.filter(Boolean).length }; },
  };
})();
