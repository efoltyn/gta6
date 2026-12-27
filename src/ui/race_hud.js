/* ============================================================
   ui/race_hud.js: CBZ.raceHud, WHAT EVERY RACE SHOWS WHILE IT RUNS.
   Stock cars, street sprints, horses, dogs: one display, nothing outside a race.

     start({ id, title, laps, me, racers, track, digits, unit })
        racers  [{ key, label, color, num, face }]   face: a canvas, null, or what face(spec) returns
        track   { pts:[[x,z]..], closed, start:[x,z], finish:[x,z], chute:[[x,z]..] }   in the order they are run;
                finish: where the chequered line is (start on a closed track, the last point on an open one)
                chute: only when this race starts down it: from the gate to where it joins
        digits  decimals of the clock, 2 or 3 (3)       unit "m" | "furlong", for a race of one lap (m)
     update({ time, lap, left, place, last, best, ahead, behind, note, tone, racers:{ key:{x,z,heading,place,out} } })
        every frame; place 0: not shown (yet). heading: forward is (cos h, sin h) in x, z. left: metres to go, shown when there is one lap.
        ahead, behind: the gap to that racer, seconds or words ("12 m")
        laps: how many there are now (a race can be made longer)
     radio(who, text, urgent)   what came over the radio, till radio(null). who: "spotter" | "chief"
     lights(n, green)   n of five red lamps, then green      say(text, tone, seconds)   one word across the road
     finish({ place, time, rows:[{ key, place, label, time, best, you }], note, hold })
        the place, then the table. Call again as others come home. hold: seconds the table stays (9), 0 till stop()
     stop()   on() -> the id of the race that shows, or false
     face(spec, id)   a head out of the game's own photo booth (city/mugshot.js). Taken in the background, one after
        the other, so ask before the race; id: kept under that name for the next one
   Looks: css/race_hud.css
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const INK = "#0b0e13", FONT = "Oswald, 'Arial Narrow', sans-serif", FURLONG = 201.168;
  const MEDAL = {      // the numeral's face from top to foot, and the side of it
    1: ["#fff4b8", "#ffc62e", "#ef8a00", "#6a3b00"], 2: ["#ffffff", "#ccd6e2", "#8493a6", "#333e4b"], 3: ["#ffdcb6", "#e28d49", "#9a4715", "#47200a"],
    0: ["#ffffff", "#f3f6fa", "#b9c4d2", "#26303c"],
  };
  let ui = null, R = null;

  // ---------------------------------------------------------------- words
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const pad2 = (n) => (n < 10 ? "0" : "") + n;
  function ordinal(n) { const t = n % 100; return t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"; }
  function clock(t, digits) {
    if (typeof t === "string") return t;
    if (!(t >= 0) || !isFinite(t)) return "";
    const k = Math.pow(10, digits), all = Math.floor(t * k + 1e-6), s = Math.floor(all / k);
    return Math.floor(s / 60) + ":" + pad2(s % 60) + "." + String(all % k).padStart(digits, "0");
  }
  function toGo(m, unit) {
    m = Math.max(0, m);
    if (unit !== "furlong") return ["TO GO", (m > 100 ? Math.ceil(m / 10) * 10 : Math.ceil(m)) + " m"];
    const f = Math.ceil(m / FURLONG - 1e-6);
    return f > 1 ? ["TO GO", f + " furlongs"] : ["", "Final furlong"];
  }

  // ---------------------------------------------------------------- pictures
  const ratio = () => Math.min(3, window.devicePixelRatio || 1);
  function sheet(c, w, h) {
    const k = ratio(); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k);
    c.style.width = w + "px"; c.style.height = h + "px";
    const x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0); return x;
  }
  const round = (x, cx, cy, r) => { x.beginPath(); x.arc(cx, cy, Math.max(0, r), 0, 6.2832); };
  const css = (c) => (typeof c === "number" ? "#" + c.toString(16).padStart(6, "0") : c || "#8a94a3");
  function dark(css) {
    const h = /^#(..)(..)(..)$/.exec(css) || [0, "88", "88", "88"], v = (i) => parseInt(h[i], 16);
    return v(1) * 0.3 + v(2) * 0.59 + v(3) * 0.11 < 150;
  }

  /* THE PLACE: a race number, painted: its own depth, a dark edge, a face that catches the light. */
  function paintPlace(c, n, of, h) {
    const M = MEDAL[n] || MEDAL[0], big = String(n), th = ordinal(n), x0 = c.getContext("2d");
    const font = (px, w) => (w || 700) + " " + px + "px " + FONT, px = h * 0.94, small = h * 0.36, edge = h * 0.1;
    x0.font = font(px); const w1 = x0.measureText(big).width; x0.font = font(small); let w2 = x0.measureText(th).width; x0.font = font(h * 0.25); w2 = Math.max(w2, x0.measureText("/" + of).width);
    const slant = 0.15, left = edge, foot = h * 0.9, x = sheet(c, Math.ceil(left + w1 + w2 + h * 0.26), Math.ceil(h * 1.08));
    x.transform(1, 0, -slant, 1, slant * h * 0.9, 0); x.lineJoin = "round"; x.textBaseline = "alphabetic";
    const word = (t, tx, ty, size, stroke, top) => {
      x.font = font(size);
      x.save(); x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = h * 0.09 * ratio(); x.shadowOffsetY = h * 0.05 * ratio();
      x.lineWidth = stroke; x.strokeStyle = INK; x.strokeText(t, tx, ty); x.restore();
      for (let d = Math.round(stroke * 0.55); d >= 0; d--) { x.strokeStyle = d ? M[3] : INK; x.strokeText(t, tx + d * 0.55, ty + d); }
      const g = x.createLinearGradient(0, ty - size * 0.8, 0, ty); g.addColorStop(0, M[0]); g.addColorStop(0.5, M[1]); g.addColorStop(1, M[2]);
      x.fillStyle = g; x.fillText(t, tx, ty);
      if (top) { x.save(); x.beginPath(); x.rect(tx - h, ty - size, h * 4, size * 0.44); x.clip(); x.fillStyle = "rgba(255,255,255,.28)"; x.fillText(t, tx, ty); x.restore(); }
    };
    const gap = left + w1 + h * 0.075;
    word(th, gap, foot - h * 0.42, small, edge * 0.7);
    if (of) { x.font = font(h * 0.25, 600); x.lineWidth = edge * 0.55; x.strokeStyle = INK; x.strokeText("/" + of, gap, foot); x.fillStyle = "#dfe6ee"; x.fillText("/" + of, gap, foot); }
    word(big, left, foot, px, edge, true);
  }

  /* A RACER AS A ROUND PICTURE: the head in a ring of the car's or the silks' colour, with the number on its cloth;
     no head, then the number alone on that colour. */
  function disc(r, d, mine) {
    const c = document.createElement("canvas"), x = sheet(c, d, d), m = d / 2, ring = mine ? d * 0.085 : Math.max(1.5, d * 0.075), f = r.pic;
    const col = css(r.color), ink = dark(col) ? "#fff" : INK;
    x.fillStyle = "rgba(6,8,12,.85)"; round(x, m, m, m); x.fill();
    x.fillStyle = mine ? "#ffc62e" : f ? col : "#f4f6f9"; round(x, m, m, m - 1); x.fill();
    if (mine) { x.fillStyle = INK; round(x, m, m, m - ring); x.fill(); }
    x.save(); round(x, m, m, m - 1 - ring - (mine ? 0.6 : 0)); x.clip();
    x.fillStyle = !f ? col : r.beast ? "#d5e0ea" : "#5d6b7c"; x.fillRect(0, 0, d, d);
    if (f) { const s = Math.min(f.width, f.height), q = d - 2 - ring; x.imageSmoothingQuality = "high"; x.drawImage(f, (f.width - s) / 2, (f.height - s) / 2, s, s, m - q / 2, m - q / 2 - d * 0.02, q, q); }
    x.restore();
    if (r.num == null && f) return c;
    x.textAlign = "center"; x.textBaseline = "middle";
    const t = String(r.num == null ? (r.label || "?")[0] : r.num);
    if (!f) { x.fillStyle = ink; x.font = "700 " + d * (t.length > 1 ? 0.48 : 0.6) + "px " + FONT; x.fillText(t, m, m + d * 0.035); return c; }
    const h = d * 0.38, w = Math.max(h, d * (0.13 + 0.2 * t.length)), y = d - h;
    x.fillStyle = INK; x.beginPath(); x.roundRect(m - w / 2 - 1, y - 1, w + 2, h + 1, h * 0.3); x.fill();
    x.fillStyle = col; x.beginPath(); x.roundRect(m - w / 2, y, w, h - 0.5, h * 0.25); x.fill();
    x.fillStyle = ink; x.font = "700 " + h * 0.88 + "px " + FONT; x.fillText(t, m, y + h * 0.53);
    return c;
  }
  const FACES = new Map(), ASK = []; let askT = 0;
  /* ON THE MAP a field of horses is no place for faces: a small disc of his cloth's colour with the number on it.
     (Two or three racers have the room, and keep them.) Who is who stands in the running order. */
  function pin(r, d, mine) {
    const c = document.createElement("canvas"), x = sheet(c, d, d), m = d / 2, col = css(r.color), t = String(r.num == null ? (r.label || "?")[0] : r.num);
    x.fillStyle = INK; round(x, m, m, m); x.fill(); x.fillStyle = mine ? "#ffc62e" : dark(col) ? "#fff" : INK; round(x, m, m, m - 1); x.fill();
    x.fillStyle = col; round(x, m, m, m - (mine ? 2.6 : 1.8)); x.fill();
    x.fillStyle = dark(col) ? "#fff" : INK; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 " + d * (t.length > 1 ? 0.52 : 0.68) + "px " + FONT; x.fillText(t, m, m + d * 0.045);
    return c;
  }
  function face(spec, id) {
    if (id && FACES.has(id)) return FACES.get(id);
    const F = { spec, pic: undefined };             // pic: undefined not yet, null never
    if (id) FACES.set(id, F); ASK.push(F); return F;
  }
  function sitting() {
    const F = ASK[0], beast = !!(F.spec && F.spec.beast),            // (an animal's picture is his head already)
      p = CBZ.cityMugshotSoon ? CBZ.cityMugshotSoon(F.spec, beast ? { w: 132, h: 132, clear: true } : { w: 256, h: 256, frame: "bust", clear: true }) : false;
    if (p === null) return;
    ASK.shift(); F.spec = null; F.pic = null; if (!p) return; if (beast) { F.pic = p; F.beast = true; return; }
    F.pic = document.createElement("canvas"); F.pic.width = F.pic.height = 132;      // the head out of the head and shoulders
    F.pic.getContext("2d").drawImage(p, 70, 25, 108, 108, 0, 0, 132, 132);
  }
  // a photograph that has come since: his discs are drawn anew
  function pictures() {
    for (const r of R.racers) if (r.face && r.face.pic) { r.pic = r.face.pic; r.beast = r.face.beast; r.face = r.disc = r.small = null; }
  }

  // ---------------------------------------------------------------- the map
  /* The track turned to fill the box it is given: its long side along the box's long side; standing, the line is crossed
     going up the screen; lying, the line is at the foot. Never mirrored. -> { w, h, put(x, z, out) } */
  function fit(T, W, H, pad) {
    const all = T.pts.concat(T.chute || []);
    const at = (a) => {
      const c = Math.cos(a), s = Math.sin(a); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of all) { const x = p[0] * c - p[1] * s, y = p[0] * s + p[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return { a, c, s, x0, y0, w: x1 - x0, h: y1 - y0 };
    };
    let B = null;
    for (let d = 0; d < 90; d++) { const b = at(d * Math.PI / 180); if (!B || b.w * b.h < B.w * B.h - 1e-6) B = b; }
    const tall = H >= W; if (tall !== B.h >= B.w) B = at(B.a + Math.PI / 2);
    const i = near(T.pts, T.closed && T.finish || T.start || T.pts[0]), p = T.pts[i], q = T.pts[(i + 1) % T.pts.length], dx = q[0] - p[0], dz = q[1] - p[1];
    const wrong = tall ? dx * B.s + dz * B.c > 0 : T.closed ? p[0] * B.s + p[1] * B.c - B.y0 < B.h / 2 : dx * B.c - dz * B.s < 0;
    if (wrong) B = at(B.a + Math.PI);
    const k = Math.min((W - 2 * pad) / Math.max(B.w, 1e-6), (H - 2 * pad) / Math.max(B.h, 1e-6));
    return { w: B.w * k + 2 * pad, h: B.h * k + 2 * pad, k, turn: B.a, put(x, z, o) { o = o || []; o[0] = (x * B.c - z * B.s - B.x0) * k + pad; o[1] = (x * B.s + z * B.c - B.y0) * k + pad; return o; } };
  }
  function near(pts, p) { let b = 0, d = Infinity; pts.forEach((q, i) => { const e = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (e < d) { d = e; b = i; } }); return b; }
  /* THE WAY THEY RUN, in the map's own pixels: how far along it a racer is, and the point so far along. Its closed part
     begins at the point `loop` (after a chute); -1: an open road. */
  function way(P, loop) {
    if (loop >= 0) P = P.concat([P[loop]]);
    const u = [0]; for (let i = 1; i < P.length; i++) u[i] = u[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const len = u[u.length - 1], lap = loop < 0 ? 0 : len - u[loop];
    return {
      len, lap,
      on(x, y) {                                    // -> how far along, and how far off it
        let best = 0, off = Infinity;
        for (let i = 1; i < P.length; i++) {
          const a = P[i - 1], dx = P[i][0] - a[0], dy = P[i][1] - a[1], l = dx * dx + dy * dy, t = l ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l, 0, 1) : 0;
          const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (d < off) { off = d; best = u[i - 1] + (u[i] - u[i - 1]) * t; }
        }
        return [best, off];
      },
      at(s) {
        if (lap && s > len) s -= lap; if (!loop && s < 0) s += lap; s = Math.min(s, len);      // before the gate: behind it, in line
        let i = 1; while (i < P.length - 1 && u[i] < s) i++;
        const t = (s - u[i - 1]) / (u[i] - u[i - 1] || 1), a = P[i - 1], b = P[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      },
    };
  }
  function layMap() {
    const look = getComputedStyle(ui.root), px = (n) => parseFloat(look.getPropertyValue(n)) || 0, T = R.track;
    R.few = R.racers.length < 4; R.size = px(R.few ? "--rh-disc" : "--rh-pin"); const edge = R.size * 0.8, air = R.size * 1.4, F = R.fit = fit(T, px("--rh-mw") + 2 * air, (!document.body.classList.contains("touch") ? Math.min(px("--rh-mh"), innerHeight - 290) : px("--rh-mh")) + 2 * air, edge + air), band = Math.max(6, R.size * 0.36);
    R.pen = sheet(ui.map, F.w, F.h); ui.map.style.margin = -air + "px"; R.ground = document.createElement("canvas");
    const x = sheet(R.ground, F.w, F.h);
    const line = (pts, shut) => { x.beginPath(); pts.forEach((p, i) => { const q = F.put(p[0], p[1]); i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]); }); if (shut) x.closePath(); x.stroke(); };
    x.lineJoin = x.lineCap = "round";
    for (const [w, col] of [[band + 5, "rgba(8,11,16,.62)"], [band, "#eef2f7"]]) { x.lineWidth = w; x.strokeStyle = col; if (T.chute) line(T.chute); line(T.pts, T.closed); }
    const off = (P, at) => P ? Math.hypot(P[near(P, at)][0] - at[0], P[near(P, at)][1] - at[1]) : Infinity, inChute = (at) => off(T.chute, at) < off(T.pts, at);
    const flat = (P) => P.map((p) => F.put(p[0], p[1])), gate = T.chute ? T.chute[0] : T.start, join = T.chute ? near(T.pts, T.chute[T.chute.length - 1]) : -1;
    R.way = join < 0 ? way(flat(T.pts), T.closed ? 0 : -1) : way(flat(T.chute.concat(T.pts.slice(join), T.pts.slice(0, join))), T.chute.length);
    const bar = (at, chequered) => {
      const down = inChute(at), P = down ? T.chute : T.pts, shut = T.closed && !down;
      const i = near(P, at), n = P.length, a = F.put(...P[shut ? (i + n - 1) % n : Math.max(0, i - 1)]), b = F.put(...P[shut ? (i + 1) % n : Math.min(n - 1, i + 1)]), p = F.put(at[0], at[1]);
      x.save(); x.translate(p[0], p[1]); x.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
      const s = Math.max(2, Math.round(band / 3.4)), rows = 5;
      x.fillStyle = INK; x.fillRect(-s - 1, -s * rows / 2 - 1, s * 2 + 2, s * rows + 2);
      if (!chequered) { x.fillStyle = "#fff"; x.fillRect(-s / 2, -s * rows / 2, s, s * rows); }
      else for (let u = 0; u < 2; u++) for (let v = 0; v < rows; v++) { x.fillStyle = (u + v) % 2 ? "#fff" : INK; x.fillRect((u - 1) * s, (v - rows / 2) * s, s, s); }
      x.restore();
    };
    const end = T.finish || (T.closed ? T.start : T.pts[T.pts.length - 1]);
    if (gate && gate !== end) bar(gate, false);
    if (end) bar(end, true);
    for (const r of R.racers) r.disc = null;
  }
  /* A BUNCH STRUNG OUT. Fourteen horses in fifty metres are one spot on a map: whoever would lie on another is moved
     along the way until he stands clear of him, in the true order, you staying exactly where you are. */
  function spread(L, at) {
    const W = R.way, F = R.fit, gap = Math.min(R.few ? 0.7 * R.size : R.size + 1, 0.4 * W.len / L.length), run = [];
    for (const r of L) {
      const p = F.put(at[r.key].x, at[r.key].z), [u, off] = W.on(p[0], p[1]);
      if (off > R.size) { r.p = p; continue; }      // in the pits, off the course: where he is
      run.push({ r, u, d: 0 });
    }
    if (!run.length) return;
    const me = run.find((q) => q.r.key === R.me) || run[run.length >> 1];
    for (const q of run) { q.d = q.u - me.u; if (W.lap && Math.abs(q.d) > W.lap / 2) q.d -= Math.sign(q.d) * W.lap; q.to = q.d; }
    run.sort((a, b) => a.d - b.d || at[b.r.key].place - at[a.r.key].place);
    const m = run.indexOf(me), room = (i) => gap * (i === m ? 1.2 : 1);
    for (let i = m + 1; i < run.length; i++) run[i].to = Math.max(run[i].d, run[i - 1].to + room(i - 1));
    for (let i = m - 1; i >= 0; i--) run[i].to = Math.min(run[i].d, run[i + 1].to - room(i + 1));
    for (const q of run) {                         // two changing places go round each other, one on either side of the line
      const o = q.to - q.d, was = q.r.aside; q.r.aside = was == null || q.r === me.r ? o : was + (o - was) * 0.35;
      const go = q.r === me.r ? 0 : clamp((o - q.r.aside) / R.size * 2.4, -1, 1), s = q.u + q.r.aside; q.r.p = W.at(s); if (Math.abs(go) < 0.05) continue;
      const a = W.at(s - 2), b = W.at(s + 2), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = go * R.size * 0.62 / l; q.r.p[0] += (b[1] - a[1]) * k; q.r.p[1] -= (b[0] - a[0]) * k;
    }
  }
  function drawMap(at) {
    const x = R.pen, F = R.fit; x.clearRect(0, 0, F.w, F.h); x.drawImage(R.ground, 0, 0, F.w, F.h);
    const L = R.racers.filter((r) => at[r.key]).sort((a, b) => (a.key === R.me) - (b.key === R.me) || (at[b.key].place || 99) - (at[a.key].place || 99));
    if (R.track.pts.length > 2) spread(L, at);
    else {                                          // two on a straight road stand side by side, each on his own side of it
      const k = F.w > F.h ? 1 : 0; for (const r of L) r.p = F.put(at[r.key].x, at[r.key].z);
      const first = L.length === 2 && (L[0].p[k] < L[1].p[k] ? 0 : 1); if (L.length === 2) L.forEach((r, i) => { r.p[k] = (k ? F.h : F.w) / 2 + (i === first ? -0.62 : 0.62) * R.size; });
    }
    const me = L[L.length - 1];
    if (me && me.key === R.me && at[me.key].heading != null) {      // what you look at, under everybody
      const [px, py] = me.p, a = at[me.key].heading + F.turn, d = R.size * 1.45, len = d * 1.75, g = x.createRadialGradient(px, py, d * 0.4, px, py, len);
      g.addColorStop(0, "#ffb300"); g.addColorStop(0.45, "rgba(255,190,30,.8)"); g.addColorStop(1, "rgba(255,198,46,0)");
      x.fillStyle = g; x.beginPath(); x.moveTo(px, py); x.arc(px, py, len, a - 0.4, a + 0.4); x.fill();
    }
    for (const r of L) {
      const mine = r.key === R.me, d = R.size * (mine ? 1.4 : 1), half = d / 2; if (!r.disc) r.disc = (R.few ? disc : pin)(r, d, mine);
      x.globalAlpha = at[r.key].out ? 0.35 : 1; x.drawImage(r.disc, clamp(r.p[0], half, F.w - half) - half, clamp(r.p[1], half, F.h - half) - half, d, d);
    }
    x.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- the page
  function build() {
    if (ui) return;
    const root = document.createElement("div"); root.id = "raceHud";
    root.innerHTML = '<div class="rh-clock"><p class="rh-time"><i>TIME</i><b></b></p><p class="rh-lap"><i></i><b></b></p><p class="rh-last"></p><p class="rh-note"></p></div>' +
      '<div class="rh-place"><canvas></canvas></div><div class="rh-order"></div><canvas class="rh-map"></canvas>' +
      '<div class="rh-call"><div class="rh-lamps"><i></i><i></i><i></i><i></i><i></i></div><strong></strong></div>' +
      '<div class="rh-radio"><i></i><span></span></div><div class="rh-home"><canvas></canvas><b></b></div><div class="rh-table"><h3><span></span><b></b></h3><ol></ol><p></p></div>';
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    ui = { root, time: q(".rh-time b"), lap: q(".rh-lap"), last: q(".rh-last"), note: q(".rh-note"), place: q(".rh-place canvas"), order: q(".rh-order"), map: q(".rh-map"),
      lamps: q(".rh-lamps"), word: q(".rh-call strong"), radio: q(".rh-radio"), home: q(".rh-home"), table: q(".rh-table") };
    window.addEventListener("resize", () => { if (R) R.stale = true; });
    if (document.fonts) document.fonts.load("700 40px Oswald").then(() => { if (R) R.stale = true; }, () => {});
  }
  // a line of text is written when it changes; the clock's digits stand each in its own cell, so nothing trembles
  function write(e, s) { if (e._s !== s) { e._s = s; e.textContent = s; } }
  function digits(e, s) {
    if (e._s === s) return;
    if (!e._s || e._s.length !== s.length) e.innerHTML = Array.from(s, (c) => "<u" + (/\d/.test(c) ? "" : ' class="dot"') + "></u>").join("");
    for (let i = 0; i < s.length; i++) if (e.children[i].textContent !== s[i]) e.children[i].textContent = s[i];
    e._s = s;
  }
  const pairs = (e, a, b) => { write(e.children[0], a); if (e._b !== b) { e._b = b; e.children[1].innerHTML = b; } };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const tall = () => parseFloat(getComputedStyle(ui.root).getPropertyValue("--rh-place")) || 120;

  function start(o) {
    stop(); build();
    R = Object.assign({ laps: 1, digits: 3, unit: "m" }, o, { racers: o.racers.map((r) => Object.assign({}, r, r.face && r.face.getContext ? { pic: r.face, face: null } : null)),
      stale: true, tMap: 0, tText: 0, tPic: 0, place: 0, lap: 0, mode: CBZ.game && CBZ.game.mode, timers: [] });
    R.by = {}; for (const r of R.racers) R.by[r.key] = r;
    ui.root.className = "on"; document.body.classList.add("race-on");
    ui.order.innerHTML = ""; ui.place.width = ui.place.height = 0; for (const e of [ui.last, ui.note, ui.word]) write(e, "");
    if (R.title) say(R.title, "title", 3);
  }
  function stop() {
    if (!R) return;
    R.timers.forEach(clearTimeout); R = null;
    ui.root.className = ""; document.body.classList.remove("race-on"); lights(0, false); radio(null);
  }
  const later = (s, fn) => { const id = setTimeout(fn, s * 1000); R.timers.push(id); return id; };

  function update(u) {
    if (!R || R.end) { if (R) moved(u); return; }
    const t = performance.now();
    if (R.stale) { R.stale = false; layMap(); R.place = -R.place; R.tMap = R.tText = 0; for (const r of R.racers) r.small = null; }
    if (t - R.tText >= 33) { R.tText = t; text(u); }
    moved(u);
  }
  function moved(u) {
    const t = performance.now(); if (!u.racers || t - R.tMap < 50 || !R.fit) return;
    R.tMap = t; R.at = u.racers;
    if (t - R.tPic > 400) { R.tPic = t; pictures(); }
    drawMap(u.racers);
  }
  function text(u) {
    digits(ui.time, clock(u.time || 0, R.digits)); if (u.laps) R.laps = u.laps;
    if (R.laps > 1) {
      const lap = clamp(u.lap || 1, 1, R.laps);
      pairs(ui.lap, "LAP", lap + "<small>/" + R.laps + "</small>");
      if (lap === R.laps && R.lap && R.lap < lap) say("FINAL LAP", "gold", 2.6);
      R.lap = lap;
    } else if (u.left != null) pairs(ui.lap, ...toGo(u.left, R.unit)); else pairs(ui.lap, "", "");
    const best = u.last && u.best && u.last <= u.best + 1e-6;
    write(ui.last, u.last ? (best ? "Best lap  " : "Last lap  ") + clock(u.last, R.digits) : ""); ui.last.classList.toggle("best", !!best);
    write(ui.note, u.note || ""); ui.note.className = "rh-note " + (u.tone || "");
    if (u.place && u.place !== R.place) place(u.place);
    order(u);
  }
  function place(n) {
    const was = Math.abs(R.place), redraw = was === n; R.place = n;
    paintPlace(ui.place, n, R.racers.length, tall());
    if (!was || redraw || !ui.place.animate) return;
    const up = n < was;
    ui.place.animate(up ? [{ transform: "scale(1.5)", filter: "brightness(2)" }, { transform: "scale(.94)", offset: 0.6 }, { transform: "scale(1)" }]
      : [{ transform: "translateY(-14%) scale(.8)", filter: "brightness(.5)" }, { transform: "translateY(5%) scale(1.03)", offset: 0.6 }, { transform: "none" }], { duration: up ? 420 : 320, easing: "cubic-bezier(.2,.8,.3,1)" });
  }
  /* THE RUNNING ORDER, first to last: the places stand still, and by each his face, the number on its cloth, his name; a pass
     is seen as one going by another. The one in front of you and the one behind you say how far. A field longer than its room (--rh-rows)
     shows the first three and those about you. */
  function order(u) {
    if (!u.racers) return; const t = performance.now(), n = R.racers.length; if (n < 3) return;
    if (!ui.order.firstChild) for (const r of R.racers) {
      const e = r.row = document.createElement("p"); e.className = r.key === R.me ? "you" : ""; e.innerHTML = "<em></em><u></u><span>" + esc(r.label) + "</span><b></b>"; const c = css(r.color);
      e.children[1].textContent = r.num == null ? "" : r.num; e.children[1].style.cssText = "background:" + c + ";color:" + (dark(c) ? "#fff" : INK); ui.order.appendChild(e); R.tOrder = 0;
    }
    if (t - R.tOrder < 220) return; R.tOrder = t;
    const most = parseInt(getComputedStyle(ui.root).getPropertyValue("--rh-rows")) || 99, L = R.racers.filter((r) => u.racers[r.key] && u.racers[r.key].place).sort((a, b) => u.racers[a.key].place - u.racers[b.key].place), m = L.findIndex((r) => r.key === R.me);
    let seen = L; if (L.length > most) { const at = clamp(m < 0 ? 0 : m - ((most - 3) >> 1), 3, L.length - (most - 3)); seen = L.slice(0, 3).concat(L.slice(at, at + most - 3)); }
    ui.order.style.setProperty("--n", seen.length);
    const slots = seen.map((r) => u.racers[r.key].place), sig = slots.join();
    if (R.slots !== sig || !ui.order.querySelector("i")) { R.slots = sig; ui.order.querySelectorAll("i").forEach((e) => e.remove()); slots.forEach((p, k) => { const e = document.createElement("i"); e.textContent = p; e.className = "m" + p + (m >= 0 && p === u.place ? " me" : ""); e.style.setProperty("--k", k); ui.order.appendChild(e); }); R.mySlot = u.place; }
    else if (m >= 0 && R.mySlot !== u.place) { R.mySlot = u.place; ui.order.querySelectorAll("i").forEach((e) => e.classList.toggle("me", +e.textContent === u.place)); }
    for (const r of R.racers) {
      const k = seen.indexOf(r), e = r.row; if (!e) continue; e.classList.toggle("off", k < 0); if (k < 0) continue;
      const p = u.racers[r.key].place; e.style.setProperty("--k", k);
      if (r.pic && !r.small) { r.small = disc(Object.assign({}, r, { num: null }), 24, false); e.children[0].replaceChildren(r.small); }
      const g = p === u.place - 1 ? u.ahead : p === u.place + 1 ? u.behind : null; write(e.children[3], g == null ? "" : typeof g === "number" ? (p > u.place ? "+" : "−") + Math.abs(g).toFixed(2) : g);
    }
  }

  function lights(n, green) {
    if (!ui) return;
    const lit = !!(R && (n || green)); ui.lamps.classList.toggle("on", lit);
    Array.from(ui.lamps.children).forEach((l, i) => { l.className = green ? "g" : i < n ? "r" : ""; });
    if (R && green) { say("GO", "go", 1.1); later(1.1, () => lights(0, false)); }
  }
  function say(s, tone, secs) {
    if (!R) return;
    clearTimeout(R.word); ui.word.textContent = s; ui.word.className = "on " + (tone || "");
    if (ui.word.animate) ui.word.animate([{ transform: "scale(1.35)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 220, easing: "cubic-bezier(.2,.8,.3,1)" });
    R.word = later(secs || 2.2, () => ui.word.classList.remove("on"));
  }

  function radio(who, s, urgent) {
    if (!ui) return; const e = ui.radio, on = !!(R && who); if (on) { write(e.children[1], s); e.className = "rh-radio on " + who + (urgent ? " now" : ""); } else e.classList.remove("on");
  }

  function finish(f) {
    if (!R) return;
    const first = !R.end; f = R.end = Object.assign(R.end || {}, f);
    if (first && f.place == null) { R.seen = true; table(); }
    else if (first) {
      paintPlace(ui.home.children[0], f.place, R.racers.length, tall() * 1.7); ui.home.children[1].textContent = clock(f.time, R.digits);
      ui.word.className = ""; lights(0, false); ui.root.classList.add("home");
      if (ui.home.animate) ui.home.animate([{ transform: "scale(2.2)", opacity: 0 }, { transform: "scale(.95)", opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }], { duration: 480, easing: "cubic-bezier(.2,.8,.3,1)" });
      later(2.6, () => { R.seen = true; table(); });
    } else if (R.seen) table();
  }
  function table() {
    const f = R.end; ui.root.classList.remove("home");
    const sig = JSON.stringify(f.rows || 0);
    if (sig !== R.rows && f.hold !== 0) {      // it stays its time, and four seconds past the last to come home
      const t = performance.now(), end = R.until = R.until ? Math.max(R.until, t + 4000) : t + (f.hold || 9) * 1000;
      clearTimeout(R.leaves); R.leaves = later((end - t) / 1000, stop);
    }
    if (sig === R.rows || !f.rows || !f.rows.length) return;
    const T = ui.table, list = T.querySelector("ol"); ui.root.classList.add("table"); ui.root.style.setProperty("--rows", f.rows.length);
    write(T.querySelector("h3 span"), f.place == null ? R.title || "" : f.place + ordinal(f.place)); write(T.querySelector("h3 b"), f.place == null ? "" : R.title || ""); write(T.lastChild, f.note || "");
    R.rows = sig; pictures();
    list.innerHTML = "";
    for (const w of f.rows) {
      const li = document.createElement("li"), r = R.by[w.key] || R.racers.find((q) => q.label === w.label);
      li.className = (w.you ? "you " : "") + (w.place < 4 ? "m" + w.place : "");
      li.innerHTML = "<i>" + (w.place || "") + "</i><em></em><span>" + esc(w.label) + "</span>" + (w.best ? "<small>" + clock(w.best, R.digits) + "</small>" : "") + "<b>" + esc(clock(w.time, R.digits) || w.time || "") + "</b>";
      if (r) li.children[1].appendChild(disc(r, 26, false)); list.appendChild(li);
    }
  }

  // the booth's next sitter; and whoever leaves the game mid-race takes its display with him
  if (CBZ.onAlways) CBZ.onAlways(96.4, (dt) => {
    if (ASK.length && (askT -= dt) <= 0) { askT = 0.15; sitting(); }
    if (!R) return; const P = CBZ.cityCharPanel;
    if (R.mode !== CBZ.game.mode) stop(); else ui.root.classList.toggle("quiet", !!(P && P.hudHidden && P.hudHidden()));
  });
  CBZ.raceHud = { start, update, lights, say, radio, finish, stop, on: () => (R ? R.id || true : false), face, fit, clock, toGo, ordinal };
})();
