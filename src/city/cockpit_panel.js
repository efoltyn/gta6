/* ============================================================
   city/cockpit_panel.js — THE GLASS: every instrument face in the game,
   drawn with 2D canvas primitives, in ONE place.

   This is the second half of the cockpit grammar (city/cockpit.js is the
   first). It owns NO scene objects and NO state: you hand it a 2D context,
   a rectangle and a FLIGHT STATE struct, and it paints an instrument. That
   makes it trivially reusable — the same `adi()` that draws the fighter's
   HUD pitch ladder draws the airliner's PFD horizon and the Cessna's
   vacuum attitude gyro, because an artificial horizon is an artificial
   horizon. A new airframe picks a LAYOUT string; it never draws a gauge.

   WHY A CANVAS AND NOT DOM: a cockpit instrument is not HUD. HUD doctrine
   (CLAUDE.md) says the only screen-space popup is the killfeed — and it is
   right. These pixels live on a MESH inside the aircraft, lit by the same
   sun, occluded by the same canopy frame, tilted away from you when you
   lean. You read them by looking down, exactly like the real thing.

   WHAT'S IN HERE
   --------------
   • CBZ.cockpitGauges — the primitive kit: adi (artificial horizon, round
     or PFD-square), dial (a round instrument with coloured arcs, ticks and
     up to two needles), tape (the rolling speed/altitude ribbons of a glass
     PFD), vsi, compassCard, turnCoord, bar, caution, screen (a bezelled
     display panel), and the small text/label helpers they share.
   • CBZ.cockpitLayouts — one draw(ctx,W,H,S,PAL) per COCKPIT CLASS
     (fighter / heli / airliner / bomber / prop). Each is a page of
     furniture calls; adding a sixth class is ~30 lines, not a system.
   • CBZ.cockpitHudDraw — the fighter/bomber HEAD-UP symbology (velocity
     vector, pitch ladder, heading tape, speed & altitude boxes, AoA
     bracket, gun cross, stall/lock cues) on its own transparent canvas.
   • CBZ.cockpitBaseCanvas — the static-furniture cache. Bezels, tick marks,
     colour arcs and legends never change, so they're painted ONCE into an
     offscreen canvas and blitted; only needles/tapes/horizons are redrawn.

   EVERY NUMBER COMES FROM THE FLIGHT MODEL. The state struct S is filled by
   cockpit.js from the live craft + CBZ.aeroPhysics — nothing here invents a
   value, and no gauge is decorative. If a needle moves, the aeroplane did
   something.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const PI = Math.PI, TAU = PI * 2;
  const D2R = PI / 180;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---- shared text helper: the ONE place font strings are built, so every
  // instrument in every cockpit shares a type scale (a cockpit with five
  // different label fonts reads as five different artists).
  function txt(ctx, s, x, y, size, color, align, weight) {
    ctx.fillStyle = color || "#c8d4e0";
    ctx.font = (weight || 600) + " " + size + "px ui-monospace,Menlo,Consolas,monospace";
    ctx.textAlign = align || "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s, x, y);
  }

  // ============================================================
  //  ARTIFICIAL HORIZON — the instrument everything else orbits.
  //  The sky/ground disc TRANSLATES with pitch and ROTATES opposite bank
  //  inside a fixed bezel; a fixed aircraft symbol sits dead centre. Set
  //  opts.square for the PFD/glass presentation (clipped to a rectangle,
  //  no round bezel), opts.mono for the monochrome HUD ladder (no fill).
  // ============================================================
  function adi(ctx, cx, cy, r, pitchDeg, roll, opts) {
    opts = opts || {};
    const pxPerDeg = opts.pxPerDeg || (r / 22);      // ~2.2px/deg at r=48 — the sim standard band
    const halfW = opts.halfW || r, halfH = opts.halfH || r;
    ctx.save();
    ctx.beginPath();
    if (opts.square) ctx.rect(cx - halfW, cy - halfH, halfW * 2, halfH * 2);
    else ctx.arc(cx, cy, r, 0, TAU);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);                                // bank: the world rolls the other way
    const off = pitchDeg * pxPerDeg;                  // pitch: the world slides down when you pull up
    const span = (halfW + halfH) * 2.2;
    if (!opts.mono) {
      ctx.fillStyle = opts.sky || "#2f6fa8";
      ctx.fillRect(-span, -span + off, span * 2, span);
      ctx.fillStyle = opts.ground || "#6d5330";
      ctx.fillRect(-span, off, span * 2, span);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1.2, r * 0.035);
      ctx.beginPath(); ctx.moveTo(-span, off); ctx.lineTo(span, off); ctx.stroke();
    }
    // pitch ladder: a long rung every 10°, a short one every 5°, numbered. It
    // stays under the bank scale: the two used to be printed over each other
    ctx.save();
    ctx.rotate(roll); ctx.beginPath(); ctx.rect(-halfW, -r * 0.7, halfW * 2, r * 0.7 + (opts.square ? halfH : r * 0.86)); ctx.clip(); ctx.rotate(-roll);
    ctx.strokeStyle = opts.ink || "#ffffff";
    ctx.lineWidth = Math.max(1, r * 0.022);
    for (let d = -90; d <= 90; d += 5) {
      if (d === 0) continue;
      const y = off - d * pxPerDeg;
      if (y < -span * 0.6 || y > span * 0.6) continue;
      const major = (d % 10) === 0;
      const w = major ? r * 0.37 : r * 0.18;
      ctx.beginPath();
      if (d < 0 && opts.dashNeg !== false) ctx.setLineDash([r * 0.1, r * 0.07]);
      ctx.moveTo(-w, y); ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (major && Math.abs(d) <= 60) {
        txt(ctx, String(Math.abs(d)), -w - r * 0.13, y, Math.max(7, r * 0.15), opts.ink || "#ffffff", "center");
        txt(ctx, String(Math.abs(d)), w + r * 0.13, y, Math.max(7, r * 0.15), opts.ink || "#ffffff", "center");
      }
    }
    ctx.restore();
    // bank pointer riding the rotating disc against the fixed scale
    ctx.fillStyle = opts.ink || "#ffe9a8";
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.86); ctx.lineTo(-r * 0.07, -r * 0.74); ctx.lineTo(r * 0.07, -r * 0.74);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // ---- fixed furniture (never rotates) ----
    ctx.save();
    ctx.translate(cx, cy);
    // bank scale ticks across the top
    ctx.strokeStyle = opts.ink || "#dfe8f2"; ctx.lineWidth = Math.max(1, r * 0.03);
    [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60].forEach(function (a) {
      const t = (a - 90) * D2R, big = (a % 30 === 0) || a === 45 || a === -45;
      const r0 = r * (big ? 0.86 : 0.91);
      ctx.beginPath();
      ctx.moveTo(Math.cos(t) * r0, Math.sin(t) * r0);
      ctx.lineTo(Math.cos(t) * r * 0.99, Math.sin(t) * r * 0.99);
      ctx.stroke();
    });
    // the aircraft reference symbol: wings + a dot. Amber, always level.
    const a1 = opts.symbol || "#ffcf4a";
    ctx.strokeStyle = a1; ctx.lineWidth = Math.max(1.6, r * 0.055);
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, 0); ctx.lineTo(-r * 0.22, 0); ctx.lineTo(-r * 0.14, r * 0.11);
    ctx.moveTo(r * 0.62, 0); ctx.lineTo(r * 0.22, 0); ctx.lineTo(r * 0.14, r * 0.11);
    ctx.stroke();
    ctx.fillStyle = a1;
    ctx.fillRect(-r * 0.035, -r * 0.035, r * 0.07, r * 0.07);
    ctx.restore();
  }

  // ============================================================
  //  ROUND DIAL — one function for airspeed, altimeter, RPM, torque,
  //  fuel, manifold pressure and anything else with a needle. Coloured
  //  arcs, tick marks, one or two needles, an optional digital counter.
  //  Angles run clockwise from `a0` (default 7:30) through `a1` (4:30).
  // ============================================================
  function dialFace(ctx, cx, cy, r, o) {
    o = o || {};
    const a0 = o.a0 != null ? o.a0 : 135 * D2R, a1 = o.a1 != null ? o.a1 : 405 * D2R;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = o.face || "#0b0d10"; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.07); ctx.strokeStyle = o.bezel || "#3a424c"; ctx.stroke();
    const lo = o.min != null ? o.min : 0, hi = o.max != null ? o.max : 100;
    const A = function (v) { return a0 + (a1 - a0) * clamp((v - lo) / (hi - lo || 1), 0, 1); };
    // coloured arcs (green band / yellow caution / red line) under the ticks
    (o.arcs || []).forEach(function (arc) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.83, A(arc[0]), A(arc[1]));
      ctx.lineWidth = Math.max(2, r * 0.1); ctx.strokeStyle = arc[2]; ctx.stroke();
    });
    if (o.redline != null) {
      const t = A(o.redline);
      ctx.beginPath(); ctx.strokeStyle = "#ff3a28"; ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.moveTo(cx + Math.cos(t) * r * 0.72, cy + Math.sin(t) * r * 0.72);
      ctx.lineTo(cx + Math.cos(t) * r * 0.95, cy + Math.sin(t) * r * 0.95);
      ctx.stroke();
    }
    // ticks + numerals
    const step = o.step || (hi - lo) / 10, sub = o.sub || 0;
    ctx.strokeStyle = o.ink || "#e6edf5";
    const round = a1 - a0 > 350 * D2R;      // (once round: its last figure is its first)
    for (let v = lo; v <= hi + 0.0001 - (round ? step : 0); v += step) {
      const t = A(v);
      ctx.lineWidth = Math.max(1.4, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(t) * r * 0.7, cy + Math.sin(t) * r * 0.7);
      ctx.lineTo(cx + Math.cos(t) * r * 0.9, cy + Math.sin(t) * r * 0.9);
      ctx.stroke();
      if (o.numbers !== false) {
        const lbl = o.fmt ? o.fmt(v) : String(Math.round(v));
        txt(ctx, lbl, cx + Math.cos(t) * r * 0.54, cy + Math.sin(t) * r * 0.54,
          Math.max(7, r * 0.2), o.ink || "#e6edf5");
      }
      if (sub) for (let s = v + sub; s < v + step - 0.0001 && s <= hi + 0.0001; s += sub) {
        const ts = A(s);
        ctx.lineWidth = Math.max(1, r * 0.028);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ts) * r * 0.78, cy + Math.sin(ts) * r * 0.78);
        ctx.lineTo(cx + Math.cos(ts) * r * 0.9, cy + Math.sin(ts) * r * 0.9);
        ctx.stroke();
      }
    }
    // the name stands in the gap of the scale, or over the hub where there is none
    if (o.label) txt(ctx, o.label, cx, cy + r * (o.labelY != null ? o.labelY : round ? -0.27 : 0.7), Math.max(7, Math.min(r * 0.155, r * 1.0 / (o.label.length * 0.61))), o.labelInk || "#a9b7c6");
    ctx.restore();
  }
  function needle(ctx, cx, cy, r, frac, o) {
    o = o || {};
    const a0 = o.a0 != null ? o.a0 : 135 * D2R, a1 = o.a1 != null ? o.a1 : 405 * D2R;
    const t = a0 + (a1 - a0) * clamp(frac, 0, 1);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(t);
    ctx.fillStyle = o.color || "#ffffff";
    const L = r * (o.len || 0.84), w = r * (o.w || 0.055);
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, -w * 0.7); ctx.lineTo(L, -w * 0.32);
    ctx.lineTo(L, w * 0.32); ctx.lineTo(-r * 0.18, w * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    if (o.hub !== false) {
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.08, 0, TAU);
      ctx.fillStyle = o.hubColor || "#20262e"; ctx.fill();
    }
  }

  // ============================================================
  //  ROLLING TAPE — the glass-cockpit speed/altitude ribbon. A window of
  //  the scale slides past a fixed pointer with the live value boxed in
  //  the middle. Same function both sides; `right` mirrors the pointer.
  // ============================================================
  function tape(ctx, x, y, w, h, value, o) {
    o = o || {};
    const per = o.perUnit || (h / (o.span || 200));   // px per unit
    const step = o.step || 20;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = o.bg || "rgba(10,14,20,0.72)"; ctx.fillRect(x, y, w, h);
    const cy = y + h / 2;
    const bh = Math.max(14, h * 0.13), bw = w * 0.98;
    const first = Math.floor((value - (h / 2) / per) / step) * step;
    const last = value + (h / 2) / per;
    ctx.strokeStyle = o.ink || "#dfe8f2"; ctx.lineWidth = 1.4;
    for (let v = first; v <= last; v += step) {
      const ty = cy + (value - v) * per;
      const major = Math.abs(v % (step * 2)) < 0.001;
      ctx.beginPath();
      if (o.right) { ctx.moveTo(x, ty); ctx.lineTo(x + (major ? w * 0.24 : w * 0.13), ty); }
      else { ctx.moveTo(x + w, ty); ctx.lineTo(x + w - (major ? w * 0.24 : w * 0.13), ty); }
      ctx.stroke();
      if (major && v >= (o.min != null ? o.min : -1e9) && Math.abs(ty - cy) > bh / 2 + 7) {
        txt(ctx, o.fmt ? o.fmt(v) : String(Math.round(v)),
          o.right ? x + w * 0.62 : x + w * 0.38, ty, Math.min(15, Math.max(8, w * 0.23)), o.ink || "#dfe8f2");
      }
    }
    ctx.restore();
    // the value box + pointer
    ctx.fillStyle = o.boxBg || "#0d1218";
    ctx.strokeStyle = o.ink || "#dfe8f2"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.rect(x + (w - bw) / 2, y + h / 2 - bh / 2, bw, bh);
    ctx.fill(); ctx.stroke();
    const said = o.valFmt ? o.valFmt(value) : String(Math.round(value));
    txt(ctx, said, x + w / 2, y + h / 2 + 1, Math.max(10, Math.min(bh * 0.68, bw * 0.94 / (Math.max(3, said.length) * 0.61))), o.valInk || "#ffffff", "center", 700);
    if (o.title) txt(ctx, o.title, x + w / 2, y - 7, Math.max(7, w * 0.18), o.ink || "#93a2b4");
  }

  // ---- vertical speed: the needle lies at nine o'clock when level and climbs over the top ----
  function vsi(ctx, cx, cy, r, fpm, o) {
    o = o || {};
    const lim = o.limit || 2000;
    dialFace(ctx, cx, cy, r, {
      min: -lim, max: lim, step: lim / 4, sub: lim / 20, a0: 15 * D2R, a1: 345 * D2R,
      face: o.face, bezel: o.bezel, ink: o.ink, label: o.label || "VS", labelY: -0.2,
      fmt: function (v) { return String(Math.round(Math.abs(v) / 100)); },
    });
    needle(ctx, cx, cy, r, (clamp(fpm, -lim, lim) + lim) / (lim * 2),
      { a0: 15 * D2R, a1: 345 * D2R, color: o.needle || "#ffffff" });
  }

  // ---- rotating compass card under a fixed lubber line ----
  function compassCard(ctx, cx, cy, r, hdg, o) {
    o = o || {};
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = o.face || "#0b0d10"; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.07); ctx.strokeStyle = o.bezel || "#3a424c"; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.94, 0, TAU); ctx.clip();
    ctx.translate(cx, cy); ctx.rotate(-hdg * D2R);
    ctx.strokeStyle = o.ink || "#e6edf5";
    for (let d = 0; d < 360; d += 5) {
      const t = (d - 90) * D2R, major = d % 30 === 0;
      ctx.lineWidth = major ? Math.max(1.5, r * 0.045) : Math.max(1, r * 0.025);
      ctx.beginPath();
      ctx.moveTo(Math.cos(t) * r * (major ? 0.66 : 0.76), Math.sin(t) * r * (major ? 0.66 : 0.76));
      ctx.lineTo(Math.cos(t) * r * 0.9, Math.sin(t) * r * 0.9);
      ctx.stroke();
      if (major) {
        const lbl = d === 0 ? "N" : d === 90 ? "E" : d === 180 ? "S" : d === 270 ? "W" : String(d / 10);
        ctx.save();
        ctx.translate(Math.cos(t) * r * 0.5, Math.sin(t) * r * 0.5);
        ctx.rotate(hdg * D2R);
        txt(ctx, lbl, 0, 0, Math.max(8, r * (lbl.length > 1 ? 0.2 : 0.26)), o.ink || "#e6edf5");
        ctx.restore();
      }
    }
    ctx.restore();
    // fixed lubber line + aeroplane
    ctx.fillStyle = o.symbol || "#ffcf4a";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.98); ctx.lineTo(cx - r * 0.09, cy - r * 0.8); ctx.lineTo(cx + r * 0.09, cy - r * 0.8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = o.symbol || "#ffcf4a"; ctx.lineWidth = Math.max(1.4, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.3); ctx.lineTo(cx, cy + r * 0.32);
    ctx.moveTo(cx - r * 0.3, cy); ctx.lineTo(cx + r * 0.3, cy);
    ctx.stroke();
    if (o.digital !== false) {
      const s = String(Math.round(((hdg % 360) + 360) % 360));
      txt(ctx, ("00" + s).slice(-3) + "°", cx, cy + r * 0.62, Math.max(8, r * 0.22), "#9fe8ff");
    }
  }

  // ---- turn coordinator: how fast she turns (wing on the mark = 3 degrees a
  // second, the standard rate) and the slip ball ----
  function turnCoord(ctx, cx, cy, r, rate, slip, o) {
    o = o || {};
    dialFace(ctx, cx, cy, r, { numbers: false, min: 0, max: -1, step: 1, face: o.face, bezel: o.bezel, label: "TURN", labelY: 0.27 });
    const my = cy - r * 0.16, mark = function (deg, a, b) { const t = deg * D2R; ctx.moveTo(cx + Math.cos(t) * r * a, my + Math.sin(t) * r * a); ctx.lineTo(cx + Math.cos(t) * r * b, my + Math.sin(t) * r * b); };
    ctx.strokeStyle = "#e6edf5"; ctx.lineWidth = Math.max(1.6, r * 0.05);
    ctx.beginPath(); mark(0, 0.68, 0.82); mark(180, 0.68, 0.82); mark(20, 0.68, 0.86); mark(160, 0.68, 0.86); ctx.stroke();
    txt(ctx, "L", cx - r * 0.72, cy + r * 0.34, r * 0.17, "#e6edf5"); txt(ctx, "R", cx + r * 0.72, cy + r * 0.34, r * 0.17, "#e6edf5");
    ctx.save();
    ctx.translate(cx, my); ctx.rotate(clamp(rate / 3 * 20, -42, 42) * D2R);
    ctx.fillStyle = ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1.6, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, 0); ctx.lineTo(r * 0.62, 0);
    ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.24); ctx.moveTo(-r * 0.15, -r * 0.11); ctx.lineTo(r * 0.15, -r * 0.11);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.09, 0, TAU); ctx.fill();
    ctx.restore();
    // slip/skid ball in its curved tube
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - r * 0.5, cy + r * 0.42, r, r * 0.3); ctx.clip();
    ctx.fillStyle = "#161b21"; ctx.fillRect(cx - r * 0.5, cy + r * 0.42, r, r * 0.3);
    ctx.beginPath();
    ctx.arc(cx + clamp(slip, -1, 1) * r * 0.34, cy + r * 0.57, r * 0.11, 0, TAU);
    ctx.fillStyle = "#e8e2d0"; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "#7d8896"; ctx.lineWidth = 1.2;
    [-0.13, 0.13].forEach(function (s) {
      ctx.beginPath(); ctx.moveTo(cx + s * r, cy + r * 0.42); ctx.lineTo(cx + s * r, cy + r * 0.72); ctx.stroke();
    });
  }

  // ---- a bezelled screen panel (the MFD/PFD/ND housing) ----
  function screen(ctx, x, y, w, h, o) {
    o = o || {};
    ctx.fillStyle = o.bezel || "#1d232b";
    ctx.fillRect(x - 5, y - 5, w + 10, h + 10);
    ctx.fillStyle = o.bg || "#05090c";
    ctx.fillRect(x, y, w, h);
    if (o.title) txt(ctx, o.title, x + w / 2, y + 9, 9, o.ink || "#4e5b69");
    // soft screen sheen so a display never reads as a flat hole
    const gr = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
    gr.addColorStop(0, "rgba(255,255,255,0.055)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gr; ctx.fillRect(x, y, w, h);
  }

  // ---- a labelled horizontal bar (torque, fuel, integrity, ordnance) ----
  function bar(ctx, x, y, w, h, frac, o) {
    o = o || {};
    ctx.fillStyle = o.bg || "#10151b"; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = o.color || "#5ad07a";
    ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(frac, 0, 1)), h - 2);
    ctx.strokeStyle = o.ink || "#39424e"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const ls = o.labelSize || Math.max(7, h * 0.78);
    if (o.label) txt(ctx, o.label, x - 8, y + h / 2 + 1, ls, o.labelInk || "#8fa3b2", "right");
    if (o.value) txt(ctx, o.value, x + w + 8, y + h / 2 + 1, ls, o.valueInk || "#eaf2f6", "left", 700);
  }

  // ---- the caution/annunciator block: only lights when something is wrong.
  // Reads live warnings out of the flight state — never a decorative panel.
  function caution(ctx, x, y, w, h, list, cols) {
    cols = cols || 2;
    const rows = Math.max(1, Math.ceil(list.length / cols)), cw = w / cols, ch = h / rows;
    list.forEach(function (it, i) {
      const cx2 = x + (i % cols) * cw, cy2 = y + ((i / cols) | 0) * ch;
      ctx.fillStyle = it.on ? (it.color || "#c8341f") : "#12171d";
      ctx.fillRect(cx2 + 1.5, cy2 + 1.5, cw - 3, ch - 3);
      txt(ctx, it.text, cx2 + cw / 2, cy2 + ch / 2 + 1, Math.max(8, Math.min(17, ch * 0.5, (cw - 10) / (it.text.length * 0.62))),
        it.on ? "#fff4e2" : "#4a5663", "center", 700);
    });
  }

  const G = { txt, adi, dialFace, needle, dial: dialFace, tape, vsi, compassCard, turnCoord, screen, bar, caution, clamp };
  CBZ.cockpitGauges = G;

  // ============================================================
  //  LAYOUTS — one page of furniture per cockpit class.
  //  draw(ctx, W, H, S, PAL, base) paints the LIVE elements; drawBase()
  //  paints the furniture that never changes (cached, blitted per frame).
  //  S is the flight state struct built by cockpit.js.
  // ============================================================
  function panelBackdrop(ctx, W, H, PAL) {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, PAL.panelTop || "#1b2027");
    gr.addColorStop(1, PAL.panelBot || "#0e1116");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    // panel screws + seam lines: two strokes that stop the face reading as
    // one flat rectangle at any distance
    ctx.strokeStyle = "rgba(255,255,255,0.045)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H * 0.06); ctx.lineTo(W, H * 0.06); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, H * 0.94); ctx.lineTo(W, H * 0.94); ctx.stroke();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    for (let i = 0; i < 14; i++) {
      ctx.beginPath(); ctx.arc(24 + i * (W - 48) / 13, 14, 3, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(24 + i * (W - 48) / 13, H - 14, 3, 0, TAU); ctx.fill();
    }
  }

  // ============================================================
  //  THE STATE CONTRACT. Every layout below reads fields off S. A layout is
  //  a page of furniture, NOT a place to write defensive `|| 0`s — so the
  //  ONE normalizer lives here and every paint runs through it. An airframe
  //  that has no rotor still gets a rotor gauge reading zero rather than a
  //  half-painted panel (a thrown TypeError inside a layout used to be
  //  swallowed by the try/catch below, leaving the glass visibly torn).
  //  NOTE these are the units the layouts are drawn in — knots, feet,
  //  feet/min, degrees — NOT the game's metres. cockpit.js converts once.
  // ============================================================
  const S_DEFAULTS = {
    ias: 0, gs: 0, mach: 0, alt: 0, agl: 0, vsi: 0, hdg: 0,
    pitch: 0, roll: 0, aoa: 0, slip: 0, slipDeg: 0, g: 1,
    thr: 0, turn: 0, rpm: 0, rotor: 0, ng: 0, torque: 0, burner: 0,
    fuel: 0, fuelKg: 0, fuelCapKg: 0, fuelL: 0, flowKg: 0, flowL: 0, kgH: 0, left: 0, lowFrac: 0,
    hp: 1, ammo: 0, maxAmmo: 0, gun: 0, flares: 0, maxFlares: 0, vne: 999,
    x: 0, y: 0, z: 0,
    stalled: false, gear: false, onGround: true, autorotating: false, running: false,
    bayOpen: false, lock: false, inbound: false, hasGun: false, fire: false, fuelLow: false, fuelOut: false, fuelLeak: false,
    name: "", wpn: "", warn: "", clock: "", emptyAt: "", profile: "", engType: "fan",
    eng: [], stores: [],
  };
  function normalizeState(S) {
    S = S || {};
    for (const k in S_DEFAULTS) {
      const d = S_DEFAULTS[k];
      if (typeof d === "number") { const v = +S[k]; S[k] = Number.isFinite(v) ? v : d; }
      else if (typeof d === "boolean") S[k] = !!S[k];
      else if (S[k] == null) S[k] = d;
    }
    return S;
  }
  CBZ.cockpitNormalizeState = normalizeState;

  // ============================================================
  //  WHAT THE PAGES SHARE: a labelled number, an engine row, the ground.
  // ============================================================
  const CYAN = "#7fd8f0", WHITE = "#eaf2f6", GREEN = "#5ce08a", AMBER = "#f5b83d", RED = "#ff5a3c", DIM = "#8fa3b2";
  // what the speed of an engine is called on its gauge
  const SPOOL = { piston: "RPM", prop: "NP", fan: "N1", jet: "RPM", shaft: "NG" };
  const HOT = { piston: 850, prop: 830, fan: 930, jet: 1050, shaft: 880 };      // exhaust, deg C: over it the figure is red
  function read(ctx, x, y, label, value, o) {
    o = o || {};
    txt(ctx, label, x, y, o.small || 12, o.dim || DIM, o.align);
    txt(ctx, value, x, y + (o.gap || 18), o.size || 19, o.ink || WHITE, o.align, 700);
  }
  function three(h) { return ("00" + (Math.round(((h % 360) + 360) % 360) % 360)).slice(-3); }
  function thou(n) { return Math.round(n).toLocaleString("en-US"); }
  // hours and minutes of the clock on the same panel
  function hm(h) { const m = Math.max(0, Math.floor(h * 60 + 1e-6)); return m > 5999 ? "99:59" : Math.floor(m / 60) + ":" + ("0" + m % 60).slice(-2); }
  const lb = function (kg) { return kg * 2.20462; }, gal = function (l) { return l / 3.78541; };
  function engInk(e, T) { return e.fire ? RED : e.lit ? e.health < 0.75 ? AMBER : T || WHITE : AMBER; }
  function hotInk(e, type, T) { return e.fire || e.egt > (HOT[type] || 930) ? RED : T || WHITE; }
  function oilInk(e, T) { return e.lit && e.oil < 22 ? RED : T || WHITE; }
  function fuelInk(S, T) { return S.fuelOut ? RED : S.fuelLow ? AMBER : T || WHITE; }
  /* What is wrong, in the words the lamps use. Nothing here is lit for show:
     every one reads the machine. */
  function engOut(S) { for (let i = 0; i < S.eng.length; i++) if (!S.eng[i].lit) return true; return false; }
  function oilLow(S) { for (let i = 0; i < S.eng.length; i++) if (S.eng[i].lit && S.eng[i].oil < 22) return true; return false; }

  /* THE GROUND UNDER A SCREEN: the city map itself (hud.js cityMapPaint, the
     one the radar and the car's dash draw). A picture of it, north up and a
     little larger than the glass, is painted four times a second at most; the
     glass turns and slides that picture under the aeroplane as often as it
     likes. Returns the function that puts a place of the world on the glass. */
  const GROUND = Object.create(null);
  function ground(ctx, id, x, y, w, h, ox, oy, sc, S, wash) {
    const P = CBZ.cityMapPaint, rot = -S.hdg * D2R, c = Math.cos(rot), s = Math.sin(rot);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = (P && P.SEA) || "#142b38"; ctx.fillRect(x, y, w, h);
    if (P && typeof document !== "undefined") {
      const far = Math.hypot(Math.max(ox - x, x + w - ox), Math.max(oy - y, y + h - oy)), half = Math.ceil(far + 24);
      let m = GROUND[id]; const now = CBZ.now || 0;
      if (!m || m.half !== half) { const cv = document.createElement("canvas"); cv.width = cv.height = half * 2; cv._cbzKeepSize = true; m = GROUND[id] = { cv: cv, cc: cv.getContext("2d"), half: half, t: -1e9, x: 0, z: 0, sc: 0 }; }
      if (m.cc && (now - m.t > 250 || now < m.t || m.sc !== sc)) {
        m.t = now; m.x = S.x; m.z = S.z; m.sc = sc;
        m.cc.fillStyle = P.SEA || "#142b38"; m.cc.fillRect(0, 0, half * 2, half * 2);
        try { P(m.cc, { x: S.x, z: S.z, yaw: 0, R: half / sc * 1.42, sc: sc, cx: half, cy: half, turf: false, wanted: 0, route: true }); } catch (e) {}
      }
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot); ctx.drawImage(m.cv, (m.x - S.x) * sc - half, (m.z - S.z) * sc - half); ctx.restore();
    }
    if (wash) { ctx.fillStyle = wash; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    return function (wx, wz) { const dx = (wx - S.x) * sc, dz = (wz - S.z) * sc; return [ox + dx * c - dz * s, oy + dx * s + dz * c]; };
  }
  // what is written on the map this time: two flying close together get both diamonds and one height,
  // else the figures print over each other and over the field's name
  const tags = [];
  function room(x, y, w, h) { for (const t of tags) if (Math.abs(t[0] - x) < (t[2] + w) / 2 && Math.abs(t[1] - y) < (t[3] + h) / 2) return false; tags.push([x, y, w, h]); return true; }
  // the airfields that are there: the runway as it lies, the code beside it; and which one is nearest
  function fields(ctx, at, sc, x, y, w, h, ink, size) {
    tags.length = 0;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (const a of CBZ.airports || []) {
      if (!a.runway) continue;
      const L = a.runway.len / 2, c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0), p = at(a.x - c * L, a.z + s * L), q = at(a.x + c * L, a.z - s * L), m = at(a.x, a.z);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(3, a.runway.w * sc); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      const ly = m[1] - Math.max(14, size);      // (a name cut in half by the edge is no name)
      if (a.code && m[0] > x + size * 1.2 && m[0] < x + w - size * 1.2 && ly > y + size && ly < y + h - size && room(m[0], ly, size * 2.2, size)) label(ctx, a.code, m[0], ly, size, ink);
    }
    ctx.restore();
  }
  // words over a picture want a dark edge round them
  function label(ctx, s, x, y, size, ink, align) {
    ctx.font = "700 " + size + "px ui-monospace,Menlo,Consolas,monospace"; ctx.textAlign = align || "center"; ctx.textBaseline = "middle";
    ctx.lineJoin = "round"; ctx.lineWidth = 3.4; ctx.strokeStyle = "rgba(3,7,10,.85)"; ctx.strokeText(s, x, y); ctx.fillStyle = ink; ctx.fillText(s, x, y);
  }
  // the figures under a map stand on a strip of their own
  function foot(ctx, x, y, w, h) { ctx.fillStyle = "rgba(3,7,10,.82)"; ctx.fillRect(x, y + h - 28, w, 28); }
  function nearestField(S) {
    let b = null, bd = 1e18;
    for (const a of CBZ.airports || []) { const dx = a.x - S.x, dz = a.z - S.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; b = a; } }
    return b ? { code: b.code || "FIELD", nm: Math.sqrt(bd) / 1852, brg: Math.atan2(b.x - S.x, -(b.z - S.z)) / D2R } : null;
  }
  // everybody else in the air, a diamond with his height over or under yours in hundreds of feet
  function traffic(ctx, at, S, x, y, w, h, ink, size) {
    const list = CBZ.cityAirTrafficList ? CBZ.cityAirTrafficList() : [];
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    for (const t of list) {
      const g = t && t.grp; if (!g || t.downed) continue;
      const p = at(g.position.x, g.position.z); if (p[0] < x || p[0] > x + w || p[1] < y || p[1] > y + h) continue;
      const up = Math.round((g.position.y - S.y) * 3.28084 / 100); if (up * up < 1 && Math.hypot(g.position.x - S.x, g.position.z - S.z) < 4) continue;
      const k = size * 0.42; ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(p[0], p[1] - k); ctx.lineTo(p[0] + k, p[1]); ctx.lineTo(p[0], p[1] + k); ctx.lineTo(p[0] - k, p[1]); ctx.closePath(); ctx.fill();
      const ty = p[1] + (up >= 0 ? -1 : 1) * size;
      if (room(p[0], ty, size * 2, size)) label(ctx, (up >= 0 ? "+" : "-") + ("0" + Math.abs(up)).slice(-Math.max(2, String(Math.abs(up)).length)), p[0], ty, size * 0.84, ink);
    }
    ctx.restore();
  }
  // who is after you: the fighters (nose the way they fly), the gunship, what they have fired
  function hostiles(ctx, at, S, x, y, w, h, size) {
    const T = S.threats; if (!T) return 0;
    let n = 0; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const pin = function (q) { const p = at(q.x, q.z); return [clamp(p[0], x + 10, x + w - 10), clamp(p[1], y + 10, y + h - 10)]; };      // (off the glass he stands at its edge)
    for (const j of T.jets.concat(T.helis)) {
      n++; const p = pin(j), t = at(j.x + Math.sin(j.heading || 0) * 100, j.z + Math.cos(j.heading || 0) * 100), o = at(j.x, j.z);
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.atan2(t[0] - o[0], -(t[1] - o[1]))); ctx.fillStyle = RED; ctx.beginPath(); ctx.moveTo(0, -size * 0.7); ctx.lineTo(size * 0.5, size * 0.5); ctx.lineTo(-size * 0.5, size * 0.5); ctx.closePath(); ctx.fill(); ctx.restore();
      label(ctx, j.label || "", p[0], p[1] + size * 1.15, size * 0.8, "#ffb3a3");
    }
    for (const m of T.missiles) { if (!m || !m.inbound) continue; const p = pin(m); ctx.strokeStyle = "#fff48a"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(p[0], p[1], size * 0.45, 0, TAU); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + (S.ox - p[0]) * 0.12, p[1] + (S.oy - p[1]) * 0.12); ctx.stroke(); }
    ctx.restore(); return n;
  }
  function ownship(ctx, x, y, k, ink) {
    ctx.fillStyle = ink; ctx.strokeStyle = "rgba(3,7,10,.8)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - k); ctx.lineTo(x + k * 0.62, y + k * 0.72); ctx.lineTo(x, y + k * 0.36); ctx.lineTo(x - k * 0.62, y + k * 0.72); ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  // an arc of the compass ahead of the aeroplane, its figures upright on the arc
  function rose(ctx, ox, oy, r, hdg, spread, ink, size) {
    ctx.strokeStyle = ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, r, (-90 - spread) * D2R, (-90 + spread) * D2R); ctx.stroke();
    for (let d = Math.ceil((hdg - spread) / 10) * 10; d <= hdg + spread; d += 10) {
      const t = (d - hdg - 90) * D2R, big = d % 30 === 0;
      ctx.lineWidth = big ? 2.4 : 1.4; ctx.beginPath(); ctx.moveTo(ox + Math.cos(t) * r, oy + Math.sin(t) * r); ctx.lineTo(ox + Math.cos(t) * (r - (big ? 11 : 6)), oy + Math.sin(t) * (r - (big ? 11 : 6))); ctx.stroke();
      if (big) { const q = ((d % 360) + 360) % 360; label(ctx, q === 0 ? "N" : q === 90 ? "E" : q === 180 ? "S" : q === 270 ? "W" : String(q / 10), ox + Math.cos(t) * (r - 21), oy + Math.sin(t) * (r - 21), size, ink); }
    }
    ctx.fillStyle = ink; ctx.beginPath(); ctx.moveTo(ox, oy - r + 1); ctx.lineTo(ox - 7, oy - r - 11); ctx.lineTo(ox + 7, oy - r - 11); ctx.closePath(); ctx.fill();
  }
  // a tank as a bar, the part under the LOW mark hatched off
  function tankBar(ctx, x, y, w, h, S, ink) {
    const low = S.fuelCapKg > 0 && S.lowFrac > 0 ? S.lowFrac : 0;
    bar(ctx, x, y, w, h, S.fuel, { color: fuelInk(S, ink || GREEN), ink: "#3b4854" });
    ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + w * low, y - 3); ctx.lineTo(x + w * low, y + h + 3); ctx.stroke();
  }

  const LAYOUTS = {
    // ---- FIGHTER = THE F-35A's PANORAMIC COCKPIT DISPLAY. One 20 x 8 inch
    // touchscreen across the whole panel, no round gauges: four portals under
    // a strip of page names. The pilot flies off the helmet; the glass is for
    // the tactical picture, the flight reference, the stores, the engine and
    // its fuel. Cyan and white symbology, green for good, amber and red.
    fighter: {
      // Layouts draw in ABSOLUTE pixels, so each declares the canvas it was
      // composed for. cockpit.js sizes the texture and the panel mesh's
      // aspect ratio from this — nobody hand-measures a layout again.
      size: [1280, 512],
      base: function (ctx, W, H, PAL) {
        panelBackdrop(ctx, W, H, PAL);
        const gx = 26, gy = 34, gw = W - 52, gh = H - 64, pw = gw / 4;
        ctx.fillStyle = "#14181d"; ctx.fillRect(gx - 8, gy - 8, gw + 16, gh + 16);
        ctx.fillStyle = "#020405"; ctx.fillRect(gx, gy, gw, gh);
        ctx.fillStyle = "#0a141b"; ctx.fillRect(gx, gy, gw, 30);
        ctx.strokeStyle = "#1d2a33"; ctx.lineWidth = 2;
        for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(gx + pw * i, gy); ctx.lineTo(gx + pw * i, gy + gh); ctx.stroke(); }
        ["TSD", "FLT", "SMS", "ENG"].forEach(function (t, i) { txt(ctx, t, gx + pw * i + 14, gy + 16, 16, CYAN, "left", 700); });
      },
      draw: function (ctx, W, H, S, PAL) {
        const gx = 26, gy = 34, gw = W - 52, gh = H - 64, pw = gw / 4, bot = gy + gh;
        const head = function (i, s, ink) { txt(ctx, s, gx + pw * (i + 1) - 14, gy + 16, 15, ink || WHITE, "right", 700); };
        // ---- TSD: the ground, the airfields, everybody in the air, who is after you
        {
          const x = gx, y = gy + 30, w = pw - 1, h = gh - 30, ox = x + w / 2, oy = y + h * 0.66, nm = S.onGround ? 1 : 2.5, sc = 250 / (nm * 1852);
          S.ox = ox; S.oy = oy;
          const at = ground(ctx, "tsd", x, y, w, h, ox, oy, sc, S, "rgba(2,6,10,.42)");
          fields(ctx, at, sc, x, y, w, h - 28, CYAN, 14);
          ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
          ctx.strokeStyle = "rgba(127,216,240,.45)"; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(ox, oy, 125, 0, TAU); ctx.stroke();
          rose(ctx, ox, oy, 250, S.hdg, 34, CYAN, 15); ctx.restore();
          traffic(ctx, at, S, x, y, w, h - 28, "#8fe6b0", 14);
          const n = hostiles(ctx, at, S, x, y, w, h - 28, 15);
          ownship(ctx, ox, oy, 12, WHITE); foot(ctx, x, y, w, h);
          head(0, S.inbound ? "MISSILE" : S.lock ? "LOCK" : n ? n + " HOSTILE" : nm + " NM", S.inbound || n ? RED : S.lock ? AMBER : WHITE);
          const f = nearestField(S); if (f) label(ctx, f.code + "  " + three(f.brg) + "/" + f.nm.toFixed(1), x + 12, bot - 13, 15, CYAN, "left");
          label(ctx, "HDG " + three(S.hdg), x + w - 12, bot - 13, 15, WHITE, "right");
        }
        // ---- FLT: the flight reference (the helmet is primary, this is the backup)
        {
          const x = gx + pw, c = x + pw / 2, y = gy + 48, h = 246;
          adi(ctx, c, y + h / 2, 92, S.pitch, S.roll, { square: true, halfW: 84, halfH: h / 2, symbol: AMBER, pxPerDeg: 4 });
          tape(ctx, x + 8, y, 54, h, S.ias, { span: 160, step: 20, ink: WHITE, min: 0 });
          tape(ctx, x + pw - 62, y, 54, h, S.alt, { span: 1600, step: 200, right: true, ink: WHITE });
          head(1, "KCAS   ALT", DIM);
          const col = [x + 52, c, x + pw - 52], r1 = gy + 320, r2 = gy + 374;
          read(ctx, col[0], r1, "MACH", S.mach.toFixed(2));
          read(ctx, col[1], r1, "G", S.g.toFixed(1), { ink: S.g > 7 ? RED : WHITE });
          read(ctx, col[2], r1, "ALPHA", Math.round(S.aoa) + 0 + "°", { ink: S.aoa > 12 ? AMBER : WHITE });
          read(ctx, col[0], r2, "V/S", (S.vsi > 0 ? "+" : "") + Math.round(S.vsi / 50) * 50);
          read(ctx, col[1], r2, "AGL FT", thou(S.agl), { ink: S.agl < 300 && !S.onGround && !S.gear ? AMBER : WHITE });
          read(ctx, col[2], r2, "GEAR", S.gear ? "DOWN" : "UP", { ink: S.gear ? GREEN : WHITE });
        }
        // ---- SMS: what hangs on her, round for round
        {
          const x = gx + pw * 2, c = x + pw / 2;
          head(2, S.bayOpen ? "BAY OPEN" : S.maxAmmo > 0 ? S.ammo > 0 ? "READY" : "EMPTY" : "UNARMED", S.bayOpen ? AMBER : S.ammo > 0 ? GREEN : DIM);
          planform(ctx, c, gy + 134, S.profile);
          if (S.maxAmmo > 0) {
            txt(ctx, S.wpn, c, gy + 252, 17, WHITE, "center", 700);
            const per = S.maxAmmo > 12 ? 12 : S.maxAmmo, pit = Math.min(24, 250 / per);
            for (let i = 0; i < S.maxAmmo; i++) dart(ctx, c + (i % per - (Math.min(per, S.maxAmmo - Math.floor(i / per) * per) - 1) / 2) * pit, gy + 284 + Math.floor(i / per) * 36, 14, i < S.ammo);
            const yb = gy + 284 + Math.ceil(S.maxAmmo / per) * 36;
            read(ctx, x + 52, yb, "MISSILE", S.ammo + "/" + S.maxAmmo, { ink: S.ammo ? WHITE : AMBER });
            if (S.hasGun) read(ctx, c, yb, "GUN RDS", String(S.gun), { ink: S.gun ? WHITE : AMBER });
            read(ctx, x + pw - 52, yb, "FLARE", S.flares + "/" + S.maxFlares, { ink: S.flares ? WHITE : AMBER });
          }
          txt(ctx, S.name, c, bot - 18, 13, CYAN, "center", 700);
        }
        // ---- ENG: the engine and what it drinks, then what is wrong
        {
          const x = gx + pw * 3, w = pw, L = S.eng, n = Math.max(1, L.length), at = function (i) { return n === 1 ? x + w * 0.66 : x + w * (0.5 + 0.3 * i); };
          head(3, S.clock);
          const rows = [["RPM %", function (e) { return String(Math.round(e.n * 100)); }, engInk], ["EGT °C", function (e) { return String(Math.round(e.egt)); }, function (e) { return hotInk(e, S.engType); }], ["OIL PSI", function (e) { return String(Math.round(e.oil)); }, oilInk]];
          rows.forEach(function (r, k) {
            const y = gy + 56 + k * 28; txt(ctx, r[0], x + 16, y, 14, DIM, "left");
            for (let i = 0; i < L.length; i++) txt(ctx, r[1](L[i]), at(i), y, 21, r[2](L[i]), "center", 700);
          });
          // the lever's own scale: dry power to the detent, the burner beyond it
          const y0 = gy + 144; bar(ctx, x + 66, y0, w - 146, 14, S.thr, { color: S.burner > 0.04 ? AMBER : GREEN, label: "THR", value: S.burner > 0.04 ? "AB " + Math.round(S.burner * 100) : Math.round(S.thr / 0.88 * 100 > 100 ? 100 : S.thr / 0.88 * 100) + "%", labelSize: 14 });
          ctx.strokeStyle = WHITE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 66 + (w - 146) * 0.88, y0 - 3); ctx.lineTo(x + 66 + (w - 146) * 0.88, y0 + 17); ctx.stroke();
          ctx.strokeStyle = "#1d2a33"; ctx.beginPath(); ctx.moveTo(x + 12, gy + 174); ctx.lineTo(x + w - 12, gy + 174); ctx.stroke();
          txt(ctx, "FUEL LB", x + 16, gy + 196, 14, DIM, "left");
          txt(ctx, thou(lb(S.fuelKg)), x + w - 16, gy + 198, 28, fuelInk(S), "right", 700);
          tankBar(ctx, x + 16, gy + 220, w - 32, 12, S);
          txt(ctx, "FLOW LB/H", x + 16, gy + 252, 13, DIM, "left"); txt(ctx, thou(lb(S.flowKg)), x + w - 16, gy + 252, 17, WHITE, "right", 700);
          txt(ctx, S.fuelOut ? "TANKS DRY" : "DRY AT", x + 16, gy + 276, 13, S.fuelOut ? RED : DIM, "left"); txt(ctx, S.emptyAt || "--:--", x + w - 16, gy + 276, 17, fuelInk(S), "right", 700);
          caution(ctx, x + 12, gy + 296, w - 24, bot - gy - 306, [
            { text: "FUEL LOW", on: S.fuelLow, color: S.fuelOut ? "#c8341f" : "#b9731a" }, { text: "STALL", on: S.stalled, color: "#c8341f" },
            { text: S.fire ? "ENG FIRE" : "ENG OUT", on: S.fire || engOut(S), color: "#c8341f" }, { text: "PULL UP", on: S.agl < 200 && !S.onGround && S.vsi < -1500, color: "#c8341f" },
            { text: "FUEL LEAK", on: S.fuelLeak, color: "#b9731a" }, { text: "MISSILE", on: S.inbound, color: "#c8341f" },
            { text: "OIL PRESS", on: oilLow(S), color: "#b9731a" }, { text: "AIRFRAME", on: S.hp < 0.45, color: "#c8341f" },
          ]);
        }
      },
    },

    // ---- HELICOPTER: a low panel you see over. Five round instruments you
    // fly by (speed, attitude, height, the rotor against its two engines, the
    // torque), two more under them, and the engine display between: NG, the
    // turbine heat, the fuel. The split of the rotor and engine needles is
    // the one thing only a helicopter's panel has.
    heli: {
      size: [1024, 384],
      base: function (ctx, W, H, PAL) {
        panelBackdrop(ctx, W, H, PAL);
        const o = { face: PAL.dialFace, bezel: PAL.bezel };
        dialFace(ctx, 104, 112, 86, Object.assign({ min: 0, max: 160, step: 20, sub: 5, label: "KNOTS", arcs: [[0, 120, "#2f7a3c"], [120, 160, "#a8862a"]] }, o));
        dialFace(ctx, 496, 112, 86, Object.assign({ min: 0, max: 10, step: 1, sub: 0.2, a0: -90 * D2R, a1: 270 * D2R, label: "ALT FT" }, o));
        dialFace(ctx, 692, 112, 86, Object.assign({ min: 0, max: 120, step: 20, sub: 5, label: "NR  NG  %", arcs: [[90, 108, "#2f7a3c"], [108, 120, "#8c2a1e"]], redline: 110 }, o));
        dialFace(ctx, 888, 112, 86, Object.assign({ min: 0, max: 120, step: 20, sub: 5, label: "TORQUE %", arcs: [[0, 85, "#2f7a3c"], [85, 100, "#a8862a"], [100, 120, "#8c2a1e"]] }, o));
        screen(ctx, 392, 218, 340, 148, { bezel: PAL.bezel, bg: "#03070a" });
      },
      draw: function (ctx, W, H, S, PAL) {
        const face = PAL.dialFace, bez = PAL.bezel;
        // the speed she may not pass, on the scale of this very machine
        if (S.vne < 170) { const t = (135 + 270 * clamp(S.vne / 160, 0, 1)) * D2R; ctx.strokeStyle = "#ff3a28"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(104 + Math.cos(t) * 62, 112 + Math.sin(t) * 62); ctx.lineTo(104 + Math.cos(t) * 81, 112 + Math.sin(t) * 81); ctx.stroke(); }
        needle(ctx, 104, 112, 86, S.ias / 160, {});
        adi(ctx, 300, 112, 84, S.pitch, S.roll, {}); ctx.strokeStyle = bez; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(300, 112, 86, 0, TAU); ctx.stroke();
        // (one hand for the hundreds, the whole height in the window)
        drum(ctx, 496, 129, 58, thou(S.alt));
        needle(ctx, 496, 112, 86, ((S.alt / 100) % 10) / 10, { a0: -90 * D2R, a1: 270 * D2R });
        for (let i = 0; i < S.eng.length; i++) needle(ctx, 692, 112, 86, S.eng[i].n * 100 / 120, { color: i ? "#ff9b3d" : "#ffc860", len: 0.62, w: 0.045, hub: false });
        needle(ctx, 692, 112, 86, S.rotor * 100 / 120, {});
        needle(ctx, 888, 112, 86, S.torque * 100 / 120, {});
        vsi(ctx, 104, 292, 72, S.vsi, { face: face, bezel: bez, label: "x100 FPM" });
        compassCard(ctx, 300, 292, 72, S.hdg, { face: face, bezel: bez, digital: false });
        // ---- the engine display
        const x = 392, y = 218, w = 340, L = S.eng;
        txt(ctx, S.clock, x + w - 10, y + 15, 15, WHITE, "right", 700);
        txt(ctx, "ENG 1", x + 92, y + 15, 12, DIM); txt(ctx, "ENG 2", x + 152, y + 15, 12, DIM);
        [["NG %", function (e) { return (e.n * 100).toFixed(1); }, engInk], ["TGT °C", function (e) { return String(Math.round(e.egt)); }, function (e) { return hotInk(e, S.engType); }], ["OIL PSI", function (e) { return String(Math.round(e.oil)); }, oilInk]].forEach(function (r, k) {
          const yy = y + 42 + k * 27; txt(ctx, r[0], x + 10, yy, 13, DIM, "left");
          for (let i = 0; i < L.length && i < 2; i++) txt(ctx, r[1](L[i]), x + 92 + i * 60, yy, 17, r[2](L[i]), "center", 700);
        });
        txt(ctx, "FUEL LB", x + 194, y + 42, 13, DIM, "left"); txt(ctx, thou(lb(S.fuelKg)), x + w - 10, y + 42, 21, fuelInk(S), "right", 700);
        txt(ctx, "LB/H", x + 194, y + 69, 13, DIM, "left"); txt(ctx, thou(lb(S.flowKg)), x + w - 10, y + 69, 17, WHITE, "right", 700);
        txt(ctx, "TIME LEFT", x + 194, y + 96, 13, DIM, "left"); txt(ctx, S.fuelOut ? "0:00" : S.running ? hm(S.left) : "-:--", x + w - 10, y + 96, 17, fuelInk(S), "right", 700);
        tankBar(ctx, x + 10, y + 122, w - 20, 14, S);
        const W2 = [{ text: "LOW ROTOR", on: S.rotor < 0.85 && !(S.onGround && S.torque < 0.3), color: "#c8341f" }, { text: "ENG OUT", on: engOut(S), color: "#c8341f" },
          { text: "FUEL LOW", on: S.fuelLow, color: S.fuelOut ? "#c8341f" : "#b9731a" }, { text: S.fire ? "ENG FIRE" : "OIL PRESS", on: S.fire || oilLow(S), color: "#c8341f" },
          { text: "OVERTORQUE", on: S.torque > 1, color: "#b9731a" }, { text: S.warn === "TAIL ROTOR" ? "TAIL ROTOR" : "AIRFRAME", on: S.warn === "TAIL ROTOR" || S.hp < 0.45, color: "#c8341f" }];
        if (S.maxAmmo > 0) W2.push({ text: "MSL " + S.ammo, on: S.ammo > 0, color: "#1f6b3a" }, { text: "FLARE " + S.flares, on: S.flares > 0, color: "#1f6b3a" });
        caution(ctx, 754, 212, 252, 160, W2);
      },
    },

    // ---- AIRLINER: the captain's side of a glass flight deck. PFD, the
    // navigation display on the real ground beside it, EICAS. Boeing greys.
    airliner: {
      size: [1024, 384],
      base: function (ctx, W, H, PAL) {
        panelBackdrop(ctx, W, H, PAL);
        for (const x of [20, 356, 692]) screen(ctx, x, 26, 312, 334, { bezel: PAL.bezel });
      },
      draw: function (ctx, W, H, S, PAL) {
        const y = 26, h = 334, w = 312;
        // ---- PFD
        {
          const x = 20, c = x + w / 2 - 4, top = y + 22, th = 236;
          adi(ctx, c, top + th / 2, 86, S.pitch, S.roll, { square: true, halfW: 86, halfH: th / 2, pxPerDeg: 4.6, sky: "#2f79c0", ground: "#7a5a2c" });
          tape(ctx, x + 4, top, 58, th, S.ias, { span: 120, step: 10, min: 0 });
          tape(ctx, x + w - 72, top, 60, th, S.alt, { span: 1600, step: 200, right: true });
          // the climb beside the height, a hand that leans
          const vx = x + w - 10, vy = top + th / 2, k = clamp(S.vsi / 4000, -1, 1); ctx.strokeStyle = DIM; ctx.lineWidth = 1.2; ctx.beginPath(); for (const q of [-1, -0.5, 0, 0.5, 1]) { ctx.moveTo(vx, vy - q * 90); ctx.lineTo(vx + 6, vy - q * 90); } ctx.stroke();
          ctx.strokeStyle = WHITE; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(vx + 8, vy); ctx.lineTo(vx, vy - k * 90); ctx.stroke();
          txt(ctx, "KT", x + 33, y + 11, 12, DIM); txt(ctx, "FT", x + w - 42, y + 11, 12, DIM);
          txt(ctx, "M " + (S.mach < 1 ? S.mach.toFixed(2).slice(1) : S.mach.toFixed(2)), x + 33, y + h - 62, 15, WHITE, "center", 700);
          if (S.agl < 2500) txt(ctx, "RA " + thou(S.agl), c, y + h - 62, 15, S.agl < 200 && !S.onGround && !S.gear ? AMBER : WHITE, "center", 700);      // (the radio height: only near the ground)
          txt(ctx, (S.vsi > 0 ? "+" : "") + Math.round(S.vsi / 50) * 50, x + w - 42, y + h - 62, 15, "#7fe0a0", "center", 700);
          // heading along the bottom
          ctx.save(); ctx.beginPath(); ctx.rect(x + 8, y + h - 46, w - 16, 36); ctx.clip(); ctx.fillStyle = "#0c1218"; ctx.fillRect(x + 8, y + h - 46, w - 16, 36);
          for (let d = Math.ceil((S.hdg - 50) / 10) * 10; d <= S.hdg + 50; d += 10) { const hx = c + (d - S.hdg) * 3.4; ctx.strokeStyle = "#dfe8f2"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx, y + h - 46); ctx.lineTo(hx, y + h - 39); ctx.stroke(); if (Math.abs(hx - c) > 26) txt(ctx, String((((d % 360) + 360) % 360) / 10), hx, y + h - 24, 14, "#dfe8f2"); }
          ctx.restore();
          ctx.fillStyle = "#0d1218"; ctx.strokeStyle = WHITE; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.rect(c - 24, y + h - 37, 48, 26); ctx.fill(); ctx.stroke(); txt(ctx, three(S.hdg), c, y + h - 23, 18, WHITE, "center", 700);
        }
        // ---- ND: the ground ahead of her, the airfields, the other traffic
        {
          const x = 356, ox = x + w / 2, oy = y + h - 54, nm = S.onGround ? 0.5 : 2, sc = 218 / (nm * 1852);
          const at = ground(ctx, "nd", x, y, w, h, ox, oy, sc, S, "rgba(3,7,10,.38)");
          fields(ctx, at, sc, x, y, w, h - 28, "#7fe3ff", 14);
          ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
          ctx.strokeStyle = "rgba(234,242,246,.5)"; ctx.lineWidth = 1.2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(ox, oy, 109, PI, TAU); ctx.stroke(); ctx.setLineDash([]);
          rose(ctx, ox, oy, 218, S.hdg, 46, WHITE, 14); ctx.restore();
          label(ctx, String(nm / 2), ox + 113, oy - 8, 12, WHITE, "left");
          traffic(ctx, at, S, x, y, w, h - 28, WHITE, 13);
          ownship(ctx, ox, oy, 12, WHITE); foot(ctx, x, y, w, h);
          label(ctx, "GS " + Math.round(S.gs), x + 10, y + 16, 15, WHITE, "left"); label(ctx, S.clock, x + w - 10, y + 16, 15, WHITE, "right"); label(ctx, three(S.hdg), ox, y + 16, 18, GREEN);
          const f = nearestField(S); if (f) label(ctx, f.code + "  " + three(f.brg) + "°  " + f.nm.toFixed(1) + " NM", x + 10, y + h - 14, 14, "#7fe3ff", "left");
          label(ctx, nm + " NM", x + w - 10, y + h - 14, 13, WHITE, "right");
        }
        // ---- EICAS: both engines, the fuel, what is wrong
        {
          const x = 692, L = S.eng, four = L.length > 2, mid = x + w / 2;      // (the A400M has four)
          const r = four ? 29 : 56, dy = four ? 84 : 104, cx = function (i) { return four ? x + 92 + i * 62 : x + 78 + i * 156; };
          for (let i = 0; i < L.length; i++) {
            const e = L[i]; dialFace(ctx, cx(i), y + dy, r, { min: 0, max: 110, step: four ? 50 : 20, sub: 10, numbers: !four, arcs: [[0, 98, "#2f7a3c"], [98, 110, "#8c2a1e"]], face: "#080b0f", bezel: "#232a33" });
            needle(ctx, cx(i), y + dy, r, e.n * 100 / 110, { color: engInk(e, "#e8f2f6"), w: four ? 0.09 : 0.055 });
            drum(ctx, cx(i), y + (four ? 128 : 143), 54, (e.n * 100).toFixed(1), engInk(e));
          }
          txt(ctx, SPOOL[S.engType] || "N1", four ? x + 10 : mid, y + dy, 14, CYAN, four ? "left" : "center", 700);
          [[four ? "EGT" : "EGT °C", function (e) { return String(Math.round(e.egt)); }, function (e) { return hotInk(e, S.engType); }], [four ? "KG/H" : "FF KG/H", function (e) { return thou(e.flow * S.kgH); }, null], [four ? "PSI" : "OIL PSI", function (e) { return String(Math.round(e.oil)); }, oilInk]].forEach(function (q, k) {
            const yy = y + (four ? 160 : 178) + k * (four ? 24 : 20); txt(ctx, q[0], four ? x + 10 : mid, yy, 13, CYAN, four ? "left" : "center");
            for (let i = 0; i < L.length; i++) txt(ctx, q[1](L[i]), four ? cx(i) : cx(i) - 22 + i * 44, yy, four ? 16 : 17, q[2] ? q[2](L[i]) : WHITE, "center", 700);
          });
          // (the fuel on the first line: it is the one you look for)
          txt(ctx, "FUEL KG", x + 10, y + 17, 13, CYAN, "left"); txt(ctx, thou(S.fuelKg), x + 164, y + 16, 21, fuelInk(S), "right", 700);
          txt(ctx, "LEFT", x + 184, y + 17, 13, CYAN, "left"); txt(ctx, S.fuelOut ? "0:00" : S.running ? hm(S.left) : "-:--", x + w - 10, y + 16, 19, fuelInk(S), "right", 700);
          tankBar(ctx, x + 10, y + 32, w - 20, 8, S);
          caution(ctx, x + 6, y + 238, w - 12, h - 244, [
            { text: "GEAR DN", on: S.gear, color: "#1f7a3a" }, { text: "FUEL LOW", on: S.fuelLow, color: S.fuelOut ? "#c8341f" : "#b9731a" }, { text: "STALL", on: S.stalled, color: "#c8341f" },
            { text: S.fire ? "ENG FIRE" : "ENG OUT", on: S.fire || engOut(S), color: "#c8341f" }, { text: "OVERSPEED", on: S.ias > S.vne, color: "#c8341f" }, { text: S.fuelLeak ? "FUEL LEAK" : "AIRFRAME", on: S.fuelLeak || S.hp < 0.45, color: "#c8341f" },
          ], 3);
        }
      },
    },

    // ---- BOMBER: heads-down by design. Four monochrome displays in the one
    // phosphor: flight, the ground ahead, engines with the fuel, the bay.
    bomber: {
      size: [1024, 384],
      base: function (ctx, W, H, PAL) {
        panelBackdrop(ctx, W, H, PAL);
        ["FLT", "NAV", "ENG", "STORES"].forEach(function (t, i) {
          const x = 20 + i * 250; screen(ctx, x, 26, 234, 334, { bezel: "#14181d", bg: "#03080a" });
          ctx.fillStyle = "rgba(127,233,225,.10)"; ctx.fillRect(x, 26, 234, 26); txt(ctx, t, x + 10, 40, 15, PAL.ink || "#7fe9e1", "left", 700);
        });
      },
      draw: function (ctx, W, H, S, PAL) {
        const ink = PAL.ink || "#7fe9e1", hi = "#d8fffb", dim = "#4f9f99", w = 234, y = 26, h = 334, X = function (i) { return 20 + i * 250; };
        const head = function (i, s, c) { txt(ctx, s, X(i) + w - 10, y + 14, 15, c || hi, "right", 700); };
        // ---- FLT
        {
          const x = X(0), c = x + w / 2;
          adi(ctx, c, y + 150, 78, S.pitch, S.roll, { square: true, halfW: 108, halfH: 92, mono: true, ink: ink, symbol: hi, pxPerDeg: 3.8 });
          head(0, S.clock);
          const box = function (bx, bw, v, l) { ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.strokeRect(bx, y + 266, bw, 30); txt(ctx, v, bx + bw / 2, y + 282, 21, hi, "center", 700); txt(ctx, l, bx + bw / 2, y + 256, 12, dim); };
          box(x + 8, 62, String(Math.round(S.ias)), "KT"); box(x + 78, 62, three(S.hdg), "HDG"); box(x + 148, 78, String(Math.round(S.alt)), "FT");
          txt(ctx, "V/S " + (S.vsi > 0 ? "+" : "") + Math.round(S.vsi / 50) * 50, x + 10, y + 316, 14, ink, "left"); txt(ctx, "AGL " + Math.round(S.agl), x + w - 10, y + 316, 14, S.agl < 300 && !S.onGround && !S.gear ? AMBER : ink, "right");
        }
        // ---- NAV: the ground itself, washed into the phosphor
        {
          const x = X(1), t = y + 26, hh = h - 26, ox = x + w / 2, oy = t + hh * 0.72, nm = S.onGround ? 1 : 3, sc = 196 / (nm * 1852);
          S.ox = ox; S.oy = oy;
          const at = ground(ctx, "nav", x, t, w, hh, ox, oy, sc, S, "rgba(3,10,12,.58)");
          ctx.save(); ctx.beginPath(); ctx.rect(x, t, w, hh); ctx.clip(); ctx.globalCompositeOperation = "color"; ctx.fillStyle = ink; ctx.fillRect(x, t, w, hh); ctx.globalCompositeOperation = "source-over";
          ctx.strokeStyle = "rgba(127,233,225,.45)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(ox, oy, 98, 0, TAU); ctx.stroke(); rose(ctx, ox, oy, 196, S.hdg, 32, ink, 14); ctx.restore();
          fields(ctx, at, sc, x, t, w, hh - 28, hi, 13); traffic(ctx, at, S, x, t, w, hh - 28, ink, 12); hostiles(ctx, at, S, x, t, w, hh - 28, 13);
          ownship(ctx, ox, oy, 11, hi); foot(ctx, x, t, w, hh); head(1, nm + " NM");
          const f = nearestField(S); if (f) label(ctx, f.code + " " + three(f.brg) + "/" + f.nm.toFixed(1), x + 8, y + h - 14, 14, hi, "left"); label(ctx, "GS " + Math.round(S.gs), x + w - 8, y + h - 14, 14, ink, "right");
        }
        // ---- ENG: a column an engine, then what they share
        {
          const x = X(2), L = S.eng, n = Math.max(1, L.length), pit = (w - 20) / n, bw = Math.min(26, pit - 7), t = y + 38, bh = 66;
          head(2, engOut(S) ? "ENG OUT" : S.fire ? "FIRE" : "N1 %", engOut(S) || S.fire ? RED : ink);
          for (let i = 0; i < L.length; i++) {
            const e = L[i], c = x + 10 + pit * (i + 0.5), k = clamp(e.n / 1.1, 0, 1), col = e.fire ? RED : !e.lit || e.health < 0.75 ? AMBER : ink;
            ctx.fillStyle = "#0a1618"; ctx.fillRect(c - bw / 2, t, bw, bh); ctx.fillStyle = col; ctx.fillRect(c - bw / 2, t + bh * (1 - k), bw, bh * k); ctx.strokeStyle = dim; ctx.lineWidth = 1; ctx.strokeRect(c - bw / 2, t, bw, bh);
            txt(ctx, String(i + 1), c, t + bh + 11, 12, dim); txt(ctx, String(Math.round(e.n * 100)), c, t + bh + 29, n > 4 ? 13 : 17, col === ink ? hi : col, "center", 700);
          }
          let hot = 0, oil = 1e9; for (const e of L) { hot = Math.max(hot, e.egt); oil = Math.min(oil, e.oil); }
          txt(ctx, "EGT MAX °C", x + 10, t + bh + 54, 13, dim, "left"); txt(ctx, String(Math.round(hot)), x + w - 10, t + bh + 54, 17, hot > (HOT[S.engType] || 930) ? RED : hi, "right", 700);
          txt(ctx, "OIL MIN PSI", x + 10, t + bh + 75, 13, dim, "left"); txt(ctx, L.length ? String(Math.round(oil)) : "--", x + w - 10, t + bh + 75, 17, oilLow(S) ? RED : hi, "right", 700);
          ctx.strokeStyle = "#1d3a3a"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x + 8, t + bh + 91); ctx.lineTo(x + w - 8, t + bh + 91); ctx.stroke();
          const fy = t + bh + 110; txt(ctx, "FUEL LB", x + 10, fy, 13, dim, "left"); txt(ctx, thou(lb(S.fuelKg)), x + w - 10, fy, 21, fuelInk(S, hi), "right", 700);
          tankBar(ctx, x + 10, fy + 16, w - 20, 11, S, ink);
          txt(ctx, "FLOW LB/H", x + 10, fy + 46, 13, dim, "left"); txt(ctx, thou(lb(S.flowKg)), x + w - 10, fy + 46, 16, hi, "right", 700);
          txt(ctx, S.fuelOut ? "TANKS DRY" : "DRY AT", x + 10, fy + 70, 13, S.fuelOut ? RED : dim, "left"); txt(ctx, S.emptyAt || "--:--", x + w - 10, fy + 70, 16, fuelInk(S, hi), "right", 700);
        }
        // ---- STORES: the racks as they are, the one selected lit; then the lamps
        {
          const x = X(3), rows = S.stores.map(function (q) { return [q.name, q.n, q.sel]; });
          if (S.maxAmmo > 0) rows.push([String(S.wpn).split(" ")[0], S.ammo, false], ["FLARES", S.flares, false]);
          head(3, S.bayOpen ? "BAY OPEN" : rows.length ? "BAY SHUT" : "EMPTY", S.bayOpen ? AMBER : ink);
          const rh = Math.min(26, 190 / Math.max(1, rows.length));
          rows.forEach(function (r, i) {
            const yy = y + 48 + rh * i + rh / 2 - 8; if (r[2]) { ctx.fillStyle = "rgba(127,233,225,.20)"; ctx.fillRect(x + 6, yy - rh / 2, w - 12, rh - 1); ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.strokeRect(x + 6, yy - rh / 2, w - 12, rh - 1); }
            txt(ctx, r[0], x + 14, yy, 15, r[1] ? ink : dim, "left", 700); txt(ctx, String(r[1]), x + w - 14, yy, 17, r[1] ? hi : dim, "right", 700);
          });
          caution(ctx, x + 6, y + 240, w - 12, h - 246, [
            { text: "GEAR DN", on: S.gear, color: "#1f7a3a" }, { text: "FUEL LOW", on: S.fuelLow, color: S.fuelOut ? "#c8341f" : "#b9731a" }, { text: "STALL", on: S.stalled, color: "#c8341f" }, { text: "MISSILE", on: S.inbound, color: "#c8341f" },
            { text: S.fire ? "ENG FIRE" : "OIL PRESS", on: S.fire || oilLow(S), color: "#c8341f" }, { text: S.fuelLeak ? "FUEL LEAK" : "AIRFRAME", on: S.fuelLeak || S.hp < 0.45, color: "#c8341f" }]);
        }
      },
    },

    // ---- PROP / GA: the six-pack in its standard T on the left, the engine
    // cluster and the clock on the right, the annunciators under them. All
    // round, all with hands, as in a Cessna.
    prop: {
      size: [1024, 512],
      base: function (ctx, W, H, PAL) {
        panelBackdrop(ctx, W, H, PAL);
        const R = 98, xs = [118, 330, 542], ys = [128, 340], o = { face: PAL.dialFace, bezel: PAL.bezel };
        dialFace(ctx, xs[0], ys[0], R, Object.assign({ min: 0, max: 240, step: 40, sub: 10, label: "AIRSPEED KT", arcs: [[40, 90, "#c8ccd2"], [90, 180, "#2f7a3c"], [180, 207, "#a8862a"]], redline: 207 }, o));
        dialFace(ctx, xs[2], ys[0], R, Object.assign({ min: 0, max: 10, step: 1, sub: 0.2, a0: -90 * D2R, a1: 270 * D2R, label: "ALT FT" }, o));
        const r = 68, gx = [748, 920], gy = [96, 252, 408];
        dialFace(ctx, gx[0], gy[0], r, Object.assign({ min: 0, max: 30, step: 5, sub: 1, label: "RPM x100", arcs: [[19, 26, "#2f7a3c"]], redline: 27 }, o));
        clockFace(ctx, gx[1], gy[0], r, PAL);
        dialFace(ctx, gx[0], gy[1], r, Object.assign({ min: 0, max: 60, step: 10, sub: 5, label: "FUEL GAL", arcs: [[0, 8.4, "#8c2a1e"]] }, o));
        dialFace(ctx, gx[1], gy[1], r, Object.assign({ min: 0, max: 6, step: 1, sub: 0.5, label: "FLOW GPH", arcs: [[1, 5, "#2f7a3c"]] }, o));
        dialFace(ctx, gx[0], gy[2], r, Object.assign({ min: 0, max: 100, step: 25, sub: 5, label: "OIL PSI", arcs: [[25, 85, "#2f7a3c"], [0, 22, "#8c2a1e"]] }, o));
        dialFace(ctx, gx[1], gy[2], r, Object.assign({ min: 0, max: 1000, step: 200, sub: 50, label: "EGT °C x100", fmt: function (v) { return String(v / 100); }, arcs: [[400, 800, "#2f7a3c"]], redline: 850 }, o));
      },
      draw: function (ctx, W, H, S, PAL) {
        const R = 98, xs = [118, 330, 542], ys = [128, 340], e = S.eng[0] || { n: 0, egt: 0, oil: 0 }, face = PAL.dialFace, bez = PAL.bezel;
        needle(ctx, xs[0], ys[0], R, S.ias / 240, {});
        adi(ctx, xs[1], ys[0], R - 2, S.pitch, S.roll, {}); ctx.strokeStyle = bez; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(xs[1], ys[0], R, 0, TAU); ctx.stroke();
        // three hands: hundreds (long), thousands, tens of thousands
        const A2 = { a0: -90 * D2R, a1: 270 * D2R };
        needle(ctx, xs[2], ys[0], R, clamp(S.alt / 100000, 0, 1), Object.assign({ color: "#aab4c0", len: 0.34, w: 0.12, hub: false }, A2));
        needle(ctx, xs[2], ys[0], R, ((S.alt / 10000) % 1), Object.assign({ color: "#e2e7ee", len: 0.56, w: 0.09, hub: false }, A2));
        needle(ctx, xs[2], ys[0], R, ((S.alt / 1000) % 1), Object.assign({ len: 0.86, w: 0.045 }, A2));
        turnCoord(ctx, xs[0], ys[1], R, S.turn, S.slip, { face: face, bezel: bez });
        compassCard(ctx, xs[1], ys[1], R, S.hdg, { face: face, bezel: bez, digital: false });
        vsi(ctx, xs[2], ys[1], R, S.vsi, { face: face, bezel: bez, label: "x100 FPM" });
        const r = 68, gx = [748, 920], gy = [96, 252, 408];
        needle(ctx, gx[0], gy[0], r, S.rpm / 3000, {});
        if (S.hands) hands(ctx, gx[1], gy[0], r, S.hands);
        needle(ctx, gx[0], gy[1], r, gal(S.fuelL) / 60, { color: S.fuelLow ? "#ff9b6a" : "#ffffff" });
        needle(ctx, gx[1], gy[1], r, gal(S.flowL) / 6, {});
        needle(ctx, gx[0], gy[2], r, e.oil / 100, {});
        needle(ctx, gx[1], gy[2], r, e.egt / 1000, {});
        caution(ctx, 26, 456, 608, 32, [
          { text: "LOW FUEL", on: S.fuelLow, color: S.fuelOut ? "#c8341f" : "#b9731a" }, { text: "OIL PRESS", on: e.oil < 20, color: "#c8341f" }, { text: "STALL", on: S.stalled, color: "#c8341f" },
          { text: S.fire ? "FIRE" : "FUEL LEAK", on: S.fire || S.fuelLeak, color: "#c8341f" }, { text: "AIRFRAME", on: S.hp < 0.45, color: "#c8341f" }], 5);
      },
    },
  };
  CBZ.cockpitLayouts = LAYOUTS;

  // a number in a little window on a dial
  function drum(ctx, x, y, w, s, ink) { ctx.fillStyle = "#05080b"; ctx.strokeStyle = "#5b6672"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.rect(x - w / 2, y - 9, w, 18); ctx.fill(); ctx.stroke(); txt(ctx, s, x, y + 1, 15, ink || "#ffffff", "center", 700); }
  // the clock in the panel: a dial of twelve and the two hands of the one clock (core/daynight.js)
  function clockFace(ctx, cx, cy, r, PAL) {
    dialFace(ctx, cx, cy, r, { numbers: false, min: 0, max: 60, step: 5, sub: 1, a0: -90 * D2R, a1: 270 * D2R, face: PAL.dialFace, bezel: PAL.bezel });
    for (let k = 1; k <= 12; k++) { const t = (k * 30 - 90) * D2R; txt(ctx, String(k), cx + Math.cos(t) * r * 0.57, cy + Math.sin(t) * r * 0.57, r * 0.19, "#e6edf5"); }
  }
  function hands(ctx, cx, cy, r, H) {
    const one = function (a, len, w) { ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(-w, r * 0.14); ctx.lineTo(-w * 0.7, -len); ctx.lineTo(0, -len - w * 1.6); ctx.lineTo(w * 0.7, -len); ctx.lineTo(w, r * 0.14); ctx.closePath(); ctx.fill(); ctx.restore(); };
    one(H.h, r * 0.42, r * 0.055); one(H.m, r * 0.7, r * 0.038);
    ctx.fillStyle = "#20262e"; ctx.beginPath(); ctx.arc(cx, cy, r * 0.075, 0, TAU); ctx.fill();
  }
  // the aeroplane on her stores page, from above; each type by the shape of its wing
  const PLAN = {
    trap: [[0, -84], [15, -44], [18, -8], [76, 28], [76, 44], [21, 40], [18, 56], [44, 74], [44, 84], [10, 80]],
    delta: [[0, -84], [10, -48], [30, -34], [30, -28], [13, -26], [16, -10], [78, 58], [78, 68], [18, 70], [12, 84]],
    swept: [[0, -84], [12, -50], [20, -30], [20, -6], [64, 34], [64, 46], [18, 32], [12, 50], [34, 74], [34, 82], [7, 78]],
  };
  function planform(ctx, x, y, id) {
    const P = PLAN[id === "rafale" ? "delta" : id === "harrier" ? "swept" : "trap"];
    ctx.strokeStyle = "#4d8ba1"; ctx.fillStyle = "#08131a"; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.beginPath(); ctx.moveTo(x + P[0][0], y + P[0][1]);
    for (let i = 1; i < P.length; i++) ctx.lineTo(x + P[i][0], y + P[i][1]);
    for (let i = P.length - 1; i > 0; i--) ctx.lineTo(x - P[i][0], y + P[i][1]);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // one missile on the page: solid while she has it, an outline when it has gone
  function dart(ctx, x, y, k, on) {
    ctx.strokeStyle = on ? CYAN : "#2a4a57"; ctx.fillStyle = CYAN; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(x, y - k); ctx.lineTo(x + 2.6, y - k + 5); ctx.lineTo(x + 2.6, y + k - 6); ctx.lineTo(x + 6.5, y + k); ctx.lineTo(x - 6.5, y + k); ctx.lineTo(x - 2.6, y + k - 6); ctx.lineTo(x - 2.6, y - k + 5); ctx.closePath();
    if (on) ctx.fill(); ctx.stroke();
  }

  // ============================================================
  //  HEAD-UP SYMBOLOGY — the fighter's combining glass. Drawn on its own
  //  transparent canvas, green on nothing, and mapped to a small pane in
  //  front of the pilot's eye. Everything here is boresight-referenced:
  //  the pitch ladder and velocity vector move with the aircraft, the gun
  //  cross does not. That relationship IS the instrument.
  // ============================================================
  function hudDraw(ctx, W, H, S, o) {
    o = o || {};
    const ink = o.ink || "#7dff9e";
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.lineWidth = 2.4; ctx.strokeStyle = ink; ctx.fillStyle = ink;
    const cx = W / 2, cy = H / 2;
    // ---- pitch ladder + horizon, rolled and pitched about boresight ----
    const pxPerDeg = H / 34;
    // ON A HELMET the pane turns with the head: the aircraft's marks (ladder,
    // velocity vector, gun cross) slide the other way so they stay on the
    // aircraft's line; the boxes and the heading tape stay on the visor.
    // Looking left (+yaw) puts the nose to the right of view, looking up puts
    // it below.
    const bx = o.hmd ? clamp((o.lookYaw || 0) * 57.29578 * pxPerDeg, -W, W) : 0;
    const by = o.hmd ? clamp((o.lookPitch || 0) * 57.29578 * pxPerDeg, -H, H) : 0;
    ctx.save();
    ctx.beginPath(); ctx.rect(W * 0.06, H * 0.06, W * 0.88, H * 0.88); ctx.clip();
    ctx.translate(cx + bx, cy + by); ctx.rotate(-S.roll);
    const off = S.pitch * pxPerDeg;
    ctx.beginPath();
    ctx.moveTo(-W * 0.46, off); ctx.lineTo(-W * 0.1, off);
    ctx.moveTo(W * 0.1, off); ctx.lineTo(W * 0.46, off);
    ctx.stroke();
    for (let d = -60; d <= 60; d += 5) {
      if (!d) continue;
      const y = off - d * pxPerDeg;
      if (Math.abs(y) > H * 0.52) continue;
      const half = (d % 10 === 0) ? W * 0.15 : W * 0.09;
      ctx.beginPath();
      if (d < 0) ctx.setLineDash([7, 6]);
      ctx.moveTo(-half, y); ctx.lineTo(-half * 0.35, y);
      ctx.lineTo(-half * 0.35, y + (d > 0 ? 8 : -8));
      ctx.moveTo(half, y); ctx.lineTo(half * 0.35, y);
      ctx.lineTo(half * 0.35, y + (d > 0 ? 8 : -8));
      ctx.stroke(); ctx.setLineDash([]);
      if (d % 10 === 0) {
        txt(ctx, String(Math.abs(d)), -half - 16, y, 15, ink);
        txt(ctx, String(Math.abs(d)), half + 16, y, 15, ink);
      }
    }
    ctx.restore();
    // ---- velocity vector: where the jet is actually GOING, not pointing.
    // The gap between it and the boresight cross is the whole point of a HUD.
    const vvx = cx + bx + clamp(S.slipDeg, -14, 14) * pxPerDeg;
    const vvy = cy + by + clamp(S.aoa, -18, 18) * pxPerDeg;
    ctx.beginPath();
    ctx.arc(vvx, vvy, 11, 0, TAU);
    ctx.moveTo(vvx - 11, vvy); ctx.lineTo(vvx - 26, vvy);
    ctx.moveTo(vvx + 11, vvy); ctx.lineTo(vvx + 26, vvy);
    ctx.moveTo(vvx, vvy - 11); ctx.lineTo(vvx, vvy - 22);
    ctx.stroke();
    // ---- boresight gun cross (fixed to the airframe) ----
    ctx.beginPath();
    ctx.moveTo(cx + bx - 16, cy + by - H * 0.2); ctx.lineTo(cx + bx + 16, cy + by - H * 0.2);
    ctx.moveTo(cx + bx, cy + by - H * 0.2 - 12); ctx.lineTo(cx + bx, cy + by - H * 0.2 + 12);
    ctx.stroke();
    // ---- speed box (left) / altitude box (right) ----
    ctx.lineWidth = 2;
    ctx.strokeRect(W * 0.09, cy - 17, 92, 34);
    txt(ctx, String(S.ias | 0), W * 0.09 + 46, cy, 25, ink, "center", 700);
    txt(ctx, "M " + S.mach.toFixed(2), W * 0.09 + 46, cy - 30, 14, ink);
    txt(ctx, "G " + S.g.toFixed(1), W * 0.09 + 46, cy + 30, 14, ink);
    ctx.strokeRect(W * 0.91 - 108, cy - 17, 108, 34);
    txt(ctx, String(S.alt | 0), W * 0.91 - 54, cy, 25, ink, "center", 700);
    txt(ctx, "R " + (S.agl | 0), W * 0.91 - 54, cy + 30, 14, ink);
    // ---- heading tape across the top ----
    ctx.save();
    ctx.beginPath(); ctx.rect(W * 0.22, H * 0.06, W * 0.56, 34); ctx.clip();
    for (let d = -50; d <= 50; d += 10) {
      const hh = Math.round((S.hdg + d) / 10) * 10;
      const hx = cx + (hh - S.hdg) * (W * 0.0075);
      ctx.beginPath(); ctx.moveTo(hx, H * 0.06 + 20); ctx.lineTo(hx, H * 0.06 + 30); ctx.stroke();
      txt(ctx, ("00" + (((hh % 360) + 360) % 360)).slice(-3).slice(0, 2), hx, H * 0.06 + 10, 14, ink);
    }
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(cx, H * 0.06 + 40); ctx.lineTo(cx - 7, H * 0.06 + 32); ctx.lineTo(cx + 7, H * 0.06 + 32);
    ctx.closePath(); ctx.fill();
    // ---- AoA bracket on the left rail (on-speed indexer) ----
    const ay = cy + clamp(-S.aoa * 4, -70, 70);
    ctx.beginPath();
    ctx.moveTo(W * 0.055, ay - 9); ctx.lineTo(W * 0.035, ay); ctx.lineTo(W * 0.055, ay + 9);
    ctx.stroke();
    // ---- mode line + warnings ----
    txt(ctx, o.mode || "NAV", cx, H * 0.9, 16, ink);
    if (S.stalled) txt(ctx, "STALL", cx, H * 0.78, 30, "#ff6a4a", "center", 800);
    else if (S.gear) txt(ctx, "GEAR DOWN", cx, H * 0.78, 18, ink);
    if (S.maxAmmo > 0) txt(ctx, "MSL " + S.ammo, W * 0.09 + 46, H * 0.82, 16, ink);
    if (S.hasGun) txt(ctx, "GUN " + S.gun, W * 0.09 + 46, H * 0.82 + 20, 16, ink);
    // the fuel in thousands of pounds, as she shows it on the visor
    if (S.fuelCapKg > 0) txt(ctx, (S.fuelLow ? "FUEL " : "F ") + (S.fuelKg * 2.20462 / 1000).toFixed(1), W * 0.91 - 54, H * 0.82, 16, S.fuelLow ? "#ffb648" : ink);
    if (S.lock) txt(ctx, "LOCK", cx, H * 0.7, 20, "#ffd166", "center", 800);
    ctx.restore();
  }
  CBZ.cockpitHudDraw = hudDraw;

  // ============================================================
  //  BASE-CACHE — furniture is painted once. Layout authors get this for
  //  free: write base() and draw(), and the expensive half never re-runs.
  // ============================================================
  const told = {};      // (a layout that throws says so once: it used to leave the glass half drawn and say nothing)
  CBZ.cockpitPaintPanel = function (ctx, base, W, H, S, PAL, layoutId) {
    const L = LAYOUTS[layoutId] || LAYOUTS.prop;
    S = normalizeState(S);
    if (base) ctx.drawImage(base, 0, 0);
    else { ctx.clearRect(0, 0, W, H); L.base(ctx, W, H, PAL || {}); }
    try { L.draw(ctx, W, H, S, PAL || {}); } catch (e) { if (!told[layoutId]) { told[layoutId] = true; console.error("[cockpit] panel " + layoutId, e); } }
  };
  CBZ.cockpitPaintBase = function (ctx, W, H, PAL, layoutId) {
    const L = LAYOUTS[layoutId] || LAYOUTS.prop;
    ctx.clearRect(0, 0, W, H);
    try { L.base(ctx, W, H, PAL || {}); } catch (e) {}
  };
  // The canvas each layout was composed for. cockpit.js asks the LAYOUT how
  // big it wants to be rather than every airframe declaring a texture size —
  // one less number an airframe author has to invent.
  CBZ.cockpitLayoutSize = function (layoutId) {
    const L = LAYOUTS[layoutId] || LAYOUTS.prop;
    return { w: (L.size && L.size[0]) || 1024, h: (L.size && L.size[1]) || 384 };
  };
  CBZ.cockpitHasLayout = function (layoutId) { return !!LAYOUTS[layoutId]; };
})();
