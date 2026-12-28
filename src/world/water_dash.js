/* ============================================================
   world/water_dash.js — WHAT A BOAT'S GLASS SAYS.

   Every screen at every helm used to be one glowing blank slab, and the
   wheels were welded to the console. A hull now lists its panes, its round
   dials and its wheels (water_hulls.js addScreen / addWheel, boatparts.js); they are dark glass until
   somebody starts her, and then the ones round the station he is at come
   alive and say what the boat is doing. Nothing here is made up:

     speed      the hull's own way through the water, in knots
     heading    her bow, by the compass the city's map uses (north up)
     depth      CBZ.citySeaBedDepth under the keel, in feet; the trace is the
                bottom she has really run over
     revs       what the engine is heard to do (water_helm.js car._rev01)
     fuel       CBZ.vehicleFuel, the tank that runs dry (city/fuel.js)
     temp, oil  a warm-up from cold, and what the hull has been hit with
     hours      how long this engine has run, on this boat
     chart      the city's own map (hud.js cityMapPaint), soundings taken from
                the sea bed, and every other boat that is really there
     radar      land from the same sea bed, boats from the same list
     time       CBZ.clock

   One pane is painted a frame, on the frames it is due.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const PI = Math.PI, SANS = '"Helvetica Neue",Arial,sans-serif', FT = 3.28084, NM = 1852;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), fin = (v, d) => (Number.isFinite(v) ? v : d);
  const C = { bg: "#04080b", line: "#17303b", dim: "#6f8792", ink: "#eef6f8", cyan: "#5fd6e8", green: "#55d98a", amber: "#ffb43c", red: "#ff5a48", water: "#0f2c3a" };
  const word = (x, t, px, py, size, col, al, w) => { x.fillStyle = col; x.font = (w || "600") + " " + size.toFixed(1) + "px " + SANS; x.textAlign = al || "center"; x.textBaseline = "middle"; x.fillText(t, px, py); };
  const phone = () => !!CBZ.isMobileDevice;

  /* ============================================================
     1. THE STATE OF A BOAT
     ============================================================ */
  // full revs of what drives her: a jet pump, an outboard, a fast diesel, a big one, and a ship's own slow engine
  function engineOf(S) { const m = S.massT || 2; return m < 0.5 ? [1300, 8000] : m < 3 ? [750, 6000] : m < 25 ? [650, 2900] : m < 500 ? [600, 2100] : [35, 110]; }
  const nameOf = (h) => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(h / 45) % 8];
  function depthAt(x, z) { return CBZ.citySeaBedDepth ? fin(CBZ.citySeaBedDepth(x, z), 0) : 0; }
  function read(B, dt) {
    const car = B.car, S = car._hullSpec || (CBZ.marineHulls && CBZ.marineHulls.specFor(car)) || {}, s = B.s, now = CBZ.now || Date.now();
    s.on = B.on; s.run = B.on && S.engine !== false && !(CBZ.fuelStarved && CBZ.fuelStarved(car));
    const v = fin(car.v, 0); s.kn = Math.abs(v) / 0.514444; s.astern = v < -0.3;
    s.hdg = ((Math.atan2(Math.sin(car.heading || 0), -Math.cos(car.heading || 0)) * 180 / PI) % 360 + 360) % 360;
    const E = engineOf(S), want = s.run ? E[0] + (E[1] - E[0]) * clamp(fin(car._rev01, 0.08), 0, 1) : 0; s.idle = E[0]; s.red = E[1]; s.rpm += (want - s.rpm) * (1 - Math.exp(-dt * 5));
    const f = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null; s.fuel = f ? f.frac : null; s.cap = f ? f.capacity : 0; s.low = !!f && f.low;
    if (s.run) { car._engS = (car._engS || 0) + dt; } s.hours = hoursOf(car) + (car._engS || 0) / 120;             // (an hour by the clock on the bulkhead is two minutes)
    if (car._warmAt == null) { car._warmAt = now; car._warm = 0; }
    { const d = clamp((now - car._warmAt) / 1000, 0, 600); car._warmAt = now; car._warm = clamp(fin(car._warm, 0) + (s.run ? d / 80 : -d / 420), 0, 1); }
    const hurt = 1 - clamp(fin(car.hp, 100) / Math.max(1, fin(car.maxHp, 100)), 0, 1);
    s.temp = 20 + 62 * car._warm + (s.run ? 6 * Math.max(0, s.rpm / E[1] - 0.7) + 55 * Math.max(0, hurt - 0.55) : 0); s.oil = s.run ? clamp((1.6 + 3.2 * s.rpm / E[1]) * (1 - Math.max(0, hurt - 0.5)), 0, 6) : 0;
    s.fast = fin(S.topMs, 20) / 0.514444; s.draft = S.draft || 0.5; s.trim = fin(car._trim, 0) * 180 / PI; s.heel = fin(car._roll, 0) * 180 / PI;
    B.dT = (B.dT || 0) - dt; if (B.dT <= 0) { B.dT = 0.25; s.depth = car.pos ? depthAt(car.pos.x, car.pos.z) : 0; if (B.on) { B.trace.push(s.depth); if (B.trace.length > 160) B.trace.shift(); } }
    s.shoal = s.on && s.depth < s.draft + 1.2;
    s.clock = CBZ.clock && CBZ.clock.text ? CBZ.clock.text() : "";
    return s;
  }
  // the hours an engine had on it before he met it: the same for the same boat, always
  function hoursOf(car) { if (car._engH == null) { const p = car.pos || { x: 0, z: 0 }; car._engH = 40 + Math.round((CBZ.hash01 ? CBZ.hash01(Math.round(p.x), Math.round(p.z), 0xb0a7) : 0.3) * 1900); } return car._engH; }

  /* ============================================================
     2. THE PAGES. Each is painted to the shape of its pane.
     ============================================================ */
  function tape(x, W, h, s) {                  // the compass across the top
    x.fillStyle = "#081319"; x.fillRect(0, 0, W, h); const px = W / 90, big = h * 0.36;
    for (let d = Math.ceil((s.hdg - 48) / 5) * 5; d <= s.hdg + 48; d += 5) { const u = W / 2 + (d - s.hdg) * px, m = ((d % 360) + 360) % 360, L = m % 30 === 0; x.fillStyle = L ? C.ink : C.dim; x.fillRect(u - 0.8, h * (L ? 0.66 : 0.78), 1.6, h * (L ? 0.34 : 0.22)); if (L && Math.abs(u - W / 2) > h * 0.9) word(x, m % 90 === 0 ? "NESW"[m / 90] : ("00" + m).slice(-3), u, h * 0.38, big, m % 90 === 0 ? C.cyan : C.dim); }
    x.fillStyle = "#0f2732"; x.fillRect(W / 2 - h * 0.78, 0, h * 1.56, h * 0.74); word(x, ("00" + (Math.round(s.hdg) % 360)).slice(-3) + "\u00b0", W / 2 + h * 0.05, h * 0.39, h * 0.56, C.ink, "center", "700");
    x.fillStyle = C.amber; x.beginPath(); x.moveTo(W / 2, h); x.lineTo(W / 2 - h * 0.13, h * 0.78); x.lineTo(W / 2 + h * 0.13, h * 0.78); x.fill();
  }
  function cell(x, r, label, val, unit, col, k) {
    x.strokeStyle = C.line; x.lineWidth = 1.5; x.strokeRect(r[0] + 0.75, r[1] + 0.75, r[2] - 1.5, r[3] - 1.5);
    const h = r[3], ls = clamp(h * 0.17, 9, 22), room = r[2] - 14; let vs = Math.min(h * (k || 0.52), 150); x.font = "700 " + vs + "px " + SANS;
    let us = unit ? clamp(vs * 0.36, 9, 26) : 0, w = x.measureText(val).width, uw = 0; if (unit) { x.font = "600 " + us + "px " + SANS; uw = x.measureText(unit).width + 6; } const k1 = Math.min(1, room / (w + uw)); vs *= k1; us *= k1; w *= k1; uw *= k1;
    word(x, label, r[0] + 8, r[1] + ls * 0.85, ls, C.dim, "left"); const x0 = r[0] + r[2] / 2 - (w + uw) / 2, y = r[1] + h * 0.60; word(x, val, x0, y, vs, col || C.ink, "left", "700"); if (unit) word(x, unit, x0 + w + 6, y + vs * 0.22, us, C.dim, "left");
  }
  const feet = (m) => { const f = m * FT; return f < 20 ? f.toFixed(1) : String(Math.round(f)); };
  const V = {
    speed: (s) => ["SPEED", s.kn < 9.95 ? s.kn.toFixed(1) : String(Math.round(s.kn)), "KN", s.astern ? C.amber : C.ink],
    depth: (s) => ["DEPTH", s.depth > 0.05 ? feet(s.depth) : "---", "FT", s.shoal ? C.red : C.ink],
    rpm: (s) => ["ENGINE", s.run ? String(Math.round(s.rpm / (s.red > 500 ? 50 : 1)) * (s.red > 500 ? 50 : 1)) : "STOP", s.run ? "RPM" : "", s.run ? C.ink : C.amber],
    fuel: (s) => ["FUEL", s.fuel == null ? "--" : String(Math.round(s.fuel * 100)), "%", s.low ? C.red : C.green],
    time: (s) => { const t = s.clock.split(" "); return ["TIME", t[0], t[1] || "", C.ink]; },
  };
  const put = (x, r, k, s, z) => { const a = V[k](s); cell(x, r, a[0], a[1], a[2], a[3], z); };
  function helm(x, W, H, s) {
    const a = W / H, t = H * (a > 2 ? 0.27 : 0.2); tape(x, W, t, s);
    if (a > 2) { const y = t, h = H - t; put(x, [0, y, W * 0.27, h], "speed", s, 0.72); put(x, [W * 0.27, y, W * 0.19, h], "depth", s); put(x, [W * 0.46, y, W * 0.20, h], "rpm", s); put(x, [W * 0.66, y, W * 0.15, h], "fuel", s); put(x, [W * 0.81, y, W * 0.19, h], "time", s); return; }
    const h1 = (H - t) * 0.56, h2 = H - t - h1; put(x, [0, t, W * 0.56, h1], "speed", s, 0.68); put(x, [W * 0.56, t, W * 0.44, h1], "depth", s); put(x, [0, t + h1, W * 0.37, h2], "rpm", s); put(x, [W * 0.37, t + h1, W * 0.27, h2], "fuel", s); put(x, [W * 0.64, t + h1, W * 0.36, h2], "time", s);
  }
  function others(car, r) { const o = [], L = CBZ.cityCars || []; for (const c of L) { if (c === car || !c || !c.pos || c.dead || !(CBZ.isMarineHull && CBZ.isMarineHull(c))) continue; const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z; if (dx * dx + dz * dz < r * r) o.push(c); } return o; }
  function chart(x, W, H, s, B) {
    const car = B.car, p = car.pos, bar = clamp(H * 0.15, 20, 40), h = H - bar, cx = W / 2, cy = h * 0.66, R = s.kn > 22 ? 620 : s.kn > 9 ? 430 : 300, sc = W / 2 / R, big = (car._hullSpec && car._hullSpec.loa > 60) ? 2.2 : 1;
    const k = sc / big, RR = R * big, yaw = (car.heading || 0) + PI, cs = Math.cos(yaw), sn = Math.sin(yaw), at = (wx, wz) => { const dx = wx - p.x, dz = wz - p.z; return [cx + (dx * cs - dz * sn) * k, cy + (dx * sn + dz * cs) * k]; };
    x.save(); x.beginPath(); x.rect(0, 0, W, h); x.clip(); x.fillStyle = CBZ.cityMapPaint ? CBZ.cityMapPaint.SEA : C.water; x.fillRect(0, 0, W, h);
    if (CBZ.cityMapPaint) CBZ.cityMapPaint(x, { x: p.x, z: p.z, yaw: yaw, R: RR * 1.25, sc: k, cx: cx, cy: cy });
    const g = RR / 5.2, gx = Math.round(p.x / g), gz = Math.round(p.z / g), fs = clamp(H * 0.055, 9, 15);
    for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) { const wx = (gx + i) * g + ((gz + j) & 1 ? g / 2 : 0), wz = (gz + j) * g, q = at(wx, wz); if (q[0] < 6 || q[0] > W - 6 || q[1] < 6 || q[1] > h - 6 || Math.hypot(q[0] - cx, q[1] - cy) < 26) continue; const d = depthAt(wx, wz); if (d > 0.4) word(x, String(Math.round(d * FT)), q[0], q[1], fs, d < s.draft + 1.2 ? C.red : "rgba(160,205,220,.62)"); }
    { const q = CBZ.nearestBoatFuel && CBZ.nearestBoatFuel(car, p.x, p.z, RR * 1.6); if (q) { const u = at(q.x, q.z); x.fillStyle = s.low ? C.red : "#3f8f5c"; x.fillRect(u[0] - 8, u[1] - 8, 16, 16); word(x, "F", u[0], u[1] + 1, 13, "#fff", "center", "700"); } }
    x.strokeStyle = "rgba(255,180,60,.8)"; x.lineWidth = 1.5; x.setLineDash([7, 5]); x.beginPath(); x.moveTo(cx, cy - 12); x.lineTo(cx, 0); x.stroke(); x.setLineDash([]);
    for (const c of others(car, RR * 1.6)) { const q = at(c.pos.x, c.pos.z), a = (car.heading || 0) - (c.heading || 0); x.save(); x.translate(q[0], q[1]); x.rotate(a); x.beginPath(); x.moveTo(0, -9); x.lineTo(5.5, 7); x.lineTo(-5.5, 7); x.closePath(); x.strokeStyle = C.green; x.lineWidth = 2; x.stroke(); x.restore(); }
    x.beginPath(); x.moveTo(cx, cy - 15); x.quadraticCurveTo(cx + 8, cy - 3, cx + 7, cy + 11); x.lineTo(cx - 7, cy + 11); x.quadraticCurveTo(cx - 8, cy - 3, cx, cy - 15); x.fillStyle = "#fff"; x.fill(); x.strokeStyle = "#0a1014"; x.lineWidth = 2; x.stroke();
    { const nx = W - 22, ny = 22, a = -yaw + PI, r = 14; x.beginPath(); x.arc(nx, ny, 17, 0, 7); x.fillStyle = "rgba(4,9,13,.72)"; x.fill(); x.save(); x.translate(nx, ny); x.rotate((car.heading || 0) + PI); word(x, "N", 0, -r * 0.55, 14, C.red, "center", "700"); x.restore(); }
    x.restore(); x.fillStyle = C.bg; x.fillRect(0, h, W, bar); const y = h + bar / 2 + 1, f = bar * 0.56;
    word(x, s.kn.toFixed(1) + " KN", 10, y, f, C.ink, "left", "700"); if (W > 300) word(x, (s.depth > 0.05 ? feet(s.depth) : "---") + " FT", W * 0.5, y, f, s.shoal ? C.red : C.cyan, "center", "700"); word(x, s.clock, W - 10, y, f, C.ink, "right", "700");
  }
  function gauge(x, cx, cy, r, f, label, val, col, redAt) {
    const a0 = PI * 0.75, a1 = PI * 2.25, q = a0 + (a1 - a0) * clamp(f, 0, 1); x.lineCap = "butt"; x.lineWidth = r * 0.17; x.strokeStyle = "#13262f"; x.beginPath(); x.arc(cx, cy, r, a0, a1); x.stroke();
    if (redAt != null) { x.strokeStyle = "rgba(255,90,72,.5)"; x.beginPath(); x.arc(cx, cy, r, a0 + (a1 - a0) * redAt, a1); x.stroke(); }
    if (f > 0.004) { x.strokeStyle = col; x.beginPath(); x.arc(cx, cy, r, a0, q); x.stroke(); } x.strokeStyle = C.ink; x.lineWidth = Math.max(2, r * 0.06); x.beginPath(); x.moveTo(cx + Math.cos(q) * r * 0.62, cy + Math.sin(q) * r * 0.62); x.lineTo(cx + Math.cos(q) * r * 1.12, cy + Math.sin(q) * r * 1.12); x.stroke();
    word(x, val, cx, cy + r * 0.04, r * 0.52, C.ink, "center", "700"); word(x, label, cx, cy + r * 0.80, clamp(r * 0.26, 9, 20), C.dim);
  }
  function sounder(x, X, Y, W, H, s, B) {       // the bottom she has run over
    x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.fillStyle = "#06202c"; x.fillRect(X, Y, W, H); const T = B.trace, n = 160; let m = 6; for (const d of T) m = Math.max(m, d * 1.25);
    x.beginPath(); x.moveTo(X + W, Y + H); for (let i = 0; i < T.length; i++) x.lineTo(X + W - i / (n - 1) * W, Y + T[T.length - 1 - i] / m * H); x.lineTo(X + W - (T.length - 1) / (n - 1) * W, Y + H); x.closePath(); x.fillStyle = "#6a4c26"; x.fill(); x.strokeStyle = C.amber; x.lineWidth = 2; x.stroke();
    x.strokeStyle = C.line; x.strokeRect(X, Y, W, H); word(x, (s.depth > 0.05 ? feet(s.depth) : "---") + " FT", X + 8, Y + clamp(H * 0.13, 12, 24), clamp(H * 0.19, 12, 34), s.shoal ? C.red : C.ink, "left", "700"); x.restore();
  }
  function engine(x, W, H, s, B) {
    const a = W / H, r = Math.min(H * 0.36, W * (a > 1.9 ? 0.13 : 0.19)), y = H * 0.44, step = r * 2.55, x0 = r * 1.3 + 4, warm = s.temp > 98;
    gauge(x, x0, y, r, s.rpm / s.red, "RPM", s.run ? String(Math.round(s.rpm / (s.red > 500 ? 10 : 1)) * (s.red > 500 ? 10 : 1)) : "0", C.cyan, 0.92);
    gauge(x, x0 + step, y, r, s.fuel || 0, "FUEL", s.fuel == null ? "--" : Math.round(s.fuel * 100) + "%", s.low ? C.red : C.green);
    if (a > 1.9) gauge(x, x0 + step * 2, y, r, (s.temp - 20) / 100, "COOLANT", Math.round(s.temp * 1.8 + 32) + "\u00b0", warm ? C.red : C.cyan, 0.8);
    const w0 = a > 1.9 ? x0 + step * 2 + r * 1.35 : x0 + step + r * 1.35, by = H * 0.86; if (W - w0 > 60) sounder(x, w0, 6, W - w0 - 6, H * 0.74, s, B);
    const f = clamp(H * 0.09, 10, 22); word(x, "OIL " + (s.oil * 14.5).toFixed(0) + " PSI", 10, by, f, s.run && s.oil < 1 ? C.red : C.ink, "left"); word(x, Math.floor(s.hours).toLocaleString("en-US") + " H", W * 0.44, by, f, C.dim); word(x, s.clock, W - 10, by, f, C.ink, "right");
  }
  function radar(x, W, H, s, B) {
    const car = B.car, p = car.pos, r = H * 0.47, cx = W * (W / H > 1.5 ? 0.5 : 0.5), cy = H / 2, range = car._hullSpec && car._hullSpec.loa > 60 ? 1852 : 926, N = 72, M = 18; B.sweep = ((B.sweep || 0) + 9) % N; B.land = B.land || [];
    for (let i = 0; i < 9; i++) { const k = (B.sweep + i) % N, a = k / N * 2 * PI, row = []; for (let j = 1; j <= M; j++) { const d = j / M * range; row.push(depthAt(p.x + Math.sin((car.heading || 0) - a) * d, p.z + Math.cos((car.heading || 0) - a) * d) <= 0.05); } B.land[k] = row; }
    x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = "#04140f"; x.fill(); const da = 2 * PI / N;
    for (let k = 0; k < N; k++) { const row = B.land[k]; if (!row) continue; const age = ((B.sweep + 9 - k) % N + N) % N / N; for (let j = 0; j < M; j++) if (row[j] && (j === 0 || !row[j - 1] || j % 3 === 0)) { x.fillStyle = "rgba(255,186,70," + (0.85 - 0.45 * age).toFixed(2) + ")"; const a = k * da - PI / 2; x.beginPath(); x.arc(cx, cy, r * (j + 1.45) / M, a, a + da); x.arc(cx, cy, r * (j + 0.8) / M, a + da, a, true); x.fill(); } }
    x.strokeStyle = "rgba(90,220,160,.28)"; x.lineWidth = 1; for (let i = 1; i <= 3; i++) { x.beginPath(); x.arc(cx, cy, r * i / 3, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx, cy - r); x.strokeStyle = "rgba(230,255,240,.7)"; x.stroke();
    const list = others(car, range); for (const c of list) { const dx = c.pos.x - p.x, dz = c.pos.z - p.z, h = car.heading || 0, f = dx * Math.sin(h) + dz * Math.cos(h), st = -(dx * Math.cos(h) - dz * Math.sin(h)), u = cx + st / range * r, v = cy - f / range * r; x.fillStyle = "#8dffb8"; x.beginPath(); x.arc(u, v, clamp(H * 0.017, 2, 5), 0, 7); x.fill(); }
    const a = (B.sweep + 9) * da - PI / 2; x.strokeStyle = "#6dffab"; x.lineWidth = 2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); x.stroke();
    const f = clamp(H * 0.075, 10, 18), X = 10; word(x, (range / NM).toFixed(range < NM ? 1 : 0) + " NM", X, f, f, C.green, "left", "700"); word(x, "H UP", X, H - f, f, C.dim, "left"); word(x, list.length + (list.length === 1 ? " TARGET" : " TARGETS"), W - 10, f, f, C.green, "right"); word(x, s.clock, W - 10, H - f, f, C.ink, "right");
  }
  function combo(x, W, H, s, B) { const w = Math.round(W * 0.58); x.save(); chart(x, w, H, s, B); x.restore(); x.save(); x.translate(w, 0); const v = W - w, h = H / 4; put(x, [0, 0, v, h * 1.25], "speed", s, 0.6); put(x, [0, h * 1.25, v, h * 0.95], "depth", s); put(x, [0, h * 2.2, v, h * 0.9], "rpm", s); put(x, [0, h * 3.1, v, h * 0.9], "fuel", s); x.restore(); }
  function lcd(x, W, H, s) {                    // a jet ski's one little window
    x.fillStyle = "#b9c6b0"; x.fillRect(0, 0, W, H); const on = "#0e1510", off = "rgba(20,30,20,.07)", D = CBZ.carDash, t = s.clock.split(" ");
    if (D && D.seg) { D.seg(x, String(Math.round(s.kn)), W * 0.40, H * 0.14, H * 0.58, on, off); D.seg(x, t[0], W * 0.95, H * 0.16, H * 0.27, on, off); } word(x, "KNOTS", W * 0.40, H * 0.86, H * 0.12, on, "right"); word(x, t[1] || "", W * 0.95, H * 0.54, H * 0.10, on, "right");
    word(x, "FUEL", W * 0.52, H * 0.70, H * 0.12, on, "left"); word(x, "RPM", W * 0.52, H * 0.88, H * 0.12, on, "left"); for (let i = 0; i < 10; i++) { x.fillStyle = i < Math.ceil((s.fuel || 0) * 10) ? on : off; x.fillRect(W * 0.66 + i * W * 0.029, H * 0.64, W * 0.022, H * 0.11); x.fillStyle = i < Math.round(s.rpm / s.red * 10) ? on : off; x.fillRect(W * 0.66 + i * W * 0.029, H * 0.82, W * 0.022, H * 0.11); }
  }
  // a round one under its glass: cream, black figures, a red hand
  const ROUND = {
    rpm: (s) => s.red > 500 ? [s.rpm / 1000, Math.ceil(s.red / 1000), s.red > 5000 ? 1 : 0.5, "RPM x1000", s.red / 1000] : [s.rpm, 120, 20, "RPM", s.red],
    speed: (s) => [s.kn, s.fast > 45 ? 80 : 50, 10, "KNOTS"], fuel: (s) => [fin(s.fuel, 0) * 4, 4, 1, "FUEL", -0.5, ["E", "", "1/2", "", "F"]], temp: (s) => [s.temp * 1.8 + 32, 260, 40, "\u00b0F", 215, null, 60],
  };
  function dial(x, W, H, s, B, kind) {
    const D = ROUND[kind](s), lo = D[6] || 0, max = D[1], R = W / 2, a0 = PI * 0.75, sw = PI * 1.5, ang = (v) => a0 + sw * clamp((v - lo) / (max - lo), 0, 1.02); x.clearRect(0, 0, W, H); x.fillStyle = "#eceae0"; x.beginPath(); x.arc(R, R, R, 0, 7); x.fill();
    if (D[4] > 0) { x.strokeStyle = "#c8281c"; x.lineWidth = R * 0.08; x.beginPath(); x.arc(R, R, R * 0.88, ang(D[4]), a0 + sw); x.stroke(); }
    for (let i = 0, v = lo; v <= max + 1e-6; v += D[2] / 2, i++) { const a = ang(v), big = i % 2 === 0, c = Math.cos(a), q = Math.sin(a); x.strokeStyle = "#16181a"; x.lineWidth = big ? R * 0.045 : R * 0.022; x.beginPath(); x.moveTo(R + c * R * 0.92, R + q * R * 0.92); x.lineTo(R + c * R * (big ? 0.76 : 0.82), R + q * R * (big ? 0.76 : 0.82)); x.stroke(); if (big) word(x, D[5] ? D[5][i / 2] : String(+v.toFixed(1)), R + c * R * 0.56, R + q * R * 0.56, R * 0.22, "#16181a", "center", "700"); }
    word(x, D[3], R, R * 1.72, R * 0.17, "#16181a"); const a = ang(D[0]); x.strokeStyle = "#c8281c"; x.lineWidth = R * 0.06; x.lineCap = "round"; x.beginPath(); x.moveTo(R - Math.cos(a) * R * 0.16, R - Math.sin(a) * R * 0.16); x.lineTo(R + Math.cos(a) * R * 0.78, R + Math.sin(a) * R * 0.78); x.stroke(); x.fillStyle = "#16181a"; x.beginPath(); x.arc(R, R, R * 0.1, 0, 7); x.fill();
  }
  const PAGES = { helm: [helm, 0.2], chart: [chart, 0.4], engine: [engine, 0.25], radar: [radar, 0.12], combo: [combo, 0.3], lcd: [lcd, 0.2], dial: [dial, 0.09] };
  // which pane says what: the one before him the helm, then chart, engine and radar outward, and over again on a wide bridge
  function deal(P) {
    if (P.length === 1) return [P[0].w < 0.16 ? "lcd" : P[0].w / P[0].h > 1.3 && P[0].w >= 0.28 ? "combo" : "helm"];
    if (P.length === 2) return ["helm", "chart"]; return P.map((q, i) => ["helm", "chart", "radar", "engine", "chart", "radar", "helm"][i % 7]);
  }

  /* ============================================================
     3. THE GLASS, on the boat he is at
     ============================================================ */
  let B = null;
  function hold(car) { let r = null; car.group && car.group.traverse((o) => { if (!r && o.userData && o.userData.helmGlass) r = o; }); return r; }
  function mount(car) {
    const root = hold(car); if (!root) return null; const S = CBZ.marineHulls.specFor(car), e = S && S.helm; if (!e) return null;
    const P = root.userData.helmGlass.map(function (q) { const n = [-Math.sin(q.yaw), -Math.cos(q.yaw)], d = [e.x - q.x, e.y - q.y, e.z - q.z], L = Math.hypot(d[0], d[1], d[2]); return { q: q, L: L, ok: L < 5.4 && Math.abs(d[1]) < 1.6 && (n[0] * d[0] + n[1] * d[2]) / L > 0.15 }; }).filter((o) => o.ok).sort((a, b) => a.L - b.L || b.q.x - a.q.x).slice(0, phone() ? 3 : 6);
    const b = { car: car, root: root, panes: [], wheels: [], cards: [], turn: 0, trace: [], on: false, was: null, s: { rpm: 0, depth: 0, clock: "" }, g: new THREE.Group() }; b.g.name = "helm_live"; root.add(b.g);
    const deck = deal(P.map((o) => o.q));
    P.forEach(function (o, i) {
      const q = o.q, page = deck[i], W = page === "lcd" ? 256 : phone() ? 384 : 512, H = Math.max(64, Math.round(W * q.h / q.w)), cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const t = new THREE.CanvasTexture(cv); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.Mesh(new THREE.PlaneGeometry(q.w, q.h), new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.95 }));
      m.rotation.set(-(q.pitch || 0), PI + q.yaw, 0, "YXZ"); m.position.set(0, 0, 0.0215).applyEuler(m.rotation); m.position.x += q.x; m.position.y += q.y; m.position.z += q.z; m.castShadow = false; m.userData.noSeal = true; b.g.add(m); b.panes.push({ page: page, x: cv.getContext("2d"), W: W, H: H, t: t, m: m, due: i * 0.05 });
    });
    // the round ones he can read from here
    for (const q of root.userData.helmDials || []) {
      if (Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) > 2.2) continue; const W = phone() ? 96 : 160, cv = document.createElement("canvas"); cv.width = cv.height = W; const t = new THREE.CanvasTexture(cv), m = new THREE.Mesh(new THREE.CircleGeometry(q.r * 0.955, 28), new THREE.MeshLambertMaterial({ color: 0x777777, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.4 }));
      m.rotation.set(-q.pitch, PI + q.yaw, 0, "YXZ"); m.position.set(0, 0, 0.0062).applyEuler(m.rotation); m.position.x += q.x; m.position.y += q.y; m.position.z += q.z; m.castShadow = false; m.userData.noSeal = true; b.g.add(m); b.panes.push({ page: "dial", kind: q.kind, x: cv.getContext("2d"), W: W, H: W, t: t, m: m, due: 0.02 * b.panes.length, round: true });
    }
    root.traverse((o) => { if (o.name === "helm_wheel") { o.matrixAutoUpdate = true; b.wheels.push(o); } });
    for (const c of root.userData.helmCards || []) b.cards.push(cardOf(c, b.g));
    return b;
  }
  // a compass in its dome: the card stands still in the world and the boat turns round it
  let cardTex = null;
  function cardOf(c, g) {
    if (!cardTex) { const cv = document.createElement("canvas"); cv.width = cv.height = 256; const x = cv.getContext("2d"); x.fillStyle = "#0b0f12"; x.fillRect(0, 0, 256, 256); x.translate(128, 128); for (let d = 0; d < 360; d += 10) { x.save(); x.rotate(d * PI / 180); x.fillStyle = "#f3f1e6"; x.fillRect(-1.5, -122, 3, d % 30 ? 10 : 18); if (d % 90 === 0) word(x, "NESW"[d / 90], 0, -82, 38, d ? "#f3f1e6" : "#ff5a48", "center", "700"); else if (d % 30 === 0) word(x, String(d), 0, -86, 21, "#f3f1e6"); x.restore(); } cardTex = new THREE.CanvasTexture(cv); }
    const h = new THREE.Group(), m = new THREE.Mesh(new THREE.CircleGeometry(c.r, 28).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ map: cardTex, emissive: 0x303030, emissiveMap: cardTex })); h.position.set(c.x, c.y, c.z); h.rotation.x = -(c.tilt || 0); h.add(m); g.add(h); return m;
  }
  function unmount() { if (!B) return; for (const w of B.wheels) w.rotation.y = 0; B.g.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material.emissiveMap && o.material.emissiveMap !== cardTex) o.material.emissiveMap.dispose(); o.material.dispose(); } }); if (B.g.parent) B.g.parent.remove(B.g); B = null; }

  if (CBZ.onUpdate) CBZ.onUpdate(41.3, function (dt) {
    const P = CBZ.player, v = P && P.driving && P._vehicle, car = v && CBZ.isMarineHull && CBZ.isMarineHull(v) ? v : null;
    if (car && (!B || B.car !== car)) { unmount(); B = mount(car); if (!B) return; }
    if (!B) return;
    // she stays alive while he walks her decks, and goes dark when he has left her
    const c = B.car, d = P && P.pos && c.pos ? Math.hypot(P.pos.x - c.pos.x, P.pos.z - c.pos.z) : 1e9, reach = 14 + ((c._hullSpec && c._hullSpec.loa) || 8) * 0.6;
    if (c.dead || !c.group || !c.group.parent || !B.g.parent || d > reach || (v && v !== c)) { unmount(); return; }
    B.on = !(c._stab && (c._stab.flooded || c._stab.capsized)); const s = read(B, dt);
    const want = fin(c._steerInput, 0) * ((c._hullSpec && c._hullSpec.loa) > 30 ? 2.6 : 1.7); B.turn += (want - B.turn) * (1 - Math.exp(-dt * 7)); for (const w of B.wheels) w.rotation.y = -B.turn;
    for (const m of B.cards) m.rotation.y = -(c.heading || 0); const lum = 0.95 - 0.35 * (CBZ.nightAmount || 0); for (const p of B.panes) p.m.material.emissiveIntensity = p.round ? 0.42 - 0.2 * (CBZ.nightAmount || 0) : lum;      // (turned down after dark: he has to see the water too)
    let done = false; for (const p of B.panes) { p.due -= dt; if (done || p.due > 0) continue; const pg = PAGES[p.page]; p.due = pg[1]; done = true; p.x.setTransform(1, 0, 0, 1, 0, 0); p.x.fillStyle = C.bg; p.x.fillRect(0, 0, p.W, p.H); if (B.on || p.round) pg[0](p.x, p.W, p.H, s, B, p.kind); p.t.needsUpdate = true; }
  });

  /* ============================================================
     4. THE PAPER CHART: the water round a place, as it is, on a chart table
     (city/captain.js). Soundings in feet, the coast from the sea bed, the
     roads and houses the city's map has.
     ============================================================ */
  function paper(x, W, H, at) {
    const R = at.R || 900, sc = W / 2 / R, cx = W / 2, cy = H / 2, st = Math.max(3, Math.round(W / 170));
    x.fillStyle = "#e9e2cc"; x.fillRect(0, 0, W, H);
    for (let i = 0; i < W; i += st) for (let j = 0; j < H; j += st) { const d = depthAt(at.x + (i + st / 2 - cx) / sc, at.z + (j + st / 2 - cy) / sc); x.fillStyle = d <= 0.05 ? "#e3d29b" : d < 3 ? "#9cc6d6" : d < 8 ? "#c3dde2" : "#eef0e6"; x.fillRect(i, j, st, st); }
    const f = W / 42; for (let i = 1; i < 12; i++) for (let j = 1; j < 9; j++) { const u = (i + (j & 1) * 0.5) * W / 12, v = j * H / 9, d = depthAt(at.x + (u - cx) / sc, at.z + (v - cy) / sc); if (d > 0.4 && u < W - 12) word(x, String(Math.round(d * FT)), u, v, f, "#2f4654", "center", "500"); }
    x.strokeStyle = "rgba(47,70,84,.35)"; x.lineWidth = 1; const g = R > 1500 ? 1000 : 500; for (let a = Math.ceil((at.x - R) / g) * g; a < at.x + R; a += g) { const u = cx + (a - at.x) * sc; x.beginPath(); x.moveTo(u, 0); x.lineTo(u, H); x.stroke(); } for (let a = Math.ceil((at.z - R) / g) * g; a < at.z + R; a += g) { const v = cy + (a - at.z) * sc; x.beginPath(); x.moveTo(0, v); x.lineTo(W, v); x.stroke(); }
    x.save(); x.translate(W * 0.9, H * 0.16); x.strokeStyle = "#8a2f4a"; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, W * 0.055, 0, 7); x.stroke(); x.beginPath(); x.moveTo(0, -W * 0.075); x.lineTo(W * 0.012, 0); x.lineTo(-W * 0.012, 0); x.closePath(); x.fillStyle = "#8a2f4a"; x.fill(); word(x, "N", 0, -W * 0.088, W * 0.026, "#8a2f4a", "center", "700"); x.restore();
    x.strokeStyle = "#2f4654"; x.lineWidth = 2; x.strokeRect(5, 5, W - 10, H - 10); x.fillStyle = "rgba(238,232,212,.92)"; x.fillRect(W * 0.03, H * 0.045, W * 0.36, H * 0.13); word(x, at.title || "GANG CITY", W * 0.045, H * 0.085, W * 0.028, "#2f4654", "left", "700"); word(x, "Soundings in feet", W * 0.045, H * 0.14, W * 0.019, "#2f4654", "left", "500");
  }

  CBZ.waterDash = {
    paper: paper, live: () => B, pages: PAGES,
    audit: () => ({ live: !!B, on: !!B && B.on, panes: B ? B.panes.map((p) => p.page) : [], wheels: B ? B.wheels.length : 0 }),
  };
})();
