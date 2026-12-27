/* ============================================================
   workers/loadscene.js: THE PICTURES OF THE LOADING SCREEN, and
   the thread that draws them (core/loadscreen.js is the card).

   A world build holds the page's thread for seconds. This file
   runs beside it, owns the two canvases of the card (the picture,
   and the line with its number) and goes on drawing. A browser
   that cannot give a canvas to a worker loads it as a script, and
   the page draws the same picture whenever it has a turn.

   A picture is SCENES[game](W, H) -> draw(c, t, p): made once for
   a size in CSS pixels, then drawn from the clock alone (t, in
   seconds) and from how far the load is (p, 0..1). It keeps
   nothing between two frames, so two pages at the same moment show
   the same one. What matters stands above two thirds of the
   height; the name is below, left. No bitmaps.
============================================================ */
(function () {
  "use strict";
  // ======================================================================
  //  HOW FAR. One stretch of the line: from f0 to f1, expected to take d ms.
  //  The first four fifths go by as fast as expected; after that it slows
  //  and goes on slowing: 87% of the stretch at twice the time, 94% at six
  //  times, 97% at twenty. core/loadscreen.js reckons with the same curve.
  // ======================================================================
  function along(s, now) {
    const w = s.f1 - s.f0,
      u = (now - s.since) / (s.d || 1);
    if (!(s.d > 0)) return s.f1;
    if (s.end) return s.f0 + w * (u >= 1 ? 1 : u * (2 - u));
    return s.f0 + w * (u <= 0 ? 0 : u < 1 ? 0.8 * u : 1 - 0.2 * Math.pow(0.1 + 0.9 * u, -0.7));
  }

  // ======================================================================
  //  THE PICTURES. Each is made for a size and gives back draw(c, t, p):
  //     t seconds, p how far the load is. Sizes in CSS pixels. What matters
  //     stands above two thirds of the height; the name is below, left.
  // ======================================================================
  const TAU = Math.PI * 2,
    sin = Math.sin,
    cos = Math.cos,
    abs = Math.abs,
    min = Math.min,
    max = Math.max;
  const clamp = function (v, a, b) {
    return v < a ? a : v > b ? b : v;
  };
  const mix = function (a, b, k) {
    return a + (b - a) * k;
  };
  const ease = function (k) {
    k = clamp(k, 0, 1);
    return k * k * (3 - 2 * k);
  };
  const frac = function (v) {
    return v - Math.floor(v);
  };
  const hash = function (n) {
    return frac(sin(n * 127.1 + 11.7) * 43758.5453);
  };
  function rng(s) {
    return function () {
      return (s = (s * 16807) % 2147483647) / 2147483647;
    };
  }
  // Every canvas here is drawn by this thread itself, not by the graphics chip: that one has the game's programs and
  // first pictures to make, and what this thread asks of it would stand in the same line.
  const CPU = { willReadFrequently: true };
  function sheet(w, h, paint) {
    const s =
      typeof OffscreenCanvas === "function"
        ? new OffscreenCanvas(w | 0, h | 0)
        : Object.assign(document.createElement("canvas"), { width: w | 0, height: h | 0 });
    const c = s.getContext("2d", CPU);
    if (paint) paint(c);
    return s;
  }
  function down(c, y0, y1) {
    const g = c.createLinearGradient(0, y0, 0, y1);
    for (let i = 3; i < arguments.length; i += 2) g.addColorStop(arguments[i], arguments[i + 1]);
    return g;
  }
  function glow(c, x, y, r, rgb, a) {
    if (!(a > 0.004) || !(r > 0)) return;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(" + rgb + "," + a + ")");
    g.addColorStop(0.35, "rgba(" + rgb + "," + a * 0.38 + ")");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function light(c, f) {
    c.globalCompositeOperation = "lighter";
    f();
    c.globalCompositeOperation = "source-over";
  }
  function poly(c, a) {
    c.moveTo(a[0], a[1]);
    for (let i = 2; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]);
    c.closePath();
  }
  function shape(c, col, a) {
    c.fillStyle = col;
    c.beginPath();
    poly(c, a);
    c.fill();
  }
  // a cone of light from (x, y) along the angle a (0: right), so long and so wide at its end
  function cone(c, x, y, a, len, half, rgb, k) {
    const ex = x + cos(a) * len,
      ey = y + sin(a) * len,
      g = c.createRadialGradient(x, y, 0, x, y, len);
    g.addColorStop(0, "rgba(" + rgb + "," + k + ")");
    g.addColorStop(0.5, "rgba(" + rgb + "," + k * 0.4 + ")");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(ex - sin(a) * half, ey + cos(a) * half);
    c.lineTo(ex + sin(a) * half, ey - cos(a) * half);
    c.closePath();
    c.fill();
  }
  function limb(c, x, y, l, w, a) {
    // a bar that hangs from (x, y); a > 0 swings it to the right
    const s = sin(a),
      k = cos(a),
      hx = (k * w) / 2,
      hy = (-s * w) / 2,
      ex = x + s * l,
      ey = y + k * l;
    c.moveTo(x - hx, y - hy);
    c.lineTo(x + hx, y + hy);
    c.lineTo(ex + hx, ey + hy);
    c.lineTo(ex - hx, ey - hy);
    c.closePath();
  }
  // somebody of these games' own build, square head and square shoulders: his feet at (x, y), h tall, facing f.
  // step: how far on in his stride (null: he stands); arm: how far his arms are raised (null: they swing)
  function man(c, x, y, h, f, step, arm) {
    const st = step == null,
      sw = st ? 0 : sin(step) * 0.52,
      hip = y - h * 0.43,
      sh = y - h * 0.775 - (st ? 0 : abs(cos(step)) * h * 0.012);
    c.beginPath();
    limb(c, x - h * (st ? 0.065 : 0), hip, h * 0.435, h * 0.115, st ? -0.05 : sw);
    limb(c, x + h * (st ? 0.065 : 0), hip, h * 0.435, h * 0.115, st ? 0.05 : -sw);
    c.rect(x - h * 0.125, sh, h * 0.25, h * 0.36);
    c.rect(x - h * 0.1 + f * h * 0.015, sh - h * 0.225, h * 0.2, h * 0.205);
    c.rect(x - h * 0.05 + f * h * 0.01, sh - h * 0.04, h * 0.1, h * 0.05);
    if (arm == null) {
      limb(c, x - f * h * 0.02, sh + h * 0.03, h * 0.35, h * 0.085, -sw);
      limb(c, x + f * h * 0.02, sh + h * 0.03, h * 0.35, h * 0.085, sw);
    } else {
      limb(c, x + f * h * 0.03, sh + h * 0.05, h * 0.3, h * 0.085, f * arm);
      limb(c, x + f * h * 0.08, sh + h * 0.07, h * 0.3, h * 0.085, f * (arm - 0.18));
    }
    c.fill();
  }

  const SCENES = {
    /* THE CELL. From the bunk: the bars, the corridor, one lamp that swings on its flex. The shadows of the bars
       turn on the floor with it, a guard goes by with his torch, and the door slides open as the load goes on. */
    escape: function (W, H) {
      const wide = W > H,
        fy = H * 0.68,
        wy = H * 0.55,
        b = max(20, min(W / 15, H / 11)),
        bw = b * 0.24;
      const x0 = W * (wide ? 0.4 : 0.24),
        n = Math.max(4, Math.round((W * (wide ? 0.25 : 0.52)) / b)),
        x1 = x0 + n * b;
      return function (c, t, p) {
        const lx = W * (wide ? 0.62 : 0.55) + sin(t * 1.15) * W * 0.045,
          ly = H * 0.13,
          f = 0.9 + 0.1 * hash(Math.floor(t * 9)) * (hash(Math.floor(t * 0.7)) > 0.6 ? 1 : 0.2);
        const open = ease(p) * n * b * 0.96;
        // the corridor
        c.fillStyle = down(c, 0, wy, 0, "#0b1017", 0.3, "#1a222c", 1, "#131a22");
        c.fillRect(0, 0, W, wy);
        c.fillStyle = "rgba(74,112,104,.22)";
        c.fillRect(0, H * 0.31, W, wy - H * 0.31);
        c.fillStyle = "rgba(150,190,176,.16)";
        c.fillRect(0, H * 0.31, W, max(1, H * 0.003));
        c.fillStyle = down(c, wy, fy, 0, "#0d1218", 1, "#1b2129");
        c.fillRect(0, wy, W, fy - wy);
        c.fillStyle = "#070b10";
        for (let i = -1; i < 4; i++) {
          const w = min(W * 0.17, H * 0.2),
            x = W * 0.09 + i * w * 2.05;
          c.fillRect(x, H * 0.17, w, wy - H * 0.17);
        }
        c.fillStyle = "rgba(120,140,155,.17)";
        for (let i = -1; i < 4; i++) {
          const w = min(W * 0.17, H * 0.2),
            x = W * 0.09 + i * w * 2.05;
          for (let k = 1; k < 7; k++) c.fillRect(x + (k * w) / 7, H * 0.17, 1.4, wy - H * 0.17);
          c.fillRect(x, H * 0.36, w, 1.6);
        }
        light(c, function () {
          glow(c, lx, ly, max(W, H) * 0.62, "255,168,86", 0.5 * f);
          glow(c, lx, ly, H * 0.13, "255,226,176", 0.75 * f);
          glow(c, lx, fy, W * 0.5, "255,166,84", 0.26 * f);
          glow(c, lx + (lx - W * 0.6) * 0.5, wy + (fy - wy) * 0.4, W * 0.34, "255,164,80", 0.24 * f);
        });
        // the lamp
        c.strokeStyle = "#05070a";
        c.lineWidth = max(1.5, H * 0.004);
        c.beginPath();
        c.moveTo(W * (wide ? 0.62 : 0.55), 0);
        c.lineTo(lx, ly);
        c.stroke();
        shape(c, "#05070a", [
          lx - H * 0.045,
          ly,
          lx - H * 0.018,
          ly - H * 0.028,
          lx + H * 0.018,
          ly - H * 0.028,
          lx + H * 0.045,
          ly,
        ]);
        c.fillStyle = "rgba(255,238,206," + f + ")";
        c.fillRect(lx - H * 0.02, ly, H * 0.04, H * 0.011);
        // the guard on his round, and his torch
        const g = frac(t / 13 + 0.62) * 2 - 0.5,
          gx = mix(W * 1.05, -W * 0.05, g),
          gh = min(H * 0.42, W * 0.8),
          gy = fy - (fy - wy) * 0.35;
        if (g > -0.2 && g < 1.2) {
          c.save(); // (his shadow, away from the lamp, on the wall alone)
          c.beginPath();
          c.rect(0, 0, W, wy);
          c.clip();
          c.fillStyle = "rgba(4,7,11,.34)";
          man(c, gx + (gx - lx) * 0.42 - W * 0.05, gy + H * 0.05, gh * 1.3, -1, -t * 5.2, null);
          c.restore();
          c.fillStyle = "#05080c";
          man(c, gx, gy, gh, -1, -t * 5.2, null);
          c.fillRect(gx - gh * 0.12, gy - gh * 1.03, gh * 0.22, gh * 0.055); // his cap and its peak
          c.fillRect(gx - gh * 0.19, gy - gh * 0.985, gh * 0.12, gh * 0.022);
          c.fillRect(gx - gh * 0.135, gy - gh * 0.455, gh * 0.27, gh * 0.045); // his belt
          c.fillRect(gx + gh * 0.03, gy - gh * 0.43, gh * 0.07, gh * 0.14);
          const near = clamp(1 - abs(gx - lx) / (W * 0.5), 0, 1) * f,
            rim = gx < lx ? gh * 0.122 : -gh * 0.137;
          c.fillStyle = "rgba(255,190,116," + 0.75 * near + ")";
          c.fillRect(gx + rim, gy - gh * 0.77, gh * 0.015, gh * 0.33);
          c.fillRect(gx + rim * 0.86 - gh * 0.012, gy - gh * 0.97, gh * 0.013, gh * 0.18);
          light(c, function () {
            cone(c, gx - gh * 0.17, gy - gh * 0.42, Math.PI - 0.22 + sin(t * 1.9) * 0.12, W * 0.5, H * 0.09, "214,232,255", 0.34);
          });
        }
        // the cell's floor: the light that comes in, and what stands in it
        c.fillStyle = down(c, fy, H, 0, "#141a21", 1, "#05070a");
        c.fillRect(0, fy, W, H - fy);
        c.save();
        c.beginPath();
        c.rect(0, fy, W, H - fy);
        c.clip();
        light(c, function () {
          glow(c, lx, fy, W * 0.6, "255,166,84", 0.42 * f);
        });
        c.restore();
        c.fillStyle = "#030507";
        c.fillRect(0, fy - H * 0.004, W, H * 0.014);
        const fall = (H - fy) * 1.15,
          k = 1.5,
          bars = function (x, w, a) {
            const e = x + (x - lx) * k;
            c.fillStyle = "rgba(3,5,8," + a + ")";
            c.beginPath();
            poly(c, [x, fy, x + w, fy, e + w * 2.4, fy + fall, e, fy + fall]);
            c.fill();
          };
        for (let x = x0 - b * Math.ceil(x0 / b); x < W + b; x += b) if (x < x0 - 1 || x > x1 - 1) bars(x, bw, 0.72);
        for (let i = 0; i <= n; i++) bars(x0 + i * b - open, bw, 0.72);
        // the bars, lit on the side of the lamp
        const bar = function (x, w) {
          const r = x + w / 2 < lx,
            d = clamp(1 - abs(x - lx) / (W * 0.62), 0.12, 1);
          c.fillStyle = "#07090d";
          c.fillRect(x, 0, w, fy);
          c.fillStyle = "rgba(255,186,110," + 0.62 * d * f + ")";
          c.fillRect(r ? x + w * 0.72 : x + w * 0.06, 0, w * 0.2, fy);
        };
        const rail = function (xa, xb, y, h) {
          c.fillStyle = "#07090d";
          c.fillRect(xa, y, xb - xa, h);
          c.fillStyle = "rgba(255,186,110,.22)";
          c.fillRect(xa, y, xb - xa, max(1, h * 0.14));
        };
        for (let x = x0 - b * Math.ceil(x0 / b); x < W + b; x += b) if (x < x0 - 1 || x > x1 - 1) bar(x, bw);
        for (const y of [0.075, 0.4]) {
          rail(0, x0 + bw, H * y, H * 0.026);
          rail(x1, W, H * y, H * 0.026);
        }
        rail(0, W, H * 0.02, H * 0.02);
        const d0 = x0 - open;
        for (let i = 0; i <= n; i++) bar(d0 + i * b - bw * 0.15, bw * (i === 0 || i === n ? 1.5 : 1.1));
        for (const y of [0.09, 0.415]) rail(d0, d0 + n * b + bw, H * y, H * 0.032);
        const kx = d0 + (n - 1) * b;
        c.fillStyle = "#0a0d12";
        c.fillRect(kx, H * 0.36, b * 1.12, H * 0.14);
        c.fillStyle = "rgba(255,186,110,.3)";
        c.fillRect(kx, H * 0.36, b * 1.12, 1.5);
        c.fillStyle = "#020304";
        c.fillRect(kx + b * 0.44, H * 0.42, b * 0.2, H * 0.03);
      };
    },

    /* THE STORM. With the load its front comes over the island, the sea stands up behind it and the mountain opens. */
    survival: function (W, H) {
      const hz = H * 0.55,
        r = rng(77),
        cw = W * 1.5,
        ch = H * 0.5,
        q = 0.5;
      const cloud = sheet(cw * q, ch * q, function (c) {
        c.scale(q, q);
        for (let i = 0; i < 150; i++) {
          const x = r() * cw,
            y = Math.pow(r(), 1.5) * ch * 0.8,
            s = mix(0.1, 0.26, r()) * ch * 1.5 * (1 - (y / ch) * 0.5),
            v = Math.round(mix(14, 46, r() * (y / ch) + r() * 0.35));
          for (const o of [-cw, 0, cw]) {
            const g = c.createRadialGradient(x + o, y, 0, x + o, y, s);
            g.addColorStop(0, "rgba(" + v + "," + (v + 6) + "," + (v + 11) + ",.62)");
            g.addColorStop(1, "rgba(" + v + "," + (v + 6) + "," + (v + 11) + ",0)");
            c.fillStyle = g;
            c.fillRect(x + o - s, y - s, s * 2, s * 2);
          }
        }
      });
      const ix = W > H ? W * 0.66 : W * 0.56,
        is = min(W * 0.46, H * 0.62),
        by = hz + H * 0.075;
      const houses = [];
      for (let i = 0; i < 9; i++)
        houses.push([mix(-0.42, 0.3, i / 8) + r() * 0.02, mix(0.06, 0.2, r()), mix(0.045, 0.075, r()), r()]);
      const palms = [];
      for (let i = 0; i < 8; i++) palms.push([mix(-0.6, 0.62, (i + r() * 0.6) / 8), mix(0.13, 0.21, r()), r()]);
      return function (c, t, p) {
        const slot = Math.floor(t / 2.7),
          u = t - slot * 2.7 - 0.25 - hash(slot) * 1.1,
          fl = u < 0 ? 0 : max(0, 1 - u / 0.13) + 0.75 * max(0, 1 - abs(u - 0.24) / 0.09),
          bx = W * mix(0.12, 0.92, hash(slot + 5)),
          wh = H * mix(0.045, 0.33, Math.pow(p, 1.15)),
          heat = mix(0.25, 1, p) * (0.86 + 0.14 * sin(t * 5.3) * sin(t * 2.1));
        c.fillStyle = down(c, 0, hz, 0, "#070b10", 0.5, "#1f2f36", 1, "#6d857b");
        c.fillRect(0, 0, W, hz + 2);
        const sc = frac(t * 0.014) * cw;
        c.globalAlpha = mix(0.45, 1, ease(p * 1.3)); // (the front thickens as it comes)
        c.drawImage(cloud, -sc, -H * 0.03, cw, ch);
        c.drawImage(cloud, -sc + cw - 1, -H * 0.03, cw, ch);
        c.globalAlpha = 1;
        if (fl > 0)
          light(c, function () {
            glow(c, bx, H * 0.16, max(W, H) * 0.6, "186,214,238", 0.62 * fl);
            c.globalAlpha = 0.5 * fl;
            c.drawImage(cloud, -sc, -H * 0.03, cw, ch);
            c.drawImage(cloud, -sc + cw - 1, -H * 0.03, cw, ch);
            c.globalAlpha = 1;
          });
        c.fillStyle = down(c, hz, by + H * 0.03, 0, "#0d1a1c", 1, "#16272a");
        c.fillRect(0, hz, W, by + H * 0.03 - hz);
        // the wave behind the island
        const crest = function (x) {
          const k = x / W;
          return hz - wh * (0.82 + 0.12 * sin(k * 5 + t * 0.5) + 0.06 * sin(k * 17 - t * 1.3) + 0.14 * (1 - k));
        };
        c.beginPath();
        c.moveTo(0, hz + 4);
        for (let x = 0; x <= W + 12; x += 12) c.lineTo(x, crest(x));
        c.lineTo(W, hz + 4);
        c.closePath();
        c.fillStyle = down(c, hz - wh, hz + 4, 0, "#5f8278", 0.18, "#2c4a45", 1, "#0d1a1c");
        c.fill();
        c.save();
        c.clip();
        c.lineWidth = max(1, H * 0.0022);
        for (let i = 0; i < 46; i++) {
          const x = ((i + hash(i)) / 46) * W,
            y = frac(hash(i + 90) - t * 0.16) * (wh * 1.1),
            a = 0.2 * (1 - y / (wh * 1.1 + 1));
          c.strokeStyle = "rgba(206,228,220," + a.toFixed(3) + ")";
          c.beginPath();
          c.moveTo(x, hz - y);
          c.quadraticCurveTo(x + 6, hz - y - wh * 0.14, x + W * 0.03, hz - y - wh * 0.24);
          c.stroke();
        }
        c.restore();
        const torn = function (x, a, b) {
          const n = 0.5 + 0.28 * sin(x * a + t * 2.1) * sin(x * a * 0.37 - t * 0.7) + 0.22 * sin(x * b - t * 3.4);
          return n * n;
        };
        for (let k = 0; k < 2; k++) {
          c.fillStyle = k ? "rgba(236,245,241,.9)" : "rgba(196,220,212,.34)";
          c.beginPath();
          for (let x = 0; x <= W + 8; x += 8)
            c.lineTo(x, crest(x) - wh * (k ? 0.012 + 0.03 * torn(x, 0.07, 0.19) : 0.05 * torn(x, 0.05, 0.31)));
          for (let x = W + 8; x >= -8; x -= 8)
            c.lineTo(x, crest(x) + wh * (k ? 0.008 + 0.07 * torn(x, 0.043, 0.27) : 0.05 + 0.26 * torn(x, 0.031, 0.17)));
          c.fill();
        }
        c.fillStyle = "rgba(226,238,234,.6)"; // the wind takes the top off it
        for (let i = 0; i < 60; i++) {
          const u = frac(t * (0.35 + 0.3 * hash(i)) + hash(i + 7)),
            x = hash(i + 21) * W + u * W * 0.05,
            z = wh * 0.022 * (1 - u) * (0.5 + hash(i + 3));
          c.fillRect(x, crest(x) - wh * (0.02 + 0.13 * sin(u * 3.1) * hash(i + 60)), z * 1.8, z);
        }
        if (fl > 0) {
          // the stroke itself
          let x = bx,
            y = H * 0.1;
          const e = hz - wh,
            k = rng(slot * 97 + 31);
          c.strokeStyle = "rgba(236,246,255," + min(1, fl) + ")";
          c.lineWidth = max(1.4, H * 0.0042);
          c.lineJoin = "bevel";
          c.beginPath();
          c.moveTo(x, y);
          for (let i = 0; i < 13; i++) {
            y += (e - H * 0.1) / 13;
            x += (k() - 0.5) * H * 0.09;
            c.lineTo(x, y);
            if (i === 4 || i === 8) {
              let a = x,
                b2 = y;
              for (let j = 0; j < 4; j++) {
                a += (k() - 0.2) * H * 0.05;
                b2 += H * 0.025;
                c.lineTo(a, b2);
              }
              c.moveTo(x, y);
            }
          }
          c.stroke();
        }
        // what comes out of the mountain, and its light on the cloud and on the wave behind it
        const mx = ix + is * 0.245,
          my = by - is * 0.46;
        for (let i = 0; i < 16; i++) {
          const u = frac(i / 16 + t * 0.05);
          glow(
            c,
            mx + u * u * W * 0.13 + sin(i * 2.1 + t * 0.3) * u * is * 0.07,
            my - u * H * 0.36,
            is * mix(0.05, 0.3, u),
            u < 0.22 ? "96,44,26" : "20,22,26",
            0.8 * (1 - u) * mix(0.5, 1, p),
          );
        }
        light(c, function () {
          glow(c, mx, my - is * 0.03, is * 0.75, "255,92,36", 0.5 * heat);
          c.fillStyle = "rgb(255,176,84)";
          for (let i = 0; i < 22; i++) {
            const T = 0.9 + hash(i) * 0.9,
              n = Math.floor(t / T + hash(i + 5)),
              u = frac(t / T + hash(i + 5)),
              a = (hash(n * 3 + i) - 0.5) * 1.1,
              v = is * (0.2 + 0.3 * hash(n + i * 7)) * mix(0.5, 1, p),
              z = is * 0.011 * (1 - u * 0.6);
            c.globalAlpha = (1 - u) * heat;
            c.fillRect(mx + sin(a) * v * u + u * u * is * 0.1, my - cos(a) * v * u * 1.5 + is * 0.4 * u * u, z, z);
          }
          c.globalAlpha = 1;
        });
        // the island: a cone, a town, palms that lie down in the wind
        c.fillStyle = "#04070a";
        c.beginPath();
        c.moveTo(ix - is * 0.86, by);
        c.quadraticCurveTo(ix - is * 0.55, by - is * 0.07, ix - is * 0.2, by - is * 0.085);
        c.lineTo(ix + is * 0.2, by - is * 0.47);
        c.lineTo(ix + is * 0.29, by - is * 0.455);
        c.quadraticCurveTo(ix + is * 0.5, by - is * 0.1, ix + is * 0.92, by);
        c.closePath();
        c.fill();
        // the glowing streams come down it as far as the load is
        c.save();
        c.clip();
        c.lineCap = c.lineJoin = "round";
        for (const w of [0.05, 0.016]) {
          c.strokeStyle = w > 0.02 ? "rgba(226,58,20," + 0.4 * heat + ")" : "rgba(255,170,84," + 0.95 * heat + ")";
          for (let i = 0; i < 3; i++) {
            const far = mix(0.05, 0.36 + 0.1 * hash(i + 2), ease(p * 1.1 - i * 0.07));
            c.lineWidth = is * w * (1 - i * 0.2);
            c.beginPath();
            for (let k = 0; k <= 9; k++) {
              const u = (k / 9) * far;
              c.lineTo(mx + is * ((i - 1) * 0.03 + u * [-0.62, 0.12, 0.66][i] + 0.013 * sin(u * 46 + i * 2)), my + is * u * 0.92);
            }
            c.stroke();
          }
        }
        c.restore();
        c.fillStyle = "#04070a";
        for (const h of houses) c.fillRect(ix + h[0] * is, by - is * (0.05 + h[1]), h[2] * is, is * (0.06 + h[1]));
        for (const h of houses)
          for (let k = 0; k < 5; k++)
            if (hash(h[3] * 90 + k) > 0.35 + p * 0.65 && k * 0.036 < h[1] - 0.02) {
              c.fillStyle = "rgba(255,206,120," + (0.75 + 0.25 * sin(t * 8 + k * 3)) + ")";
              c.fillRect(ix + (h[0] + h[2] * (0.2 + 0.4 * (k % 2))) * is, by - is * (0.075 + k * 0.036), is * 0.012, is * 0.016);
            }
        c.strokeStyle = c.fillStyle = "#04070a";
        c.lineCap = "round";
        for (const q2 of palms) {
          const x = ix + q2[0] * is,
            h = q2[1] * is,
            bend = h * (0.4 + 0.12 * sin(t * 2.3 + q2[2] * 9)),
            y0 = by - is * 0.03,
            tx = x + bend,
            ty = y0 - h * 0.92;
          c.lineWidth = max(1.6, is * 0.012);
          c.beginPath();
          c.moveTo(x, y0);
          c.quadraticCurveTo(x + bend * 0.2, y0 - h * 0.6, tx, ty);
          c.stroke();
          c.lineWidth = max(1.4, is * 0.009);
          c.beginPath();
          for (let k = 0; k < 7; k++) {
            const a = -0.9 + k * 0.32 + 0.1 * sin(t * 9 + k * 2 + q2[2] * 7),
              l = h * (k < 2 ? 0.34 : 0.56);
            c.moveTo(tx, ty);
            c.quadraticCurveTo(
              tx + cos(a) * l * 0.6,
              ty + sin(a) * l * 0.5 - l * 0.12,
              tx + cos(a * 0.6) * l,
              ty + sin(a) * l + l * 0.1,
            );
          }
          c.stroke();
        }
        // the near water, and the rain
        for (let i = 0; i < 5; i++) {
          const y = by - H * 0.012 + (i * (H - by)) / 4.6,
            a = H * (0.006 + i * 0.006);
          c.fillStyle = ["#16272a", "#12201f", "#0d1819", "#091112", "#060b0c"][i];
          c.beginPath();
          c.moveTo(0, H);
          for (let x = 0; x <= W + 16; x += 16)
            c.lineTo(x, y + sin(x * (0.022 - i * 0.003) + t * (1.5 + i * 0.25) + i * 2) * a + sin(x * 0.051 - t * 2.1) * a * 0.35);
          c.lineTo(W, H);
          c.fill();
        }
        c.strokeStyle = "rgba(190,214,222," + (0.17 + 0.25 * min(1, fl)) + ")";
        c.lineWidth = 1;
        c.beginPath();
        for (let i = 0; i < 150; i++) {
          const s = 0.7 + hash(i) * 0.7,
            x = frac(hash(i + 40) + t * 0.55 * s) * W * 1.2 - W * 0.1,
            y = frac(hash(i + 80) + t * 1.7 * s) * H,
            l = H * 0.05 * s;
          c.moveTo(x, y);
          c.lineTo(x + l * 0.42, y + l);
        }
        c.stroke();
      };
    },

    /* THE LADDER. One man on a ridge, rounds going both ways. The gun in his hands is the rung the load has
       reached; at the top he has only his fists. */
    gungame: function (W, H) {
      const GUNS = [
        // [x, y, w, h] forward of his grip and below it, in his own heights; the muzzle; shots a second
        {
          r: [
            [-0.02, -0.04, 0.15, 0.04],
            [0, 0, 0.035, 0.055],
          ],
          m: 0.14,
          v: 1.5,
        },
        {
          r: [
            [-0.04, -0.05, 0.19, 0.055],
            [0.03, 0, 0.032, 0.13],
            [0.15, -0.032, 0.05, 0.018],
          ],
          m: 0.21,
          v: 8,
        },
        {
          r: [
            [-0.19, -0.03, 0.2, 0.05],
            [0, -0.045, 0.4, 0.026],
            [0.12, -0.015, 0.16, 0.034],
          ],
          m: 0.41,
          v: 1.1,
        },
        {
          r: [
            [-0.19, -0.032, 0.2, 0.05],
            [0, -0.05, 0.2, 0.055],
            [0.2, -0.04, 0.22, 0.022],
            [0.06, 0, 0.045, 0.08],
            [0.085, 0.06, 0.045, 0.05],
          ],
          m: 0.43,
          v: 6,
        },
        {
          r: [
            [-0.2, -0.03, 0.2, 0.055],
            [0, -0.05, 0.2, 0.05],
            [0.2, -0.037, 0.4, 0.016],
            [0, -0.1, 0.18, 0.032],
            [0.05, 0, 0.05, 0.045],
          ],
          m: 0.61,
          v: 0.8,
        },
        {
          r: [
            [-0.2, -0.04, 0.2, 0.065],
            [0, -0.065, 0.28, 0.08],
            [0.28, -0.045, 0.24, 0.024],
            [0.05, 0.015, 0.13, 0.1],
            [0.42, -0.03, 0.012, 0.13],
          ],
          m: 0.53,
          v: 10,
        },
        {
          r: [
            [-0.36, -0.15, 0.66, 0.06],
            [0.3, -0.175, 0.13, 0.11],
            [0.02, -0.09, 0.03, 0.1],
          ],
          m: 0.44,
          v: 0.55,
        },
        { r: [], m: 0, v: 0 },
      ];
      const wide = W > H,
        fx = W * (wide ? 0.68 : 0.64),
        fh = min(H * 0.42, W * 0.62),
        gy = H * 0.665;
      const FOES = [0.07, 0.19, 0.31, 0.44],
        eh = fh * 0.27;
      const foeT = function (i) {
          return 6.1 + i * 1.9;
        },
        foeU = function (i, t) {
          return frac(t / foeT(i) + hash(i + 30)) * foeT(i);
        };
      const ridge = function (x) {
        const k = x / W;
        return gy + H * 0.012 * sin(k * 9) + H * 0.05 * Math.pow(abs(k - fx / W), 1.4) * 2 - H * 0.004 * sin(k * 41);
      };
      return function (c, t, p) {
        c.fillStyle = down(c, 0, H * 0.7, 0, "#0a0f0c", 0.4, "#1f2c17", 0.78, "#5d7a22", 1, "#b4cf4a");
        c.fillRect(0, 0, W, H);
        light(c, function () {
          glow(c, fx - fh * 0.2, gy, max(W, H) * 0.42, "206,238,84", 0.36);
        });
        // far off: the mountain and the towers of the maps
        c.fillStyle = "#33481c";
        c.beginPath();
        c.moveTo(W * -0.05, H * 0.7);
        c.quadraticCurveTo(W * 0.15, H * 0.58, W * 0.235, H * 0.33);
        c.lineTo(W * 0.3, H * 0.325);
        c.quadraticCurveTo(W * 0.38, H * 0.56, W * 0.62, H * 0.7);
        c.fill();
        c.fillStyle = "#263715";
        for (let i = 0; i < 11; i++) {
          const w = W * 0.03 + hash(i) * W * 0.03,
            h = H * (0.08 + hash(i + 9) * 0.2);
          c.fillRect(W * 0.6 + i * W * 0.04, H * 0.68 - h, w, h + H * 0.1);
        }
        // the others, on the next ridge
        const line = function (x) {
          return H * 0.615 + H * 0.016 * sin((x / W) * 13 + 2);
        };
        c.fillStyle = "#16210d";
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 20; x += 20) c.lineTo(x, line(x));
        c.lineTo(W, H);
        c.fill();
        for (let i = 0; i < 4; i++) {
          // (one goes down now and then; the next comes up over the ridge)
          const T = foeT(i),
            u = foeU(i, t),
            fall = ease((u - T + 0.5) / 0.42),
            x = W * FOES[i];
          c.save();
          c.translate(x, line(x) + 2 + eh * (1 - ease(u / 0.6) + fall * 0.12));
          c.rotate(-1.45 * fall);
          man(c, 0, 0, eh, 1, null, 1.45);
          c.fillRect(eh * 0.16, -eh * 0.725, eh * 0.46, eh * 0.05);
          c.fillRect(-eh * 0.115, -eh * 1.015, eh * 0.25, eh * 0.06);
          c.restore();
        }
        const k = min(GUNS.length - 1, Math.floor(p * GUNS.length)),
          G = GUNS[k],
          burst = G.v < 3 || frac(t * 0.55) < 0.6,
          ph = frac(t * G.v),
          fire = G.v > 0 && burst && ph < min(0.5, 0.075 * G.v) ? 1 - ph / min(0.5, 0.075 * G.v) : 0;
        const foot = ridge(fx) + 3,
          hip = foot - fh * 0.42,
          hx = fx - fh * 0.27 + fire * fh * 0.02, // his grip
          hy = foot - fh * 0.655 + fh * 0.004 * sin(t * 2.2),
          mx = hx - G.m * fh,
          my = hy - fh * 0.03;
        light(c, function () {
          c.lineCap = "round";
          for (let i = 0; i < 4; i++) {
            // theirs
            const T = 1.3 + i * 0.37,
              s = Math.floor(t / T + i * 0.3),
              u = frac(t / T + i * 0.3) * T * 2.6,
              sx = W * FOES[i] + eh * 0.6,
              sy = line(W * FOES[i]) - eh * 0.7,
              a = Math.atan2(gy - fh * mix(0.25, 1.25, hash(s * 3 + i)) - sy, W - sx) * 0.9,
              L = W * 0.16,
              d = u * W;
            const then = foeU(i, t - u / 2.6); // (was he on his feet when it left?)
            if (then < 0.7 || then > foeT(i) - 0.55) continue;
            if (u < 0.12) glow(c, sx, sy, fh * 0.2, "255,244,190", 0.9 * (1 - u / 0.12));
            if (d > L * 0.2 && d < W * 1.3) {
              const g = c.createLinearGradient(sx + cos(a) * (d - L), sy + sin(a) * (d - L), sx + cos(a) * d, sy + sin(a) * d);
              g.addColorStop(0, "rgba(255,214,120,0)");
              g.addColorStop(1, "rgba(255,244,200,.95)");
              c.strokeStyle = g;
              c.lineWidth = max(1.3, H * 0.0035);
              c.beginPath();
              c.moveTo(sx + cos(a) * max(0, d - L), sy + sin(a) * max(0, d - L));
              c.lineTo(sx + cos(a) * d, sy + sin(a) * d);
              c.stroke();
            }
          }
          for (let i = 0; i < 3 && G.v > 0; i++) {
            // and his
            const n = Math.floor(t * G.v) - i,
              d = (t - n / G.v) * W * 2.4;
            if (d < 0 || d > W || !(G.v < 3 || frac((n / G.v) * 0.55) < 0.6)) continue;
            const a = Math.PI - 0.035 + hash(n) * 0.075,
              L = W * 0.13;
            c.strokeStyle = "rgba(222,255,130,.85)";
            c.lineWidth = max(1.6, H * 0.004);
            c.beginPath();
            c.moveTo(mx + cos(a) * max(0, d - L), my + sin(a) * max(0, d - L));
            c.lineTo(mx + cos(a) * d, my + sin(a) * d);
            c.stroke();
          }
        });
        c.fillStyle = "#070a05";
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 14; x += 14) c.lineTo(x, ridge(x));
        c.lineTo(W, H);
        c.fill();
        // himself: feet apart, his weight on the front one, his cheek on the stock
        const lean = -0.09 + fire * 0.03 + 0.008 * sin(t * 2.2),
          fists = !G.v;
        c.fillStyle = "#070a05";
        c.beginPath();
        limb(c, fx - fh * 0.045, hip, fh * 0.45, fh * 0.115, -0.3);
        limb(c, fx + fh * 0.045, hip, fh * 0.45, fh * 0.115, 0.27);
        c.rect(fx - fh * 0.25, foot - fh * 0.035, fh * 0.14, fh * 0.045);
        c.rect(fx + fh * 0.09, foot - fh * 0.035, fh * 0.12, fh * 0.045);
        c.fill();
        c.save();
        c.translate(fx, hip);
        c.rotate(lean);
        c.beginPath();
        c.rect(-fh * 0.125, -fh * 0.365, fh * 0.25, fh * 0.41);
        c.rect(-fh * 0.06, -fh * 0.4, fh * 0.11, fh * 0.05);
        c.rect(-fh * 0.12, -fh * 0.595, fh * 0.2, fh * 0.205);
        c.rect(fh * 0.11, -fh * 0.34, fh * 0.075, fh * 0.25); // his pack
        c.rect(-fh * 0.14, -fh * 0.03, fh * 0.28, fh * 0.045);
        if (fists) {
          for (const q of [0.06, 0]) {
            const jab = max(0, sin(t * 6.2 + (q ? 3.1 : 0))) * 0.11,
              ex = -0.16 - q - jab,
              ey = -0.215 - jab * 0.5;
            limb(c, -fh * 0.05, -fh * 0.32, fh * 0.17, fh * 0.085, -0.95);
            limb(c, fh * ex, fh * ey, fh * 0.17, fh * 0.08, -2.75 + jab * 9);
          }
        } else {
          limb(c, -fh * 0.02, -fh * 0.315, fh * 0.26, fh * 0.085, -1.27);
          limb(c, -fh * 0.07, -fh * 0.3, fh * (G.m > 0.25 ? 0.36 : 0.23), fh * 0.08, -1.36);
        }
        c.fill();
        for (let i = 0; i < 2; i++) {
          // the ends of his headband
          const a = 0.35 + i * 0.3 + 0.3 * sin(t * 5.5 + i * 1.7),
            b = a + 0.5 * sin(t * 7.3 + i);
          c.lineWidth = fh * 0.022;
          c.strokeStyle = "#070a05";
          c.lineJoin = "round";
          c.beginPath();
          c.moveTo(fh * 0.075, -fh * 0.52);
          c.lineTo(fh * (0.075 + 0.1 * cos(a)), fh * (-0.52 + 0.1 * sin(a)));
          c.lineTo(fh * (0.075 + 0.1 * cos(a) + 0.09 * cos(b)), fh * (-0.52 + 0.1 * sin(a) + 0.09 * sin(b)));
          c.stroke();
        }
        c.fillStyle = "rgba(214,246,92,.5)"; // the glow behind him, on his edges
        c.fillRect(fh * 0.178, -fh * 0.34, fh * 0.008, fh * 0.25);
        c.fillRect(fh * 0.073, -fh * 0.59, fh * 0.008, fh * 0.19);
        c.fillRect(-fh * 0.12, -fh * 0.595, fh * 0.2, fh * 0.007);
        c.fillStyle = "rgba(255,240,170," + 0.8 * fire + ")"; // and his own fire
        c.fillRect(-fh * 0.127, -fh * 0.35, fh * 0.01, fh * 0.34);
        c.fillRect(-fh * 0.122, -fh * 0.59, fh * 0.01, fh * 0.19);
        c.restore();
        c.save();
        c.translate(hx, hy);
        c.scale(-fh, fh);
        c.rotate(-fire * 0.05);
        c.fillStyle = "#070a05";
        c.beginPath();
        for (const q of G.r) c.rect(q[0], q[1], q[2], q[3]);
        c.fill();
        c.restore();
        c.fillStyle = "rgba(255,214,120,.9)"; // the brass
        for (let i = 0; i < 4 && G.v > 0; i++) {
          const n = Math.floor(t * G.v) - i,
            u = t - n / G.v;
          if (u > 0.8 || !(G.v < 3 || frac((n / G.v) * 0.55) < 0.6)) continue;
          c.fillRect(
            hx + fh * (0.02 + u * (0.5 + 0.3 * hash(n))),
            hy + fh * (-0.05 - u * (1.1 + 0.4 * hash(n + 3)) + u * u * 2.6),
            fh * 0.022,
            fh * 0.012,
          );
        }
        if (fire > 0) {
          light(c, function () {
            glow(c, mx, my, fh * 0.75, "255,236,150", 0.6 * fire);
            glow(c, mx, my, fh * 0.16, "255,252,226", fire);
          });
          c.fillStyle = "rgba(255,250,214," + fire + ")";
          const s = fh * 0.1 * (0.6 + hash(Math.floor(t * G.v)));
          shape(c, c.fillStyle, [
            mx,
            my - s * 0.3,
            mx - s * 0.5,
            my - s * 0.14,
            mx - s * 1.9,
            my,
            mx - s * 0.5,
            my + s * 0.14,
            mx,
            my + s * 0.3,
          ]);
        }
        for (let i = 0; i < 3; i++) {
          const u = frac(t * 0.45 + i / 3),
            n = Math.floor(t * 0.45 + i / 3),
            x = fx + (hash(n * 5 + i) - 0.55) * fh * 1.6,
            y = ridge(x);
          c.fillStyle = "rgba(20,28,10," + 0.8 * (1 - u * 2.4) + ")";
          if (u < 0.41)
            for (let j = 0; j < 6; j++) {
              const a = -Math.PI / 2 + (j - 2.5) * 0.24,
                d = fh * 0.32 * u * 2.4;
              c.fillRect(x + cos(a) * d, y + sin(a) * d + d * u * 1.6, fh * 0.022, fh * 0.022);
            }
        }
      };
    },

    /* HALF UNDER WATER. The fin above, the rest below. It comes nearer and it grows, as it does in the game. */
    sharksim: function (W, H) {
      // its outline, nose to tail and back, x along the body and y across it, in body lengths
      const TOP = [
        [0, 0.006],
        [0.03, -0.03],
        [0.1, -0.062],
        [0.2, -0.085],
        [0.32, -0.098],
        [0.355, -0.1],
        [0.4, -0.165],
        [0.455, -0.225],
        [0.47, -0.222],
        [0.468, -0.16],
        [0.485, -0.092],
        [0.6, -0.07],
        [0.72, -0.046],
        [0.735, -0.068],
        [0.755, -0.066],
        [0.76, -0.038],
        [0.87, -0.018],
        [0.93, -0.09],
        [0.985, -0.165],
        [1, -0.162],
        [0.985, -0.09],
        [0.962, -0.01],
      ];
      const LOW = [
        [0.975, 0.05],
        [0.99, 0.105],
        [0.975, 0.108],
        [0.92, 0.058],
        [0.87, 0.012],
        [0.78, 0.028],
        [0.68, 0.05],
        [0.63, 0.085],
        [0.605, 0.083],
        [0.595, 0.062],
        [0.46, 0.092],
        [0.32, 0.1],
        [0.2, 0.086],
        [0.13, 0.066],
        [0.085, 0.05],
        [0.055, 0.036],
        [0.02, 0.022],
      ];
      const wl = H * 0.31,
        unit = min(W, H * 1.25);
      return function (c, t, p) {
        const L = unit * mix(0.4, 0.98, ease(p)),
          x0 = mix(W * 0.72, W * (W > H ? 0.36 : 0.1), ease(p)) + sin(t * 0.5) * W * 0.012,
          wave = function (x) {
            return wl + sin(x * 0.012 + t * 1.3) * H * 0.008 + sin(x * 0.031 - t * 1.9) * H * 0.0045;
          },
          y0 = wl + L * 0.158 + sin(t * 0.8) * L * 0.006;
        const pt = function (q) {
          const k = max(0, q[0] - 0.25),
            s = sin(t * 4.2 - q[0] * 4.6),
            fin = q[0] > 0.88 ? 0.93 + (q[0] - 0.93) * (0.55 + 0.45 * abs(cos(t * 4.2 - 4.2))) : q[0];
          return [x0 + fin * L, y0 + (q[1] + s * k * k * 0.05) * L];
        };
        c.fillStyle = down(c, 0, wl, 0, "#12405a", 0.6, "#5fa3b4", 1, "#f3dcb4");
        c.fillRect(0, 0, W, wl + H * 0.02);
        light(c, function () {
          glow(c, W * 0.2, wl, W * 0.5, "255,220,160", 0.55);
        });
        // the fin, above
        const outline = function () {
          c.beginPath();
          const P = TOP.concat(LOW).map(pt);
          c.moveTo((P[0][0] + P[P.length - 1][0]) / 2, (P[0][1] + P[P.length - 1][1]) / 2);
          for (let i = 0; i < P.length; i++) {
            const a = P[i],
              b = P[(i + 1) % P.length];
            c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
          }
          c.closePath();
        };
        c.fillStyle = "#16323f";
        outline();
        c.fill();
        // the water, from the surface down
        const under = function () {
          c.beginPath();
          c.moveTo(0, H);
          for (let x = 0; x <= W + 10; x += 10) c.lineTo(x, wave(x));
          c.lineTo(W, H);
          c.closePath();
        };
        under();
        c.fillStyle = down(c, wl, H, 0, "#2f97ad", 0.16, "#15708f", 0.5, "#083a56", 1, "#02131f");
        c.fill();
        c.save();
        under();
        c.clip();
        light(c, function () {
          for (let i = 0; i < 9; i++) {
            const x = W * (0.02 + i * 0.12) + sin(t * 0.35 + i * 1.7) * W * 0.03,
              w = W * (0.018 + 0.03 * hash(i)),
              a = 0.1 + 0.07 * sin(t * 0.9 + i * 2.1);
            const g = c.createLinearGradient(0, wl, 0, H * 0.9);
            g.addColorStop(0, "rgba(170,236,240," + a + ")");
            g.addColorStop(1, "rgba(120,210,230,0)");
            c.fillStyle = g;
            c.beginPath();
            poly(c, [x, wl - 6, x + w, wl - 6, x + w * 2.6 - W * 0.12, H, x - W * 0.16, H]);
            c.fill();
          }
        });
        // the small fish get out of its way
        c.fillStyle = "rgba(196,232,232,.75)";
        c.beginPath();
        for (let i = 0; i < 46; i++) {
          const a = hash(i) * 6.28 + t * 0.4,
            x = x0 - unit * (0.1 + 0.34 * hash(i + 60)) + cos(a) * unit * 0.07 - sin(t * 0.7) * unit * 0.02,
            y = wl + H * (0.1 + 0.3 * hash(i + 120)) + sin(a * 1.3) * H * 0.03,
            s = unit * (0.008 + 0.007 * hash(i + 7)),
            w = sin(t * 13 + i * 2) * s * 0.4;
          poly(c, [
            x - s * 1.6,
            y,
            x,
            y - s * 0.55,
            x + s * 1.3,
            y + w * 0.2,
            x + s * 2.1,
            y - s * 0.5 + w,
            x + s * 2.1,
            y + s * 0.5 + w,
            x + s * 1.3,
            y + w * 0.2,
            x,
            y + s * 0.55,
          ]);
        }
        c.fill();
        // the body
        outline();
        c.fillStyle = down(c, y0 - L * 0.1, y0 + L * 0.1, 0, "#24566a", 0.44, "#3d7384", 0.6, "#a9cdd0", 1, "#d9e8e4");
        c.fill();
        c.save();
        outline();
        c.clip();
        light(c, function () {
          c.strokeStyle = "rgba(190,240,240,.2)";
          c.lineWidth = L * 0.008;
          for (let i = 0; i < 7; i++) {
            c.beginPath();
            for (let k = 0; k <= 8; k++) {
              const x = x0 + (0.1 + k * 0.1) * L,
                y = y0 - L * 0.085 + i * L * 0.011 + sin(k * 2.1 + t * 2.2 + i * 1.4) * L * 0.007;
              k ? c.lineTo(x, y) : c.moveTo(x, y);
            }
            c.stroke();
          }
        });
        c.restore();
        const g0 = pt([0.075, -0.018]);
        c.fillStyle = "#050a0d";
        c.beginPath();
        c.arc(g0[0], g0[1], L * 0.0088, 0, TAU);
        c.fill();
        c.strokeStyle = "rgba(10,34,44,.75)";
        c.lineWidth = max(1, L * 0.0035);
        c.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = pt([0.215 + i * 0.017, -0.03]),
            b = pt([0.223 + i * 0.017, 0.03]);
          c.moveTo(a[0], a[1]);
          c.quadraticCurveTo(a[0] - L * 0.006, (a[1] + b[1]) / 2, b[0], b[1]);
        }
        const m0 = pt([0.018, 0.02]),
          m1 = pt([0.07, 0.016]),
          m2 = pt([0.1, 0.034]);
        c.moveTo(m0[0], m0[1]);
        c.quadraticCurveTo(m1[0], m1[1], m2[0], m2[1]);
        c.stroke();
        const f0 = pt([0.29, 0.05]),
          f1 = pt([0.37, 0.055]);
        shape(c, "#1f4c5e", [
          f0[0],
          f0[1],
          f1[0],
          f1[1],
          f1[0] + L * 0.055,
          f1[1] + L * (0.115 + 0.012 * sin(t * 1.6)),
          f1[0] + L * 0.03,
          f1[1] + L * (0.12 + 0.012 * sin(t * 1.6)),
        ]);
        c.fillStyle = "rgba(214,244,246,.5)";
        for (let i = 0; i < 16; i++) {
          const u = frac(hash(i) + t * 0.16 * (0.6 + hash(i + 4)));
          c.beginPath();
          c.arc(
            x0 + L * (0.98 + 0.25 * hash(i + 8)) + sin(t * 2 + i) * 4,
            y0 + L * 0.12 - u * (y0 + L * 0.12 - wl),
            unit * 0.003 * (1 + hash(i + 2)),
            0,
            TAU,
          );
          c.fill();
        }
        c.restore();
        // the skin of the water, and what the fin does to it
        c.lineWidth = max(2, H * 0.007);
        c.strokeStyle = "rgba(224,250,250,.75)";
        c.beginPath();
        for (let x = 0; x <= W + 10; x += 10) x ? c.lineTo(x, wave(x)) : c.moveTo(x, wave(x));
        c.stroke();
        const wx = x0 + L * 0.37,
          wy = wave(wx);
        c.fillStyle = "rgba(255,255,255,.9)";
        for (let i = 0; i < 26; i++) {
          const u = frac(i / 26 + t * 0.5),
            x = wx + u * L * 0.62,
            s = L * 0.012 * (1 - u) * (0.5 + hash(i));
          c.globalAlpha = 1 - u;
          c.beginPath();
          c.arc(x, wave(x) - s * 0.5 - sin(u * 9 + i) * L * 0.004, s, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
        glow(c, wx, wy, L * 0.05, "255,255,255", 0.6);
      };
    },

    /* FIRST LIGHT ON THE WATER. A sail goes from island to island and is in port when the load is done. */
    archipelago: function (W, H) {
      const hz = H * 0.52,
        u = min(W, H * 1.3),
        px = W * (W > H ? 0.83 : 0.86);
      const isle = function (c, x, y, w, h, s) {
        c.beginPath();
        c.moveTo(x - w, y);
        for (let i = 0; i <= 24; i++) {
          const k = (i / 24) * 2 - 1;
          c.lineTo(
            x + k * w,
            y - h * Math.pow(max(0, 1 - k * k), 0.8) * (0.66 + 0.22 * sin(k * 4 + s) + 0.12 * sin(k * 11 + s * 3)),
          );
        }
        c.lineTo(x + w, y);
        c.closePath();
        c.fill();
      };
      return function (c, t, p) {
        const sx = W * (W > H ? 0.4 : 0.34),
          sy = mix(hz + H * 0.02, hz - H * 0.075, p);
        c.fillStyle = down(c, 0, hz, 0, "#1d3a5c", 0.45, "#7d7f97", 0.8, "#f0a878", 1, "#ffe0a8");
        c.fillRect(0, 0, W, hz + 1);
        light(c, function () {
          glow(c, sx, sy, max(W, H) * 0.5, "255,196,120", 0.5);
        });
        c.fillStyle = "#fff4d6";
        c.beginPath();
        c.arc(sx, sy, u * 0.036, 0, TAU);
        c.fill();
        c.fillStyle = "rgba(255,226,196,.32)";
        for (let i = 0; i < 9; i++) {
          const x = frac(hash(i) + t * 0.0045 * (1 + hash(i + 3))) * W * 1.3 - W * 0.15,
            y = H * (0.09 + 0.3 * hash(i + 20));
          c.beginPath();
          c.ellipse(x, y, u * (0.1 + 0.12 * hash(i + 5)), u * 0.008, 0, 0, TAU);
          c.fill();
        }
        c.fillStyle = "#b98f8e";
        isle(c, W * 0.14, hz, u * 0.2, u * 0.05, 1);
        isle(c, W * 0.62, hz, u * 0.16, u * 0.036, 4);
        c.fillStyle = "#6e6a7e";
        isle(c, W * -0.02, hz + 1, u * 0.24, u * 0.085, 2.4);
        c.fillStyle = down(c, hz, H, 0, "#f5b987", 0.1, "#b7898a", 0.4, "#3f6580", 1, "#0d2539");
        c.fillRect(0, hz, W, H - hz);
        // the sun on it
        for (let a = 0; a < 3; a++) {
          c.fillStyle = "rgba(255,232,186," + [0.85, 0.5, 0.25][a] + ")";
          c.beginPath();
          for (let i = a; i < 210; i += 3) {
            const k = Math.pow(hash(i), 1.4),
              y = hz + 2 + k * (H - hz) * 0.8,
              tw = sin(t * (1.4 + hash(i + 2) * 2) + i * 5);
            if (tw < -0.1 + a * 0.2) continue;
            const w = u * (0.008 + 0.045 * k) * (0.4 + tw);
            c.rect(sx + (hash(i + 50) - 0.5) * u * (0.05 + 0.5 * k) - w / 2 + sin(t + i) * 3, y, w, max(1, H * 0.0035 * (0.5 + k)));
          }
          c.fill();
        }
        // the port: a light on the rock, houses, a jetty
        const by = hz + H * 0.075,
          iw = u * 0.34;
        c.fillStyle = "#1c2a38";
        isle(c, px + iw * 0.1, by, iw, u * 0.15, 0.6);
        const lx = px + iw * 0.18,
          ly = by - u * 0.275;
        shape(c, "#223141", [lx - u * 0.013, by - u * 0.08, lx - u * 0.009, ly, lx + u * 0.009, ly, lx + u * 0.013, by - u * 0.08]);
        c.fillRect(lx - u * 0.014, ly - u * 0.004, u * 0.028, u * 0.007);
        c.fillRect(lx - u * 0.008, ly - u * 0.026, u * 0.016, u * 0.024);
        shape(c, "#223141", [lx - u * 0.012, ly - u * 0.024, lx, ly - u * 0.04, lx + u * 0.012, ly - u * 0.024]);
        const la = t * 0.9,
          ls = cos(la);
        light(c, function () {
          cone(
            c,
            lx,
            ly - u * 0.014,
            ls > 0 ? Math.PI + 0.03 : -0.03,
            W * 0.7 * abs(ls) + 1,
            H * 0.045,
            "255,240,196",
            0.34 * abs(ls) + 0.02,
          );
          glow(c, lx, ly - u * 0.014, u * (0.04 + 0.05 * max(0, sin(la))), "255,240,200", 0.9);
        });
        c.fillStyle = "#16222e";
        for (let i = 0; i < 6; i++) {
          const x = px - iw * 0.72 + i * u * 0.034,
            h = u * (0.028 + 0.02 * hash(i + 3));
          c.fillRect(x, by - h - u * 0.012, u * 0.027, h + u * 0.014);
          shape(c, "#16222e", [
            x - u * 0.003,
            by - h - u * 0.012,
            x + u * 0.0135,
            by - h - u * 0.028,
            x + u * 0.03,
            by - h - u * 0.012,
          ]);
          c.fillStyle = "rgba(255,206,128,.9)";
          c.fillRect(x + u * 0.009, by - h * 0.62 - u * 0.01, u * 0.007, u * 0.009);
          c.fillStyle = "#16222e";
        }
        c.fillRect(px - iw * 1.06, by - u * 0.006, iw * 0.4, u * 0.006);
        for (let i = 0; i < 5; i++) c.fillRect(px - iw * 1.05 + i * iw * 0.085, by - u * 0.004, u * 0.004, u * 0.017);
        // the boat
        const bx = mix(-u * 0.04, px - iw * 1.2, ease(p) * 0.75 + p * 0.25),
          bs = u * 0.115,
          yy = by + u * 0.045 + sin(t * 1.4) * u * 0.0035,
          ro = sin(t * 1.1) * 0.035;
        c.save();
        c.translate(bx, yy);
        c.rotate(ro);
        shape(c, "#131d28", [-bs * 0.5, -bs * 0.1, bs * 0.56, -bs * 0.13, bs * 0.4, bs * 0.05, -bs * 0.42, bs * 0.05]);
        c.fillRect(-bs * 0.02, -bs * 1.2, bs * 0.025, bs * 1.1);
        c.fillStyle = "#f7ead2";
        c.beginPath();
        c.moveTo(bs * 0.03, -bs * 1.15);
        c.quadraticCurveTo(bs * (0.42 + 0.03 * sin(t * 2)), -bs * 0.6, bs * 0.5, -bs * 0.17);
        c.lineTo(bs * 0.03, -bs * 0.17);
        c.fill();
        c.fillStyle = "#d9bfa2";
        c.beginPath();
        c.moveTo(-bs * 0.04, -bs * 1.05);
        c.quadraticCurveTo(-bs * 0.24, -bs * 0.6, -bs * 0.4, -bs * 0.18);
        c.lineTo(-bs * 0.04, -bs * 0.18);
        c.fill();
        c.restore();
        c.fillStyle = "rgba(247,234,210,.2)";
        for (let i = 0; i < 9; i++)
          c.fillRect(
            bx - bs * 0.2 + sin(t * 2.2 + i * 1.7) * bs * 0.09,
            yy + bs * (0.08 + i * 0.085),
            bs * 0.5 * (1 - i / 11),
            max(1, bs * 0.022),
          );
        c.strokeStyle = "rgba(255,250,236,.55)";
        c.lineWidth = max(1, H * 0.0025);
        c.beginPath();
        for (let i = 1; i < 6; i++) {
          const x = bx - bs * (0.35 + i * 0.32);
          c.moveTo(x, yy + bs * 0.05 + sin(t * 2 + i) * 1.5);
          c.lineTo(x - bs * 0.2, yy + bs * (0.05 + i * 0.012) + sin(t * 2 + i) * 1.5);
        }
        c.stroke();
        c.strokeStyle = "#22303e";
        c.lineWidth = max(1.2, u * 0.003);
        c.beginPath();
        for (let i = 0; i < 6; i++) {
          const x = frac(hash(i + 30) + t * 0.016 * (1 + hash(i))) * W * 1.1 - W * 0.05,
            y = H * (0.16 + 0.17 * hash(i + 11)) + sin(t * 0.8 + i) * H * 0.012,
            w = u * 0.014 * (0.7 + 0.5 * hash(i + 2)),
            f = sin(t * 6 + i * 2) * w * 0.55;
          c.moveTo(x - w, y - f);
          c.quadraticCurveTo(x - w * 0.4, y - w * 0.35, x, y);
          c.quadraticCurveTo(x + w * 0.4, y - w * 0.35, x + w, y - f);
        }
        c.stroke();
      };
    },

    /* EVENING COMES ON. The windows go on one after another, all of them by the end; the road never stops. */
    city: function (W, H) {
      const r = rng(4242),
        base = H * 0.66,
        far = [],
        near = [],
        win = [],
        u = min(W, H * 1.5);
      for (let x = -u * 0.02; x < W;) {
        const w = u * mix(0.03, 0.06, r());
        far.push([x, H * mix(0.1, 0.27, Math.pow(r(), 1.6)), w]);
        x += w * 0.94;
      }
      for (let x = -u * 0.05; x < W;) {
        const w = u * mix(0.05, 0.1, r()),
          mid = 1 - abs(x / W - 0.62) * 1.3,
          h = H * clamp(mix(0.12, 0.3, r()) + max(0, mid) * 0.17 * r(), 0.1, 0.5),
          cx = max(4, u * 0.0105),
          cy = max(5, u * 0.0135);
        near.push([x, h, w, r()]);
        const n = Math.floor((w - cx) / cx);
        for (let j = 0; j < Math.floor(h / cy) - 1; j++)
          for (let i = 0; i < n; i++)
            if (r() < 0.62) win.push([x + cx * (i + 0.75), base - h + cy * (j + 0.8), cx * 0.5, cy * 0.52, r(), r()]);
        x += w * mix(0.96, 1.1, r());
      }
      win.sort(function (a, b) {
        return a[4] - b[4];
      });
      const cols = ["#ffd98a", "#ffc262", "#ffe9bd", "#a9d4ff"];
      return function (c, t, p) {
        const s = mix(0.1, 0.96, p);
        c.fillStyle = down(c, 0, base, 0, "#080d22", 0.45, "#232a55", 0.78, mix(0, 1, 0) || "#7b3f63", 1, "#ff8a4e");
        c.fillRect(0, 0, W, base + 1);
        light(c, function () {
          glow(c, W * 0.24, base, max(W, H) * 0.42, "255,140,72", 0.5 * (1 - p * 0.45));
        });
        c.fillStyle = "#3a2c52";
        for (const b of far) c.fillRect(b[0], base - b[1], b[2], b[1]);
        // a helicopter looks for somebody
        const hx = W * (0.5 + 0.34 * sin(t * 0.21 + 1)),
          hy = H * (0.13 + 0.03 * sin(t * 0.5)),
          hs = u * 0.022,
          dir = cos(t * 0.21 + 1) > 0 ? 1 : -1;
        light(c, function () {
          cone(c, hx, hy + hs * 0.3, Math.PI / 2 + sin(t * 0.7) * 0.42, H * 0.6, u * 0.055, "206,226,255", 0.36);
        });
        for (const b of near) {
          c.fillStyle = "#0d1226";
          c.fillRect(b[0], base - b[1], b[2], b[1] + 2);
          c.fillStyle = "rgba(255,150,96,.13)";
          c.fillRect(b[0], base - b[1], max(1, b[2] * 0.035), b[1]);
          if (b[3] > 0.6) {
            c.fillStyle = "#0d1226";
            c.fillRect(b[0] + b[2] * 0.45, base - b[1] - u * 0.035, max(1.2, u * 0.0025), u * 0.036);
            c.fillStyle = "rgba(255,70,60," + (sin(t * 2.4 + b[3] * 20) > 0.2 ? 0.95 : 0.12) + ")";
            c.fillRect(b[0] + b[2] * 0.45 - 1, base - b[1] - u * 0.037, 3, 3);
          }
        }
        for (let k = 0; k < 4; k++) {
          c.fillStyle = cols[k];
          c.beginPath();
          for (let i = k; i < win.length; i += 4) {
            const w = win[i];
            if (w[4] > s) break;
            if (w[5] > 0.97 && sin(t * 1.5 + w[5] * 900) > 0) continue;
            c.rect(w[0], w[1], w[2], w[3]);
          }
          c.globalAlpha = 0.88;
          c.fill();
          c.globalAlpha = 1;
        }
        c.fillStyle = "#04060c";
        c.save();
        c.translate(hx, hy);
        c.scale(dir * hs, hs);
        c.rotate(0.06);
        c.beginPath();
        c.ellipse(0, 0, 0.62, 0.36, 0, 0, TAU);
        c.rect(-1.7, -0.16, 1.4, 0.13);
        c.rect(-1.78, -0.42, 0.14, 0.42);
        c.rect(-0.03, -0.56, 0.06, 0.3);
        c.rect(-0.5, 0.44, 1.1, 0.06);
        c.fill();
        const ro = abs(sin(t * 31));
        c.globalAlpha = 0.6;
        c.fillRect(-1.3 * ro - 0.2, -0.6, 2.6 * ro + 0.4, 0.05);
        c.globalAlpha = 1;
        c.restore();
        light(c, function () {
          glow(c, hx - dir * hs * 1.7, hy, hs * 0.9, "255,60,50", sin(t * 5) > 0.4 ? 0.9 : 0);
        });
        // the elevated road
        const ry = base - H * 0.005,
          rh = H * 0.05;
        c.fillStyle = "#070a14";
        c.fillRect(0, ry, W, H - ry);
        c.fillStyle = "#1c2238";
        c.fillRect(0, ry, W, max(2, H * 0.006));
        c.fillRect(0, ry + rh, W, max(2, H * 0.008));
        c.fillStyle = "#03050a";
        for (let x = u * 0.08; x < W; x += u * 0.3) c.fillRect(x, ry + rh, u * 0.03, H);
        light(c, function () {
          for (let i = 0; i < 22; i++) {
            const a = i % 2,
              v = a ? 0.055 : -0.075,
              x = frac(hash(i) + t * v * (0.8 + 0.35 * hash(i + 9))) * W * 1.2 - W * 0.1,
              y = ry + rh * (a ? 0.72 : 0.36),
              q = u * 0.012;
            glow(c, x, y, q * 2.3, a ? "255,244,214" : "255,52,40", 0.85);
            glow(c, x - q * 1.1, y, q * 2.3, a ? "255,244,214" : "255,52,40", 0.65);
            if (a) cone(c, x, y, 0.03, u * 0.085, u * 0.012, "255,240,204", 0.3);
          }
        });
      };
    },

    /* SUNRISE ON THE LONG ROAD. The sun is as high as the load is done. */
    frontier: function (W, H) {
      const base = H * 0.6,
        u = min(W, H * 1.4),
        tall = min(H, W * 0.95),
        sx = W * (W > H ? 0.7 : 0.66),
        rd = H * 0.665;
      const range = function (seed, y, h, step) {
        const r = rng(seed),
          o = [];
        let up = true;
        for (let x = -step; x < W + step * 2; x += step * mix(0.6, 1.3, r())) {
          o.push([x, y - h * (up ? mix(0.55, 1, r()) : mix(0.1, 0.42, r()))]);
          up = !up;
        }
        return o;
      };
      const R = [
        range(9, base, tall * 0.27, u * 0.12),
        range(31, base + H * 0.01, tall * 0.17, u * 0.09),
        range(57, base + H * 0.02, tall * 0.09, u * 0.07),
      ];
      return function (c, t, p) {
        const sy = mix(base - H * 0.015, H * 0.2, ease(p));
        c.fillStyle = down(c, 0, base, 0, "#17354b", 0.5, "#6d8090", 0.8, "#eaa06a", 1, "#ffdc9c");
        c.fillRect(0, 0, W, base + H * 0.05);
        light(c, function () {
          glow(c, sx, sy, max(W, H) * mix(0.4, 0.62, p), "255,206,130", mix(0.4, 0.62, p));
        });
        c.fillStyle = "#fff3cf";
        c.beginPath();
        c.arc(sx, sy, u * 0.042, 0, TAU);
        c.fill();
        for (let k = 0; k < 3; k++) {
          const q = R[k];
          c.fillStyle = ["#7c7f8c", "#4c5b69", "#2a3f49"][k];
          c.beginPath();
          c.moveTo(-10, H);
          for (const a of q) c.lineTo(a[0], a[1]);
          c.lineTo(W + 10, H);
          c.fill();
          if (k === 0) {
            for (let i = 1; i < q.length - 1; i++)
              if (q[i][1] < q[i - 1][1] && q[i][1] < base - tall * 0.16) {
                const h = tall * 0.04;
                shape(c, "rgba(255,230,200,.62)", [
                  q[i][0],
                  q[i][1],
                  q[i][0] + ((q[i + 1][0] - q[i][0]) * h) / max(h, q[i + 1][1] - q[i][1]),
                  q[i][1] + h,
                  q[i][0],
                  q[i][1] + h * 0.55,
                  q[i][0] + ((q[i - 1][0] - q[i][0]) * h * 0.8) / max(h, q[i - 1][1] - q[i][1]),
                  q[i][1] + h * 0.8,
                ]);
              }
          }
        }
        c.fillStyle = "#1b2f36";
        for (let i = 0; i < 6; i++) {
          const x = W * (0.05 + i * 0.075),
            h = u * (0.13 + 0.03 * hash(i)),
            y = base + H * 0.025;
          c.fillRect(x - u * 0.0018, y - h, u * 0.0036, h);
          c.beginPath();
          for (let k = 0; k < 3; k++) limb(c, x, y - h, u * 0.052, u * 0.0042, t * 1.1 + i * 0.9 + (k * TAU) / 3);
          c.fill();
        }
        c.fillStyle = down(c, base + H * 0.02, H, 0, "#5d5a3c", 0.18, "#2c3a30", 1, "#0a1412");
        c.fillRect(0, base + H * 0.02, W, H);
        // the road, and the truck that has been on it all night
        c.fillStyle = "#14191b";
        c.fillRect(0, rd, W, H * 0.028);
        c.fillStyle = "rgba(255,220,150,.55)";
        const dash = u * 0.05;
        for (let x = -frac(t * 0.8) * dash * 2 - dash; x < W; x += dash * 2)
          c.fillRect(x, rd + H * 0.013, dash, max(1, H * 0.0025));
        const tx = W * (0.46 + 0.05 * sin(t * 0.17)),
          k = u * 0.036,
          ty = rd + H * 0.018 + sin(t * 17) * 0.35;
        light(c, function () {
          cone(c, tx + k * 1.6, ty - k * 0.42, 0.045, u * 0.42, H * 0.045, "255,236,190", mix(0.6, 0.22, p));
        });
        c.fillStyle = "#0c1518";
        c.beginPath();
        c.rect(tx - k * 4.4, ty - k * 2.05, k * 4.35, k * 1.62);
        c.rect(tx + k * 0.12, ty - k * 1.62, k * 0.92, k * 1.26);
        c.rect(tx + k * 1, ty - k * 0.98, k * 0.62, k * 0.64);
        c.rect(tx - k * 4.4, ty - k * 0.46, k * 6, k * 0.14);
        c.fill();
        c.fillStyle = "rgba(255,214,150,.75)";
        c.fillRect(tx + k * 0.62, ty - k * 1.42, k * 0.34, k * 0.4);
        c.fillStyle = "rgba(255,212,150,.4)";
        c.fillRect(tx - k * 4.4, ty - k * 2.05, k * 4.35, max(1, k * 0.05));
        for (const q of [-4, -3.35, -0.5, 0.35, 1.25]) {
          c.fillStyle = "#05090a";
          c.beginPath();
          c.arc(tx + k * q, ty - k * 0.17, k * 0.29, 0, TAU);
          c.fill();
          c.fillStyle = "#39474b";
          c.beginPath();
          limb(c, tx + k * q, ty - k * 0.17, k * 0.16, k * 0.07, -t * 14);
          c.fill();
        }
        c.fillStyle = "#ff4a34";
        c.fillRect(tx - k * 4.44, ty - k * 0.62, k * 0.08, k * 0.14);
        // the posts go by, nearer than the truck
        c.fillStyle = "#071012";
        c.strokeStyle = "#071012";
        c.lineWidth = max(1, H * 0.002);
        const gap = u * 0.62,
          off = frac((t * 0.62 * 1.6 * dash) / gap) * gap;
        let last = null;
        for (let x = -off - gap; x < W + gap * 2; x += gap) {
          const y = H * 0.42;
          c.fillRect(x, y, u * 0.007, H);
          c.fillRect(x - u * 0.028, y + H * 0.016, u * 0.063, H * 0.006);
          if (last != null) {
            c.beginPath();
            c.moveTo(last - u * 0.024, y + H * 0.015);
            c.quadraticCurveTo((last + x) / 2, y + H * 0.055, x - u * 0.024, y + H * 0.015);
            c.moveTo(last + u * 0.031, y + H * 0.015);
            c.quadraticCurveTo((last + x) / 2, y + H * 0.052, x + u * 0.031, y + H * 0.015);
            c.stroke();
          }
          last = x;
        }
      };
    },

    /* A SHEET OF PAPER. The street is drawn while it loads, and they are walking on it already. */
    stick: function (W, H) {
      const base = H * 0.62,
        u = min(W, H * 1.4),
        r = rng(18),
        L = [];
      let sum = 0;
      const add = function (a) {
        let l = 0;
        for (let i = 2; i < a.length; i += 2) l += Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]);
        L.push([a, l, sum]);
        sum += l;
      };
      add([0, base, W, base]);
      for (let x = u * 0.02; x < W;) {
        const w = u * mix(0.09, 0.17, r()),
          h = H * mix(0.2, 0.44, r()),
          y = base;
        add([x, y, x, y - h, x + w, y - h, x + w, y]);
        const n = 2 + Math.floor(r() * 2),
          m = Math.floor(h / (u * 0.05));
        for (let j = 0; j < m; j++)
          for (let i = 0; i < n; i++) {
            const a = x + (w * (i + 0.28)) / n,
              b = y - h + u * 0.018 + j * u * 0.05,
              s = (w * 0.44) / n;
            if (b + s < y - u * 0.02) add([a, b, a + s, b, a + s, b + s, a, b + s, a, b]);
          }
        x += w + u * mix(0.005, 0.05, r());
      }
      add([0, base + H * 0.12, W, base + H * 0.12]);
      for (let x = 0; x < W; x += u * 0.1) add([x, base + H * 0.062, x + u * 0.05, base + H * 0.062]);
      const hats = ["#d8452e", "#2f6fd0", "#e0a21c", "#2f9158"];
      return function (c, t, p) {
        c.fillStyle = "#ece7da";
        c.fillRect(0, 0, W, H);
        c.strokeStyle = "rgba(90,130,170,.16)";
        c.lineWidth = 1;
        c.beginPath();
        for (let y = u * 0.03; y < H; y += u * 0.03) {
          c.moveTo(0, y);
          c.lineTo(W, y);
        }
        c.stroke();
        const till = sum * mix(0.12, 1, p);
        c.strokeStyle = "#1a1c22";
        c.lineWidth = max(1.6, u * 0.0036);
        c.lineCap = c.lineJoin = "round";
        c.beginPath();
        let px = 0,
          py = 0;
        for (const q of L) {
          if (q[2] > till) break;
          let left = till - q[2];
          const a = q[0];
          c.moveTo(a[0], a[1]);
          for (let i = 2; i < a.length && left > 0; i += 2) {
            const d = Math.hypot(a[i] - a[i - 2], a[i + 1] - a[i - 1]),
              k = min(1, left / d);
            px = mix(a[i - 2], a[i], k);
            py = mix(a[i - 1], a[i + 1], k);
            c.lineTo(px, py);
            left -= d;
          }
        }
        c.stroke();
        for (let i = 0; i < 7; i++) {
          const f = i % 2 ? 1 : -1,
            v = 0.03 + 0.02 * hash(i),
            k = frac(hash(i + 20) + t * v),
            x = (f > 0 ? k : 1 - k) * (W + u * 0.2) - u * 0.1,
            y = base + H * (0.02 + 0.105 * hash(i + 3)),
            h = u * mix(0.12, 0.16, hash(i + 3)),
            s = ((t * v * W) / h) * 3.4 + i,
            a = sin(s) * 0.55,
            hip = y - h * 0.45,
            sh = y - h * 0.76;
          c.lineWidth = max(2.4, h * 0.05);
          c.strokeStyle = "#1a1c22";
          c.beginPath();
          for (const g of [a, -a]) {
            c.moveTo(x, hip);
            c.lineTo(x + sin(g) * h * 0.24 + f * h * 0.04, hip + h * 0.23);
            c.lineTo(x + sin(g) * h * 0.46 - f * h * 0.03, y - max(0, -cos(s) * (g === a ? 1 : -1)) * h * 0.05);
            c.moveTo(x, sh);
            c.lineTo(x - sin(g) * h * 0.18, sh + h * 0.19);
            c.lineTo(x - sin(g) * h * 0.28 + f * h * 0.08, sh + h * 0.33);
          }
          c.moveTo(x, hip);
          c.lineTo(x + f * h * 0.015, sh - h * 0.03);
          c.stroke();
          c.fillStyle = "#1a1c22";
          c.beginPath();
          c.arc(x + f * h * 0.02, y - h * 0.89, h * 0.088, 0, TAU);
          c.fill();
          c.fillStyle = hats[i % 4];
          c.beginPath();
          c.arc(x + f * h * 0.02, y - h * 0.915, h * 0.094, Math.PI, 0);
          c.fill();
          c.fillRect(x + (f > 0 ? 0 : -h * 0.17), y - h * 0.93, h * 0.17, h * 0.026);
        }
        // the pen
        if (p < 0.995) {
          c.save();
          c.translate(px, py);
          c.rotate(-0.62 + sin(t * 9) * 0.04);
          c.fillStyle = "#1a1c22";
          shape(c, "#1a1c22", [0, 0, u * 0.011, -u * 0.028, u * 0.011, -u * 0.15, -u * 0.011, -u * 0.15, -u * 0.011, -u * 0.028]);
          c.fillStyle = "#d8452e";
          c.fillRect(-u * 0.011, -u * 0.17, u * 0.022, u * 0.026);
          c.restore();
        }
      };
    },

    /* TWO LINES AT DUSK. They come on as the load does; the guns behind them have begun. */
    npcwar: function (W, H) {
      const wide = W > H,
        hz = H * 0.44,
        near = H * (wide ? 0.69 : 0.66),
        fireX = W * (wide ? 0.63 : 0.58);
      // the men: [side, how near, two numbers of his own], the far ones first
      const N = wide ? 26 : 16,
        r = rng(909),
        men = [];
      for (let i = 0; i < N * 2; i++) men.push([i % 2, Math.pow(((i >> 1) + r() * 0.8) / N, 1.2), r(), r()]);
      men.sort(function (a, b) {
        return a[1] - b[1];
      });
      // a color gone some way into the dust of the field, by how far off he is
      const tint = function (R, G, B, far) {
        return "rgb(" + (mix(R, 128, far) | 0) + "," + (mix(G, 74, far) | 0) + "," + (mix(B, 46, far) | 0) + ")";
      };
      const COAT = [
          [21, 27, 44],
          [40, 19, 17],
        ],
        HELM = [
          [74, 122, 190],
          [204, 82, 58],
        ];
      for (const m of men) {
        const far = (1 - m[1]) * 0.7,
          a = COAT[m[0]],
          b = HELM[m[0]];
        m[4] = tint(a[0], a[1], a[2], far);
        m[5] = tint(b[0], b[1], b[2], far);
        m[6] = m[7] = 0;
      }
      const ground = function (x) {
        return hz + H * 0.01 * sin((x / W) * 9 + 1) - H * 0.012;
      };
      // a tank, its tracks on y, h tall, its gun to the side f; kick: how far the gun has come back
      const tank = function (c, x, y, h, f, kick, body, edge) {
        const X = function (v) {
          return x + f * v * h;
        };
        c.fillStyle = body;
        c.beginPath();
        poly(c, [
          X(-1.25),
          y - h * 0.34,
          X(1.1),
          y - h * 0.34,
          X(1.38),
          y - h * 0.2,
          X(1.12),
          y,
          X(-1.12),
          y,
          X(-1.36),
          y - h * 0.16,
        ]);
        poly(c, [X(-1.2), y - h * 0.32, X(-1.12), y - h * 0.6, X(0.86), y - h * 0.6, X(1.3), y - h * 0.32]);
        poly(c, [X(-0.72), y - h * 0.58, X(-0.62), y - h * 0.95, X(0.34), y - h * 0.95, X(0.62), y - h * 0.58]);
        c.fill();
        c.fillRect(min(X(0.4 - kick), X(1.95 - kick)), y - h * 0.83, h * 1.55, h * 0.09);
        c.fillRect(X(-0.2) - h * 0.14, y - h * 1.06, h * 0.28, h * 0.12);
        c.fillStyle = edge;
        c.fillRect(min(X(-0.62), X(0.34)), y - h * 0.955, h * 0.96, h * 0.035);
        c.fillRect(min(X(0.62), X(0.86)), y - h * 0.61, h * 0.24, h * 0.035);
      };
      // [side, how far ahead of the edge, how big, when it fires]
      const TANKS = [
        [0, 0.05, 0.05, 1.1],
        [0, 0.17, 0.062, 0],
        [1, 0.15, 0.05, 1.7],
      ];
      return function (c, t, p) {
        c.fillStyle = down(c, 0, hz, 0, "#10131d", 0.45, "#3b2a30", 0.78, "#a3552f", 1, "#f4aa5a");
        c.fillRect(0, 0, W, hz + 2);
        // the guns behind the hills
        light(c, function () {
          glow(c, W * 0.5, hz, max(W, H) * 0.45, "255,150,70", 0.5);
          for (let i = 0; i < 4; i++) {
            const T = 2.1 + i * 0.7,
              n = Math.floor(t / T + i * 0.27),
              u = frac(t / T + i * 0.27) * T;
            if (u < 0.45) glow(c, W * (0.08 + 0.84 * hash(n * 3 + i)), hz, H * 0.3, "255,206,140", 0.85 * (1 - u / 0.45));
          }
        });
        // something burns out there, and the smoke of it goes over the field
        for (let i = 0; i < 26; i++) {
          const u = frac(i / 26 + t * 0.022),
            drift = u * u * W * 0.16;
          glow(
            c,
            fireX + drift + sin(i * 2.4 + t * 0.12) * u * W * 0.05,
            hz - u * H * 0.46,
            H * mix(0.05, 0.22, u),
            i % 3 ? "26,20,26" : "74,42,32",
            0.95 * (1 - u) + 0.05,
          );
        }
        light(c, function () {
          glow(c, fireX, hz, H * 0.13, "255,140,50", 0.75 + 0.2 * sin(t * 9));
        });
        // the field, lit from behind
        c.fillStyle = down(c, hz, H, 0, "#7d4629", 0.14, "#54301f", 0.42, "#2c1a13", 1, "#080504");
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 20; x += 20) c.lineTo(x, ground(x));
        c.lineTo(W, H);
        c.fill();
        c.fillStyle = "rgba(20,11,8,.5)"; // (what the shells have left of it)
        for (let i = 0; i < 16; i++) {
          const d = hash(i + 70),
            y = mix(hz + H * 0.03, near + H * 0.02, d);
          c.beginPath();
          c.ellipse(W * hash(i + 50), y, H * mix(0.02, 0.09, d), H * mix(0.003, 0.012, d), 0, 0, TAU);
          c.fill();
        }
        // the dust they walk in, lit from behind: they stand out against it
        light(c, function () {
          for (let i = 0; i < 14; i++) {
            const s = i % 2,
              d = hash(i + 31),
              g = mix(0, 0.34, clamp(p * 0.8 + hash(i + 11) * 0.3, 0, 1)) + sin(t * 0.2 + i) * 0.02;
            glow(c, W * (s ? 1 - g : g), mix(hz + H * 0.01, near - H * 0.07, d), H * mix(0.1, 0.24, d), "214,112,56", 0.24);
          }
        });
        // the tanks, on the skyline
        for (const k of TANKS) {
          const f = k[0] ? -1 : 1,
            h = min(H, W * 1.1) * k[2],
            go = k[1] + 0.13 * p,
            x = W * (k[0] ? 1 - go : go),
            y = ground(x) + h * 0.12 + sin(t * 6 + k[3]) * h * 0.012,
            u = frac(t / 3.7 + k[3]) * 3.7;
          tank(c, x, y, h, f, 0.3 * max(0, 1 - u / 0.5), k[0] ? "#2a1512" : "#171a26", "rgba(255,190,112,.75)");
          if (u < 0.5)
            light(c, function () {
              glow(c, x + f * h * 2.05, y - h * 0.79, h * mix(1.5, 0.7, u / 0.5), "255,214,140", 1 - u / 0.5);
            });
        }
        // both sides come on, as far as the load is; the muzzles (m[6], m[7]) are where the rounds begin
        for (const m of men) {
          const f = m[0] ? -1 : 1,
            d = m[1],
            y = mix(hz + H * 0.012, near, d),
            h = H * mix(0.045, 0.2, d),
            step = t * (4.4 + m[2]) + m[3] * 9;
          const go = mix(0, 0.31, clamp(p * 0.8 + m[2] * 0.3, 0, 1)) + (m[3] - 0.5) * 0.22,
            x = W * (m[0] ? 1 - go : go);
          m[6] = x + f * h * 0.6;
          m[7] = y - h * 0.665;
          if (x < -h || x > W + h) continue;
          c.fillStyle = "rgba(14,8,6,.4)";
          c.beginPath();
          c.ellipse(x, y, h * 0.24, h * 0.03, 0, 0, TAU);
          c.fill();
          c.fillStyle = m[4];
          man(c, x, y, h, f, f * step, 1.36);
          c.beginPath();
          limb(c, x + f * h * 0.03, y - h * 0.655, h * 0.56, h * 0.045, f * 1.55);
          c.rect(x - f * h * 0.185 - h * 0.05, y - h * 0.74, h * 0.1, h * 0.24); // his pack
          c.fill();
          c.fillStyle = m[5];
          c.fillRect(x - h * 0.115 + f * h * 0.015, y - h * 1.015, h * 0.23, h * 0.085);
          c.fillRect(x - h * 0.13 + f * h * 0.03, y - h * 0.945, h * 0.26, h * 0.022);
          // the edge of him that is toward the fire
          const e = x < fireX ? 1 : -1;
          c.fillStyle = "rgba(255,170,92," + mix(0.75, 0.4, m[1]) + ")";
          c.fillRect(x + e * h * 0.115 - h * 0.012, y - h * 0.775, h * 0.024, h * 0.3);
          c.fillRect(x + f * h * 0.015 + e * h * 0.09 - h * 0.011, y - h * 0.93, h * 0.022, h * 0.135);
        }
        light(c, function () {
          c.lineCap = "round";
          for (let i = 0; i < 18; i++) {
            const T = 0.7 + hash(i) * 0.9,
              k = t / T + hash(i + 4),
              n = Math.floor(k),
              u = (k - n) * T,
              m = men[Math.floor(hash(n * 7 + i) * men.length)];
            const f = m[0] ? -1 : 1,
              h = H * mix(0.045, 0.2, m[1]);
            if (m[6] < 0 || m[6] > W) continue;
            if (u < 0.09) glow(c, m[6], m[7], h * 0.5, "255,232,170", 1 - u / 0.09);
            const from = u * W * 1.5,
              to = from + W * 0.075 * min(1, u * 6),
              rise = (hash(n + i) - 0.62) * 0.09,
              a = max(0, 0.95 - u * 0.8);
            c.strokeStyle = m[0] ? "rgba(255,150,96," + a + ")" : "rgba(255,226,150," + a + ")";
            c.lineWidth = max(1.1, h * 0.02);
            c.beginPath();
            c.moveTo(m[6] + f * from, m[7] + from * rise);
            c.lineTo(m[6] + f * to, m[7] + to * rise);
            c.stroke();
          }
        });
        // shells
        for (let i = 0; i < 3; i++) {
          const T = 3.3 + i,
            k = t / T + i * 0.4,
            n = Math.floor(k),
            u = ((k - n) * T) / 1.7;
          if (u > 1) continue;
          const d = hash(n + i * 9),
            x = W * (0.3 + 0.42 * hash(n * 5 + i)),
            y = mix(hz + H * 0.03, near - H * 0.04, d),
            z = H * mix(0.08, 0.17, d);
          if (u < 0.12)
            light(c, function () {
              glow(c, x, y, z * 1.8, "255,190,110", 1 - u / 0.12);
            });
          for (let j = 0; j < 7; j++) {
            const a = -Math.PI / 2 + (j - 3) * 0.2,
              q = z * (0.9 + 0.6 * hash(j + n)) * Math.pow(u, 0.45);
            glow(c, x + cos(a) * q, y + sin(a) * q + z * u * u * 0.7, z * (0.3 + 0.5 * u), "30,20,15", 0.95 * (1 - u));
          }
          c.fillStyle = "rgba(22,13,9," + (1 - u) + ")";
          for (let j = 0; j < 12; j++) {
            const a = -Math.PI / 2 + (j - 5.5) * 0.17,
              v = z * (1.6 + 1.2 * hash(j * 3 + n)),
              q = z * 0.05 * (0.6 + hash(j));
            c.fillRect(x + cos(a) * v * u, y + sin(a) * v * u + z * 2.4 * u * u, q, q);
          }
        }
      };
    },

    /* THE COLUMN. It begins with one man and gets longer; so does the day. */
    warlord: function (W, H) {
      const wide = W > H,
        u = min(W, H * 1.35),
        N = 15;
      const crest = function (x) {
        const k = x / W;
        return H * mix(0.625, 0.4, ease(k * 0.92 + 0.02)) + H * 0.012 * sin(k * 7 + 1);
      };
      const camel = function (c, x, y, s, st, lead) {
        // walks to the left, up the crest's other side; both legs of a side together, as camels do
        c.beginPath();
        for (let i = 0; i < 4; i++) {
          const a = sin(st + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.5 : 0)) * 0.3;
          limb(c, x + (i > 1 ? 0.3 : -0.3) * s, y - s * 0.72, s * 0.38, s * 0.085, a);
          const kx = x + (i > 1 ? 0.3 : -0.3) * s + sin(a) * s * 0.38,
            ky = y - s * 0.72 + cos(a) * s * 0.38;
          limb(c, kx, ky, s * 0.36, s * 0.06, a * 0.3 - max(0, cos(st + (i % 2 ? Math.PI : 0))) * 0.35);
        }
        c.ellipse(x, y - s * 0.82, s * 0.5, s * 0.2, 0, 0, TAU);
        c.fill();
        c.beginPath();
        c.ellipse(x + s * 0.03, y - s * 1.02, s * 0.21, s * 0.2, 0, 0, TAU);
        c.fill();
        const nod = sin(st * 2) * s * 0.03;
        c.lineWidth = s * 0.13;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(x - s * 0.42, y - s * 0.84);
        c.quadraticCurveTo(x - s * 0.74, y - s * 0.68, x - s * 0.76, y - s * 1.16 + nod);
        c.stroke();
        c.beginPath();
        c.ellipse(x - s * 0.86, y - s * 1.2 + nod, s * 0.17, s * 0.075, -0.16, 0, TAU);
        c.fill();
        const ry = y - s * 1.12 + nod * 0.4;
        c.beginPath();
        c.rect(x - s * 0.09, ry - s * 0.44, s * 0.25, s * 0.46);
        c.rect(x - s * 0.06, ry - s * 0.68, s * 0.2, s * 0.21);
        limb(c, x + s * 0.05, ry, s * 0.4, s * 0.12, -0.35);
        limb(c, x + s * 0.02, ry - s * 0.36, s * 0.36, s * 0.09, -0.8);
        limb(c, x + s * 0.12, ry - s * 0.05, s * 0.72, s * 0.04, Math.PI - 0.25);
        c.fill();
        if (lead) {
          c.fillRect(x + s * 0.2, ry - s * 1.1, s * 0.035, s * 1.2);
          const w = sin(st * 1.3) * s * 0.05;
          c.beginPath();
          c.moveTo(x + s * 0.23, ry - s * 1.1);
          c.quadraticCurveTo(x + s * 0.45, ry - s * 1.16 + w, x + s * 0.72, ry - s * 1.02 - w);
          c.lineTo(x + s * 0.68, ry - s * 0.76 - w);
          c.quadraticCurveTo(x + s * 0.45, ry - s * 0.84 + w, x + s * 0.23, ry - s * 0.76);
          c.fill();
        }
      };
      return function (c, t, p) {
        const sx = W * mix(wide ? 0.78 : 0.8, wide ? 0.6 : 0.56, p),
          sy = H * mix(0.36, 0.17, p);
        c.fillStyle = down(c, 0, H * 0.62, 0, "#3a2415", 0.35, "#8c5128", 0.75, "#e6984a", 1, "#ffd08a");
        c.fillRect(0, 0, W, H * 0.66);
        light(c, function () {
          glow(c, sx, sy, max(W, H) * 0.55, "255,190,96", 0.55);
        });
        c.fillStyle = "#fff0c4";
        c.beginPath();
        c.arc(sx, sy, u * 0.05, 0, TAU);
        c.fill();
        c.fillStyle = "#b4703a";
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 20; x += 20)
          c.lineTo(x, H * 0.52 - H * 0.055 * sin((x / W) * 5.2 + 0.4) - H * 0.02 * sin((x / W) * 11));
        c.lineTo(W, H);
        c.fill();
        c.fillStyle = "#8f5427";
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 20; x += 20) c.lineTo(x, H * 0.575 + H * 0.04 * sin((x / W) * 4.1 + 2.2));
        c.lineTo(W, H);
        c.fill();
        // the great dune: its edge has the sun, its face has not
        c.fillStyle = down(c, H * 0.38, H, 0, "#5b3416", 0.4, "#341c0c", 1, "#0f0804");
        c.beginPath();
        c.moveTo(0, H);
        for (let x = 0; x <= W + 12; x += 12) c.lineTo(x, crest(x));
        c.lineTo(W, H);
        c.fill();
        c.save();
        c.clip();
        c.lineWidth = max(1, H * 0.0022);
        for (let i = 0; i < 26; i++) {
          c.strokeStyle = "rgba(214,140,70," + 0.13 * (1 - i / 26) + ")";
          c.beginPath();
          for (let x = 0; x <= W + 24; x += 24) {
            const y = crest(x) + H * (0.02 + i * 0.019) + sin(x * 0.011 + i * 1.9) * H * 0.004;
            x ? c.lineTo(x, y) : c.moveTo(x, y);
          }
          c.stroke();
        }
        c.restore();
        c.strokeStyle = "rgba(255,216,146,.85)";
        c.lineWidth = max(1.5, H * 0.004);
        c.beginPath();
        for (let x = 0; x <= W + 12; x += 12) x ? c.lineTo(x, crest(x)) : c.moveTo(x, crest(x));
        c.stroke();
        const s = u * 0.05,
          gap = s * 2.25,
          n = 1 + p * (N - 1),
          head = W * (wide ? 0.42 : 0.26) - W * 0.02 * sin(t * 0.1);
        c.save();
        for (let i = 0; i < N; i++) {
          const k = clamp(n - i, 0, 1);
          if (!(k > 0)) break;
          const x = mix(W + s * 2, head + i * gap, ease(k)),
            y = crest(x);
          if (x > W + s * 2) continue;
          const a = 0.2 * k;
          c.fillStyle = "rgba(12,6,2," + a + ")";
          c.beginPath();
          poly(c, [x - s * 0.5, y, x + s * 0.5, y, x - s * 1.1, y + s * 2.7, x - s * 2, y + s * 2.7]);
          c.fill();
        }
        c.restore();
        c.fillStyle = c.strokeStyle = "#150b05";
        for (let i = 0; i < N; i++) {
          const k = clamp(n - i, 0, 1);
          if (!(k > 0)) break;
          const x = mix(W + s * 2, head + i * gap, ease(k));
          if (x < W + s * 2) camel(c, x, crest(x) + s * 0.05, s, t * 3.1 + i * 1.37, i === 0);
        }
        c.strokeStyle = "rgba(255,222,164,.3)";
        c.lineWidth = max(1, H * 0.002);
        c.beginPath();
        for (let i = 0; i < 60; i++) {
          const k = frac(hash(i) - t * (0.16 + 0.12 * hash(i + 3))),
            x = k * W * 1.1,
            y = crest(x) - H * 0.03 * hash(i + 9) * (0.6 + 0.4 * sin(t * 2 + i));
          c.moveTo(x, y);
          c.lineTo(x + W * 0.035, y + W * 0.004 * sin(i));
        }
        c.stroke();
      };
    },

    /* THE RAID. The lights feel for them; they are over the middle of the town when the load is done. */
    bombsurvivor: function (W, H) {
      const base = H * 0.64,
        u = min(W, H * 1.4),
        r = rng(1944),
        T = [];
      for (let x = -u * 0.03; x < W;) {
        const w = u * mix(0.035, 0.085, r()),
          k = 1 - abs(x / W - 0.6);
        T.push([x, H * mix(0.05, 0.17, r()) * (0.6 + k * 0.8), w, r()]);
        x += w * mix(0.9, 1.06, r());
      }
      const wing = function (c, x, y, s) {
        shape(c, "#04060a", [
          x + s * 0.55,
          y + s * 0.02,
          x - s * 0.18,
          y - s * 0.17,
          x - s * 1,
          y - s * 0.12,
          x - s * 1.02,
          y - s * 0.075,
          x - s * 0.36,
          y - s * 0.02,
          x - s * 0.5,
          y + s * 0.05,
          x - s * 0.2,
          y + s * 0.045,
          x - s * 0.3,
          y + s * 0.1,
          x + s * 0.1,
          y + s * 0.09,
        ]);
      };
      const beams = W > H ? [0.12, 0.34, 0.63, 0.9] : [0.1, 0.5, 0.92];
      return function (c, t, p) {
        c.fillStyle = down(c, 0, base, 0, "#060a14", 0.5, "#141d33", 0.82, "#40293a", 1, "#a34c2c");
        c.fillRect(0, 0, W, base + 2);
        c.fillStyle = "rgba(220,230,255,.55)";
        for (let i = 0; i < 60; i++) if (sin(t * 1.5 + i * 3) > -0.6) c.fillRect(hash(i) * W, hash(i + 70) * H * 0.36, 1.2, 1.2);
        const bx = mix(-W * 0.12, W * 0.6, p) + sin(t * 0.3) * W * 0.006,
          by = H * 0.2 + sin(t * 0.6) * H * 0.006,
          s = u * 0.115;
        const found = [];
        light(c, function () {
          glow(c, W * 0.6, base, max(W, H) * 0.36, "255,120,56", 0.42 + 0.06 * sin(t * 5) + 0.05 * sin(t * 13));
          for (let i = 0; i < beams.length; i++) {
            const x = W * beams[i],
              to = Math.atan2(by - base, bx - x),
              hold = clamp(1.6 - abs(bx - x) / (W * 0.3), 0, 1),
              a = mix(-Math.PI / 2 + sin(t * (0.35 + i * 0.08) + i * 2.1) * 0.62, to + sin(t * 2.4 + i) * 0.02, hold * hold);
            cone(c, x, base, a, max(W, H) * 0.95, u * 0.052, "196,216,255", 0.52);
            glow(c, x, base, u * 0.045, "226,238,255", 0.9);
            found.push(abs(a - to) < 0.06 ? 1 : 0);
          }
        });
        const seen = found.reduce(function (a, b) {
          return a + b;
        }, 0);
        // what the guns send up
        for (let i = 0; i < 9; i++) {
          const P = 1.5 + hash(i) * 0.9,
            n = Math.floor(t / P + hash(i + 2)),
            k = (frac(t / P + hash(i + 2)) * P) / 1.4;
          if (k > 1) continue;
          const x = bx + (hash(n * 3 + i) - 0.42) * u * 0.9,
            y = by + (hash(n * 5 + i) - 0.45) * H * 0.26,
            z = u * 0.026;
          if (k < 0.14)
            light(c, function () {
              glow(c, x, y, z * 3.2, "255,214,140", 1 - k / 0.14);
            });
          c.fillStyle = "rgba(16,18,26," + 0.8 * (1 - k) + ")";
          for (let j = 0; j < 5; j++) {
            c.beginPath();
            c.arc(
              x + cos(j * 1.9 + n) * z * 0.7 * (0.5 + k),
              y + sin(j * 2.3 + n) * z * 0.6 * (0.5 + k),
              z * (0.5 + k * 0.6),
              0,
              TAU,
            );
            c.fill();
          }
        }
        for (const q of [
          [0, 0, 1],
          [-1.75, 0.42, 0.82],
          [-1.45, -0.62, 0.76],
        ])
          wing(c, bx + q[0] * s, by + q[1] * s, s * q[2]);
        if (seen) {
          c.strokeStyle = "rgba(214,228,255," + 0.32 * seen + ")";
          c.lineWidth = max(1, s * 0.012);
          c.beginPath();
          c.moveTo(bx - s * 1.02, by - s * 0.075);
          c.lineTo(bx - s * 0.36, by - s * 0.02);
          c.moveTo(bx - s * 0.3, by + s * 0.1);
          c.lineTo(bx + s * 0.55, by + s * 0.02);
          c.stroke();
        }
        light(c, function () {
          c.lineCap = "round";
          c.lineWidth = max(1.4, H * 0.0036);
          for (let g = 0; g < 3; g++) {
            const gx = W * [0.22, 0.52, 0.8][g],
              a = Math.atan2(by - base, bx - gx + u * 0.05) + sin(t * 1.7 + g) * 0.05;
            if (frac(t * 0.4 + g * 0.37) > 0.55) continue;
            for (let i = 0; i < 9; i++) {
              const d = frac(t * 1.25 + i / 9) * H * 0.75;
              c.strokeStyle = "rgba(255," + (150 + g * 30) + ",90," + (1 - d / (H * 0.75)) + ")";
              c.beginPath();
              c.moveTo(gx + cos(a) * d, base + sin(a) * d + d * d * 0.0002);
              c.lineTo(gx + cos(a) * (d + H * 0.02), base + sin(a) * (d + H * 0.02));
              c.stroke();
            }
          }
        });
        c.fillStyle = "#080c14";
        for (const b of T) c.fillRect(b[0], base - b[1], b[2], b[1] + H);
        c.fillStyle = "rgba(255,190,110,.55)";
        for (const b of T)
          for (let j = 0; j < 7; j++)
            if (hash(b[3] * 80 + j) > 0.8)
              c.fillRect(b[0] + b[2] * (0.2 + 0.5 * hash(b[3] * 60 + j)), base - b[1] * (0.86 - j * 0.12), u * 0.004, u * 0.005);
        for (let i = 0; i < 3; i++) {
          const x = W * [0.47, 0.71, 0.3][i],
            k = clamp(p * 3 - i * 0.7, 0, 1);
          if (k > 0) {
            light(c, function () {
              glow(c, x, base - H * 0.01, u * 0.085 * k, "255,130,50", 0.85 + 0.15 * sin(t * 11 + i * 3));
            });
            for (let j = 0; j < 9; j++) {
              const v = frac(j / 9 + t * 0.09);
              c.fillStyle = "rgba(10,11,16," + 0.4 * (1 - v) * k + ")";
              c.beginPath();
              c.arc(x + v * u * 0.06 + sin(j + t * 0.4) * u * 0.008, base - v * H * 0.24, u * (0.012 + v * 0.035), 0, TAU);
              c.fill();
            }
          }
        }
      };
    },

    /* TURN TWO, UNDER THE LIGHTS. The masts come on one after another. */
    race: function (W, H) {
      const wide = W > H,
        cx = W * (wide ? 0.55 : 0.5),
        cy = H * (wide ? 0.6 : 0.56),
        rx = min(W * (wide ? 0.47 : 0.78), H * 0.95),
        ry = rx * (wide ? 0.3 : 0.34),
        u = rx;
      const cars = [];
      const col = ["#ff3b30", "#ffb020", "#f3f1ec", "#2f7bff", "#37c86b", "#ff6a1f", "#b14bff", "#19c3d6", "#f2e14a", "#e8447a"];
      for (let i = 0; i < 10; i++) cars.push([i * 0.17 + hash(i) * 0.06, 0.845 + 0.1 * hash(i + 5), col[i], hash(i + 9)]);
      const crowd = [];
      for (let i = 0; i < 900; i++) crowd.push([Math.PI + hash(i) * Math.PI, hash(i + 1000), hash(i + 2000)]);
      const ring = function (c, k, dy) {
        c.ellipse(cx, cy + (dy || 0), rx * k, ry * k, 0, 0, TAU);
      };
      return function (c, t, p) {
        c.fillStyle = down(c, 0, H, 0, "#05070d", 0.4, "#0d1220", 1, "#07080c");
        c.fillRect(0, 0, W, H);
        // the stand, and those who have come
        c.fillStyle = "#151a28";
        c.beginPath();
        c.ellipse(cx, cy - ry * 0.1, rx * 1.36, ry * 2.02, 0, Math.PI, 0);
        c.lineTo(cx + rx * 1.12, cy);
        c.ellipse(cx, cy, rx * 1.12, ry * 1.2, 0, 0, Math.PI, true);
        c.closePath();
        c.fill();
        const hues = ["#5a6274", "#7a4038", "#3f5a86", "#8a8370"];
        for (let k = 0; k < 4; k++) {
          c.fillStyle = hues[k];
          c.globalAlpha = 0.35 + 0.5 * p;
          c.beginPath();
          for (let i = k; i < crowd.length; i += 4) {
            const q = crowd[i],
              a = mix(1.16, 1.33, q[1]),
              b = mix(1.32, 1.95, q[1]),
              j = sin(t * 6 + i) > 0.8 ? -1.5 : 0;
            c.rect(cx + cos(q[0]) * rx * a, cy - ry * 0.05 + sin(q[0]) * ry * b + j, max(1.6, u * 0.0055), max(1.8, u * 0.0062));
          }
          c.fill();
        }
        c.globalAlpha = 1;
        light(c, function () {
          for (let i = 0; i < 7; i++) {
            const n = Math.floor(t * 2.3 + i * 0.31),
              k = frac(t * 2.3 + i * 0.31),
              q = crowd[Math.floor(hash(n * 3 + i) * 900)];
            if (k < 0.22)
              glow(
                c,
                cx + cos(q[0]) * rx * mix(1.16, 1.33, q[1]),
                cy + sin(q[0]) * ry * mix(1.32, 1.95, q[1]),
                u * 0.03,
                "235,244,255",
                1 - k / 0.22,
              );
          }
        });
        // the masts
        const M = 6;
        for (let i = 0; i < M; i++) {
          const a = Math.PI * (1.07 + (0.86 * i) / (M - 1)),
            x = cx + cos(a) * rx * 1.4,
            y0 = cy + sin(a) * ry * 1.9,
            y = y0 - H * 0.12,
            on = clamp(p * (M + 1.2) - i, 0, 1),
            f = on > 0 && on < 0.5 ? (hash(Math.floor(t * 18) + i) > 0.4 ? 1 : 0.2) * on * 2 : on;
          c.fillStyle = "#1c2233";
          c.fillRect(x - u * 0.004, y, u * 0.008, y0 - y + ry * 0.4);
          c.fillRect(x - u * 0.036, y - u * 0.02, u * 0.072, u * 0.03);
          c.fillStyle = "rgba(255,250,236," + mix(0.12, 1, f) + ")";
          for (let k = 0; k < 8; k++)
            c.fillRect(x - u * 0.032 + (k % 4) * u * 0.0175, y - u * 0.016 + (k > 3 ? u * 0.013 : 0), u * 0.011, u * 0.009);
          if (f > 0)
            light(c, function () {
              glow(c, x, y, u * 0.24, "226,236,255", 0.75 * f);
              cone(c, x, y, Math.atan2(cy - y, (cx - x) * 0.75), u * 0.9, u * 0.17, "206,222,255", 0.13 * f);
            });
        }
        // the bowl: outside wall, banking, apron, infield
        c.fillStyle = "#c9ccd2";
        c.beginPath();
        ring(c, 1.115, -ry * 0.09);
        ring(c, 1.03, 0);
        c.fill("evenodd");
        c.fillStyle = "#e5342b";
        c.beginPath();
        ring(c, 1.118, -ry * 0.12);
        ring(c, 1.108, -ry * 0.085);
        c.fill("evenodd");
        const lit = 0.25 + 0.75 * p;
        c.fillStyle = "rgb(" + Math.round(62 * lit) + "," + Math.round(66 * lit) + "," + Math.round(76 * lit) + ")";
        c.beginPath();
        ring(c, 1.09, -ry * 0.04);
        ring(c, 0.76);
        c.fill("evenodd");
        c.fillStyle = "rgba(10,11,14,.4)";
        c.beginPath();
        ring(c, 0.93);
        ring(c, 0.87);
        c.fill("evenodd");
        c.strokeStyle = "rgba(255,255,255," + 0.7 * lit + ")";
        c.lineWidth = max(1.2, u * 0.004);
        c.beginPath();
        ring(c, 0.77);
        c.stroke();
        c.fillStyle = "rgb(" + Math.round(24 * lit) + "," + Math.round(52 * lit) + "," + Math.round(30 * lit) + ")";
        c.beginPath();
        ring(c, 0.7);
        c.fill();
        c.strokeStyle = "rgba(255,214,70,.6)";
        c.beginPath();
        ring(c, 0.71);
        c.stroke();
        light(c, function () {
          glow(c, cx, cy + ry * 0.7, u * 0.8, "206,220,255", 0.16 * p);
        });
        // the field: tail lamps first, then the light on the ground ahead, then the car
        const sp = mix(0.55, 0.95, p),
          P = cars
            .map(function (q) {
              const a = -(t * sp + 40) + q[0];
              return [a, q];
            })
            .sort(function (a, b) {
              return sin(a[0]) - sin(b[0]);
            });
        light(c, function () {
          for (const o of P) {
            const a = o[0],
              k = o[1][1],
              z = 0.62 + (0.38 * (sin(a) + 1)) / 2;
            c.lineCap = "round";
            for (let i = 0; i < 7; i++) {
              c.strokeStyle = "rgba(255,54,36," + 0.34 * (1 - i / 7) + ")";
              c.lineWidth = u * 0.012 * z * (1 - i / 9);
              c.beginPath();
              c.ellipse(cx, cy - u * 0.012 * z, rx * k, ry * k, 0, a + i * 0.04 + 0.035, a + (i + 1) * 0.04 + 0.035);
              c.stroke();
            }
            const nx = cx + cos(a - 0.05) * rx * k,
              ny = cy + sin(a - 0.05) * ry * k;
            cone(c, nx, ny, Math.atan2(-cos(a - 0.1) * ry, sin(a - 0.1) * rx), u * 0.2 * z, u * 0.04 * z, "255,246,220", 0.6);
          }
        });
        for (const o of P) {
          const a = o[0],
            k = o[1][1],
            z = 0.62 + (0.38 * (sin(a) + 1)) / 2,
            x = cx + cos(a) * rx * k,
            y = cy + sin(a) * ry * k,
            dx = sin(a) * rx,
            dy = -cos(a) * ry,
            l = Math.hypot(dx, dy) || 1,
            ux = dx / l,
            uy = dy / l,
            L = u * 0.052 * z * (0.55 + 0.45 * abs(ux)),
            w = u * 0.021 * z;
          c.fillStyle = "rgba(0,0,0,.5)";
          c.beginPath();
          c.ellipse(x, y + w * 0.5, L * 1.05, w * 0.7, Math.atan2(uy, ux), 0, TAU);
          c.fill();
          shape(c, o[1][2], [
            x - ux * L,
            y - uy * L - w * 0.25,
            x - ux * L,
            y - uy * L - w * 0.95,
            x - ux * L * 0.4,
            y - uy * L * 0.4 - w * 1.1,
            x + ux * L * 0.95,
            y + uy * L * 0.95 - w * 0.75,
            x + ux * L,
            y + uy * L - w * 0.1,
            x + ux * L,
            y + uy * L + w * 0.25,
            x - ux * L,
            y - uy * L + w * 0.3,
          ]);
          shape(c, "#0a0c12", [
            x - ux * L * 0.55,
            y - uy * L * 0.55 - w * 1.02,
            x - ux * L * 0.3,
            y - uy * L * 0.3 - w * 1.65,
            x + ux * L * 0.12,
            y + uy * L * 0.12 - w * 1.62,
            x + ux * L * 0.42,
            y + uy * L * 0.42 - w * 0.95,
          ]);
          shape(c, o[1][2], [
            x - ux * L * 0.32,
            y - uy * L * 0.32 - w * 1.62,
            x - ux * L * 0.28,
            y - uy * L * 0.28 - w * 1.8,
            x + ux * L * 0.1,
            y + uy * L * 0.1 - w * 1.76,
            x + ux * L * 0.14,
            y + uy * L * 0.14 - w * 1.58,
          ]);
        }
      };
    },

    /* THE HOUSE AT DUSK. The motorcade comes up the drive, and by the time it is at the steps every window is lit. */
    president: function (W, H) {
      const wide = W > H,
        by = H * 0.61,
        u = min(W * (wide ? 0.62 : 1.02), H * 1.05),
        x0 = W * (wide ? 0.6 : 0.5),
        stone = "#aeb6c4",
        dark = "#5c6680";
      const wins = [];
      for (let f = 0; f < 2; f++)
        for (let i = 0; i < 11; i++) {
          const x = -0.42 + i * 0.084;
          if (abs(x) < 0.15) continue;
          wins.push([x, 0.075 + f * 0.085, hash(i * 3 + f * 17)]);
        }
      for (let i = 0; i < 4; i++) wins.push([-0.09 + i * 0.06, 0.075, 0.1 + 0.2 * i], [-0.09 + i * 0.06, 0.16, 0.15 + 0.22 * i]);
      return function (c, t, p) {
        c.fillStyle = down(c, 0, by, 0, "#0b1430", 0.55, "#2c3b68", 0.86, "#8a6a86", 1, "#e09a72");
        c.fillRect(0, 0, W, by + 2);
        c.fillStyle = "rgba(230,236,255,.6)";
        for (let i = 0; i < 46; i++) if (sin(t * 1.2 + i * 2.7) > -0.5) c.fillRect(hash(i) * W, hash(i + 60) * H * 0.3, 1.3, 1.3);
        c.fillStyle = "#1b2438";
        for (let i = 0; i < 40; i++) {
          const s = u * (0.035 + 0.035 * hash(i + 4));
          c.beginPath();
          c.arc((i / 39) * W, by - s * 0.55, s, 0, TAU);
          c.fill();
        }
        c.fillStyle = down(c, by, H, 0, "#22362f", 0.3, "#15241f", 1, "#070d0b");
        c.fillRect(0, by - 1, W, H);
        const X = function (k) {
            return x0 + k * u;
          },
          Y = function (k) {
            return by - k * u;
          },
          up = function (k) {
            return clamp((p * 1.15 - k) * 6, 0, 1);
          };
        light(c, function () {
          glow(c, X(0), Y(0.05), u * 0.75, "255,206,150", 0.1 + 0.22 * p);
        });
        c.fillStyle = down(c, Y(0.25), by, 0, stone, 1, dark);
        c.fillRect(X(-0.47), Y(0.225), u * 0.94, u * 0.225);
        c.fillStyle = "#7f889c";
        c.fillRect(X(-0.485), Y(0.24), u * 0.97, u * 0.017);
        c.fillStyle = "#4a536b";
        for (let i = 0; i < 46; i++) c.fillRect(X(-0.48 + i * 0.0209), Y(0.262), u * 0.006, u * 0.022);
        c.fillRect(X(-0.485), Y(0.266), u * 0.97, u * 0.006);
        for (const w of wins) {
          const k = up(w[2]);
          c.fillStyle = "#2a3348";
          c.fillRect(X(w[0] - 0.014), Y(w[1] + 0.046), u * 0.028, u * 0.05);
          if (k > 0) {
            c.fillStyle = "rgba(255,214,140," + k + ")";
            c.fillRect(X(w[0] - 0.012), Y(w[1] + 0.044), u * 0.024, u * 0.046);
            c.fillStyle = "rgba(90,70,50,.55)";
            c.fillRect(X(w[0] - 0.001), Y(w[1] + 0.044), u * 0.002, u * 0.046);
            c.fillRect(X(w[0] - 0.012), Y(w[1] + 0.021), u * 0.024, u * 0.002);
          }
        }
        // the portico
        light(c, function () {
          glow(c, X(0), Y(0.1), u * 0.17, "255,220,160", 0.5 * up(0.2));
        });
        const g = c.createLinearGradient(X(-0.14), 0, X(0.14), 0);
        g.addColorStop(0, "#e4e6ea");
        g.addColorStop(1, "#8b93a8");
        for (let i = 0; i < 6; i++) {
          const x = -0.128 + i * 0.0512;
          c.fillStyle = "#4a536b";
          c.fillRect(X(x + 0.006), Y(0.222), u * 0.013, u * 0.21);
          c.fillStyle = g;
          c.fillRect(X(x - 0.0095), Y(0.222), u * 0.017, u * 0.21);
          c.fillRect(X(x - 0.013), Y(0.23), u * 0.024, u * 0.009);
          c.fillRect(X(x - 0.013), Y(0.02), u * 0.024, u * 0.009);
        }
        c.fillStyle = "#d3d7de";
        c.fillRect(X(-0.152), Y(0.252), u * 0.304, u * 0.024);
        shape(c, "#c2c8d2", [X(-0.162), Y(0.252), X(0), Y(0.325), X(0.162), Y(0.252)]);
        shape(c, "#8b93a8", [X(-0.125), Y(0.26), X(0), Y(0.313), X(0.125), Y(0.26)]);
        for (let i = 0; i < 4; i++) {
          c.fillStyle = ["#aab1bf", "#99a1b2", "#878fa2", "#737c92"][i];
          c.fillRect(X(-0.15 - i * 0.009), Y(0.014 - i * 0.0045), u * (0.3 + i * 0.018), u * 0.006);
        }
        // the flag
        const fx = X(0),
          fy = Y(0.5),
          fl = u * 0.15,
          fh = u * 0.082;
        c.fillStyle = "#cfd4dd";
        c.fillRect(fx - u * 0.0022, fy, u * 0.0044, u * 0.18);
        c.beginPath();
        c.arc(fx, fy, u * 0.006, 0, TAU);
        c.fill();
        for (let i = 0; i < 24; i++) {
          const k = i / 24,
            wv = function (q) {
              return sin(q * 7 - t * 4.6) * fh * 0.13 * q + q * q * fh * 0.14;
            },
            y = fy + u * 0.006 + wv(k),
            sh = 0.72 + 0.28 * cos(k * 7 - t * 4.6);
          for (let b = 0; b < 3; b++) {
            const m = b === 1 ? [236, 232, 220] : [34, 62, 122];
            c.fillStyle = "rgb(" + Math.round(m[0] * sh) + "," + Math.round(m[1] * sh) + "," + Math.round(m[2] * sh) + ")";
            c.fillRect(fx + u * 0.002 + k * fl, y + (b * fh) / 3, fl / 24 + 0.7, fh / 3 + 0.6);
          }
        }
        // the drive, the fountain, and who is coming up it
        c.strokeStyle = "#5d5a5c";
        c.lineWidth = H * 0.032;
        c.beginPath();
        c.ellipse(X(0), by + H * 0.062, u * 0.42, H * 0.05, 0, 0, TAU);
        c.stroke();
        c.lineWidth = H * 0.03;
        c.beginPath();
        c.moveTo(X(0.4), by + H * 0.07);
        c.quadraticCurveTo(X(0.75), by + H * 0.075, W * 1.05, by + H * 0.1);
        c.stroke();
        c.fillStyle = "#9aa3b2";
        c.beginPath();
        c.ellipse(X(0), by + H * 0.066, u * 0.09, H * 0.014, 0, 0, TAU);
        c.fill();
        c.fillStyle = "#33506a";
        c.beginPath();
        c.ellipse(X(0), by + H * 0.063, u * 0.08, H * 0.011, 0, 0, TAU);
        c.fill();
        c.fillStyle = "rgba(226,238,250,.75)";
        for (let i = 0; i < 56; i++) {
          const k = frac((i / 56) * 7 + t * 0.9 + hash(i)),
            a = i * 2.4,
            d = u * 0.066 * k;
          c.fillRect(
            X(0) + cos(a) * d,
            by + H * 0.06 + sin(a) * d * 0.16 - u * 0.1 * 4 * k * (1 - k) * 0.72 - 1,
            max(1.2, u * 0.003),
            max(1.6, u * 0.005),
          );
        }
        const way = function (k) {
          k = clamp(k, 0, 1);
          if (k < 0.5) {
            const q = k * 2,
              a = X(0.42),
              m = X(0.75),
              e = W * 1.12,
              v = 1 - q;
            return [v * v * a + 2 * v * q * m + q * q * e, by + H * mix(0.066, 0.104, q)];
          }
          return [0, 0];
        };
        const lead = mix(0.5, 0.0, ease(p));
        for (let i = 5; i >= 0; i--) {
          const k = lead + i * 0.052 * (W / u > 1.2 ? 1 : 1.5),
            on = k <= 0.5 ? way(k) : [W * 1.3, by],
            over = lead < 0.02 ? 0 : 0,
            x = on[0] + over,
            y = on[1] + H * 0.008,
            s = u * 0.05 * (1 + 0.15 * k);
          if (x > W + s * 2) continue;
          light(c, function () {
            cone(c, x - s * 1.05, y - s * 0.3, Math.PI + 0.02, u * 0.2, u * 0.022, "255,242,214", 0.5);
            if (i === 0 || i === 5) {
              const b = frac(t * 2.6 + i * 0.3);
              glow(c, x, y - s * 0.95, u * 0.07, b < 0.5 ? "255,40,40" : "60,110,255", 0.95 * abs(sin(b * TAU)));
            }
          });
          c.fillStyle = "#06080d";
          c.beginPath();
          c.rect(x - s, y - s * 0.55, s * 2, s * 0.42);
          poly(c, [x - s * 0.62, y - s * 0.52, x - s * 0.42, y - s * 0.92, x + s * 0.85, y - s * 0.92, x + s * 0.98, y - s * 0.52]);
          c.fill();
          c.fillStyle = "#1a2336";
          c.fillRect(x - s * 0.34, y - s * 0.84, s * 1.05, s * 0.24);
          c.fillStyle = "#020305";
          for (const q of [-0.6, 0.62]) {
            c.beginPath();
            c.arc(x + q * s, y - s * 0.12, s * 0.17, 0, TAU);
            c.fill();
          }
          c.fillStyle = "#fff6dc";
          c.fillRect(x - s * 1.02, y - s * 0.42, s * 0.07, s * 0.12);
          c.fillStyle = "#ff3a2a";
          c.fillRect(x + s * 0.95, y - s * 0.45, s * 0.06, s * 0.14);
        }
      };
    },

    /* DOWN. One lamp, the wreck it finds, and something much larger that passes behind the light. */
    deadwater: function (W, H) {
      const u = min(W, H * 1.3),
        wide = W > H,
        r = rng(5),
        snow = [];
      for (let i = 0; i < 170; i++) snow.push([r(), r(), r(), r()]);
      return function (c, t, p) {
        const deep = p,
          k = 1 - deep * 0.78,
          sink = p * H * 0.9 + t * H * 0.02;
        c.fillStyle = down(
          c,
          0,
          H,
          0,
          "rgb(" + Math.round(20 * k) + "," + Math.round(96 * k) + "," + Math.round(120 * k) + ")",
          0.5,
          "rgb(" + Math.round(6 * k) + "," + Math.round(44 * k + 6) + "," + Math.round(64 * k + 10) + ")",
          1,
          "#01070d",
        );
        c.fillRect(0, 0, W, H);
        light(c, function () {
          for (let i = 0; i < 7; i++) {
            const x = W * (0.2 + i * 0.11) + sin(t * 0.3 + i * 2) * W * 0.02,
              a = 0.12 * k * k * (0.6 + 0.4 * sin(t * 0.8 + i));
            const g = c.createLinearGradient(0, 0, 0, H * 0.7);
            g.addColorStop(0, "rgba(150,226,230," + a + ")");
            g.addColorStop(1, "rgba(150,226,230,0)");
            c.fillStyle = g;
            c.beginPath();
            poly(c, [x, 0, x + W * 0.02, 0, x + W * 0.05, H * 0.7, x - W * 0.05, H * 0.7]);
            c.fill();
          }
        });
        // it is there, and then it is not
        const m = frac(t / 17 + 0.38),
          mx = mix(W * 1.35, -W * 0.75, m),
          my = H * (0.34 + 0.05 * sin(m * 5)),
          ml = u * 1.1,
          mo = 0.62 * sin(m * Math.PI);
        c.fillStyle = "rgba(1,8,13," + mo + ")";
        c.beginPath();
        c.moveTo(mx, my);
        c.quadraticCurveTo(mx + ml * 0.2, my - ml * 0.12, mx + ml * 0.4, my - ml * 0.1);
        c.lineTo(mx + ml * 0.5, my - ml * 0.22);
        c.lineTo(mx + ml * 0.53, my - ml * 0.09);
        c.quadraticCurveTo(mx + ml * 0.75, my - ml * 0.05, mx + ml * 0.88, my - ml * 0.012);
        const tw = sin(t * 1.7) * ml * 0.02;
        c.lineTo(mx + ml * 1.02, my - ml * 0.17 + tw);
        c.lineTo(mx + ml * 0.97, my + tw);
        c.lineTo(mx + ml * 1, my + ml * 0.12 + tw);
        c.lineTo(mx + ml * 0.87, my + ml * 0.02);
        c.quadraticCurveTo(mx + ml * 0.55, my + ml * 0.1, mx + ml * 0.42, my + ml * 0.08);
        c.lineTo(mx + ml * 0.4, my + ml * 0.2);
        c.lineTo(mx + ml * 0.3, my + ml * 0.09);
        c.quadraticCurveTo(mx + ml * 0.1, my + ml * 0.07, mx, my);
        c.fill();
        // the wreck comes up from below
        const wy = mix(H * 1.05, H * 0.6, ease(p)),
          wx = W * (wide ? 0.62 : 0.5),
          dx = W * (wide ? 0.55 : 0.5) + sin(t * 0.4) * W * 0.02,
          dy = H * 0.24 + sin(t * 0.9) * H * 0.008,
          la = Math.PI / 2 + 0.12 + sin(t * 0.55) * 0.3,
          ll = H * 0.66;
        const wreck = function (col) {
          c.fillStyle = col;
          c.beginPath();
          poly(c, [
            wx - u * 0.46,
            wy + u * 0.07,
            wx - u * 0.36,
            wy - u * 0.02,
            wx + u * 0.2,
            wy + u * 0.03,
            wx + u * 0.42,
            wy - u * 0.02,
            wx + u * 0.36,
            wy + u * 0.17,
            wx - u * 0.3,
            wy + u * 0.18,
          ]);
          poly(c, [
            wx + u * 0.02,
            wy + u * 0.02,
            wx + u * 0.05,
            wy - u * 0.09,
            wx + u * 0.18,
            wy - u * 0.075,
            wx + u * 0.19,
            wy + u * 0.04,
          ]);
          limb(c, wx - u * 0.12, wy + u * 0.02, u * 0.27, u * 0.012, Math.PI - 0.3);
          limb(c, wx + u * 0.12, wy - u * 0.08, u * 0.1, u * 0.03, Math.PI + 0.2);
          c.fill();
          c.beginPath();
          c.moveTo(0, H);
          for (let x = 0; x <= W + 20; x += 20)
            c.lineTo(x, wy + u * 0.16 + sin((x / W) * 8) * H * 0.012 + sin((x / W) * 23) * H * 0.004);
          c.lineTo(W, H);
          c.fill();
        };
        wreck("#020a10");
        const inCone = function () {
          c.beginPath();
          c.moveTo(dx, dy);
          c.lineTo(dx + cos(la - 0.24) * ll, dy + sin(la - 0.24) * ll);
          c.arc(dx, dy, ll, la - 0.24, la + 0.24);
          c.closePath();
        };
        c.save();
        inCone();
        c.clip();
        const g2 = c.createRadialGradient(dx, dy, 0, dx, dy, ll);
        g2.addColorStop(0, "#7b6a48");
        g2.addColorStop(0.6, "#4d4a3a");
        g2.addColorStop(1, "#04121a");
        wreck(g2);
        c.fillStyle = "rgba(2,8,12,.65)";
        for (let i = 0; i < 9; i++) {
          c.beginPath();
          c.arc(wx - u * 0.29 + i * u * 0.062, wy + u * (0.075 + 0.012 * (i % 2)), u * 0.011, 0, TAU);
          c.fill();
        }
        c.strokeStyle = "rgba(2,8,12,.5)";
        c.lineWidth = u * 0.004;
        c.beginPath();
        for (let i = 0; i < 5; i++) {
          c.moveTo(wx - u * 0.42, wy + u * (0.05 + i * 0.026));
          c.lineTo(wx + u * 0.4, wy + u * (0.045 + i * 0.026));
        }
        c.stroke();
        c.restore();
        light(c, function () {
          for (const q of [
            [0.24, 0.3],
            [0.15, 0.22],
          ]) {
            const g = c.createRadialGradient(dx, dy, 0, dx, dy, ll);
            g.addColorStop(0, "rgba(255,232,170," + q[1] * 1.5 + ")");
            g.addColorStop(0.45, "rgba(214,220,170," + q[1] * 0.5 + ")");
            g.addColorStop(1, "rgba(120,190,190,0)");
            c.fillStyle = g;
            c.beginPath();
            c.moveTo(dx, dy);
            c.arc(dx, dy, ll, la - q[0], la + q[0]);
            c.closePath();
            c.fill();
          }
          glow(c, dx, dy, u * 0.05, "255,244,210", 1);
        });
        // the diver, head down, kicking
        const s = u * 0.105;
        c.save();
        c.translate(dx, dy);
        c.rotate(la - Math.PI / 2 + 0.25);
        c.fillStyle = "#02070b";
        c.beginPath();
        c.rect(-s * 0.13, -s * 0.72, s * 0.26, s * 0.44);
        c.rect(-s * 0.1, -s * 0.27, s * 0.2, s * 0.2);
        c.rect(s * 0.11, -s * 0.74, s * 0.13, s * 0.42);
        limb(c, 0, -s * 0.36, s * 0.42, s * 0.085, 0.14);
        for (let i = 0; i < 2; i++) {
          const a = sin(t * 3 + i * Math.PI) * 0.35;
          limb(c, i ? s * 0.06 : -s * 0.06, -s * 0.7, s * 0.44, s * 0.1, Math.PI + a);
          const ex = (i ? s * 0.06 : -s * 0.06) + sin(Math.PI + a) * s * 0.44,
            ey = -s * 0.7 + cos(Math.PI + a) * s * 0.44;
          limb(c, ex, ey, s * 0.3, s * 0.13, Math.PI + a * 1.8 + 0.2);
        }
        c.fill();
        c.restore();
        c.strokeStyle = "rgba(6,16,22,.9)";
        c.lineWidth = max(1, u * 0.0022);
        c.beginPath();
        c.moveTo(dx - s * 0.1, dy - s * 0.6);
        c.quadraticCurveTo(dx - W * 0.05, dy - H * 0.14, dx - W * 0.02 + sin(t * 0.5) * W * 0.01, -4);
        c.stroke();
        // what is in the water: it rises, because he sinks
        for (const q of snow) {
          const x = frac(q[0] + sin(t * 0.2 + q[2] * 9) * 0.01) * W,
            y = frac(q[1] - (sink / H) * (0.4 + q[2])) * H,
            d = Math.hypot(x - dx, y - dy),
            a = Math.atan2(y - dy, x - dx),
            inn = d < ll && abs(a - la) < 0.24 ? 1 - d / ll : 0;
          c.fillStyle = inn ? "rgba(255,244,206," + (0.25 + 0.75 * inn) + ")" : "rgba(170,214,220," + 0.16 * (0.4 + q[3]) + ")";
          const z = max(1, u * 0.0032 * (0.5 + q[3]) * (inn ? 1.35 : 1));
          c.fillRect(x, y, z, z);
        }
        c.strokeStyle = "rgba(196,232,238,.55)";
        c.lineWidth = max(1, u * 0.002);
        for (let i = 0; i < 14; i++) {
          const v = frac(hash(i) + t * 0.24),
            x = dx - s * 0.1 + sin(t * 3 + i * 2) * s * 0.12 + (hash(i + 3) - 0.5) * s * 0.4,
            y = dy - s * 0.2 - v * H * 0.3;
          c.globalAlpha = 1 - v;
          c.beginPath();
          c.arc(x, y, u * 0.004 * (0.6 + v + hash(i + 8)), 0, TAU);
          c.stroke();
        }
        c.globalAlpha = 1;
      };
    },
  };

  // ======================================================================
  //  A FRAME OF IT: the picture, the shade the name stands on, the dark of
  //  the corners, and a grain that keeps the dark gradients from banding.
  // ======================================================================
  function Painter(id, paper) {
    const make = SCENES[id] || SCENES.city;
    let W = 0,
      H = 0,
      S = 1,
      draw = null,
      shade = null,
      corners = null,
      grain = null;
    // (what is the same in every frame is made with the first one of a size)
    function finish(c) {
      const rgb = paper ? "236,231,218" : "4,6,9";
      shade = down(c, H * 0.56, H, 0, "rgba(" + rgb + ",0)", 0.5, "rgba(" + rgb + ",.62)", 1, "rgba(" + rgb + ",.92)");
      corners = c.createRadialGradient(W * 0.55, H * 0.42, min(W, H) * 0.35, W * 0.55, H * 0.42, max(W, H) * 0.8);
      corners.addColorStop(0, "rgba(2,3,6,0)");
      corners.addColorStop(1, "rgba(2,3,6,.62)");
      grain = c.createPattern(sheet(96, 96, noise), "repeat");
    }
    return {
      size: function (w, h, s) {
        W = w;
        H = h;
        S = s;
        draw = make(w, h);
        shade = null;
      },
      frame: function (c, t, p) {
        if (!shade) finish(c);
        c.setTransform(S, 0, 0, S, 0, 0);
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
        draw(c, t, p);
        c.globalAlpha = 1;
        c.fillStyle = shade;
        c.fillRect(0, H * 0.56, W, H * 0.44);
        if (!paper) {
          c.fillStyle = corners;
          c.fillRect(0, 0, W, H);
        }
        const o = Math.floor(t * 12) % 7;
        c.setTransform(1, 0, 0, 1, -o * 13, -o * 29);
        c.fillStyle = grain;
        c.fillRect(0, 0, W * S + 100, H * S + 220);
      },
    };
  }
  function noise(c) {
    const d = c.createImageData(96, 96),
      r = rng(12345);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = d.data[i + 1] = d.data[i + 2] = r() * 255;
      d.data[i + 3] = 11;
    }
    c.putImageData(d, 0, 0);
  }

  // the line and its number, w by h CSS pixels: what is behind it, how far it is, a small light at its head
  function drawLine(c, w, h, s, p, look) {
    const T = 4,
      L = w - 54, // (the groove it runs in, and the same line under it: core/loadscreen.js)
      y = h / 2,
      x = max(T, L * clamp(p, 0, 1)),
      ink = look.paper ? "26,28,34" : "255,255,255";
    const bar = function (to, color) {
      c.fillStyle = color;
      c.beginPath();
      if (c.roundRect) c.roundRect(0, y - T / 2, to, T, T / 2);
      else c.rect(0, y - T / 2, to, T);
      c.fill();
    };
    c.setTransform(s, 0, 0, s, 0, 0);
    c.clearRect(0, 0, w, h);
    bar(x, look.accent);
    if (!look.paper) glow(c, x, y, 13, "255,255,255", 0.6);
    c.fillStyle = "rgba(" + ink + ",.92)";
    c.font = "600 17px " + (look.face ? "Oswald," : "") + "'Arial Narrow',system-ui,sans-serif";
    c.textAlign = "right";
    c.textBaseline = "middle";
    c.fillText(Math.floor(clamp(p, 0, 1) * 100 + 1e-6) + "%", w, y + 1);
  }

  // ======================================================================
  //  THE SHOW: both canvases, drawn from now till it is told to stop.
  //  `set` is what the card said: which game, the two canvases and their
  //  sizes (w, h, s: pixels to a CSS pixel; lw, lh, ls the same of the line),
  //  accent, paper, ground, still (somebody asked for less motion), soft
  //  (this thread was not there yet when the card came up: its first picture
  //  comes out of the ground colour in so many milliseconds, not at once).
  // ======================================================================
  function Show(onSeen) {
    const set = { w: 1, h: 1, s: 1, lw: 1, lh: 1, ls: 1, accent: "#fff", face: false },
      tape = [];
    const beat = typeof requestAnimationFrame === "function";
    let painter = null,
      pic = null,
      line = null,
      rough = null,
      fine = 1,
      timer = 0,
      asked = 0,
      every = 33,
      born = 0;
    let seg = { f0: 0, f1: 0, d: 0, since: 0 },
      shown = 0,
      drawn = -1,
      frames = 0,
      cost = 0,
      gap = 0,
      last = 0,
      count = 0,
      beats = 0,
      told = false;

    function fit() {
      set.pic.width = max(1, Math.round(set.w * set.s));
      set.pic.height = max(1, Math.round(set.h * set.s));
      set.line.width = max(1, Math.round(set.lw * set.ls));
      set.line.height = max(1, Math.round(set.lh * set.ls));
      detail();
    }
    // `fine` of the picture's pixels are drawn. Less than all of them: on a sheet of its own, which is then enlarged
    // (the canvas keeps its size while the page is busy: the browser takes in another size only with the page's help)
    function detail() {
      rough = fine < 1 ? sheet(max(1, set.pic.width * fine), max(1, set.pic.height * fine)).getContext("2d") : null;
      painter.size(set.w, set.h, set.s * fine);
      drawn = -1;
    }
    function picture(now) {
      if (set.still && abs(shown - drawn) <= 0.004) return; // (somebody who asked for no motion: it moves only with the load)
      painter.frame(rough || pic, set.clock + (set.still ? 0 : (now - born) / 1000), shown);
      drawn = shown;
      pic.setTransform(1, 0, 0, 1, 0, 0);
      pic.globalAlpha = 1;
      if (rough) pic.drawImage(rough.canvas, 0, 0, set.pic.width, set.pic.height);
      const veil = set.soft ? 1 - (now - born) / set.soft : 0;
      if (veil <= 0) {
        set.soft = 0;
        return;
      }
      pic.globalAlpha = veil;
      pic.fillStyle = set.ground;
      pic.fillRect(0, 0, set.pic.width, set.pic.height);
      drawn = -1;
    }
    // a machine that cannot keep up, in the drawing (cost) or in the showing (gap): fewer pixels first, then fewer pictures
    function spare(ms, since) {
      if (++frames > 3) {
        cost += (ms - cost) * 0.12;
        gap += (since - gap) * 0.12;
      }
      if (frames < 12 || set.still || (cost < 17 && gap < every + 40)) return;
      if (fine > 0.45) {
        fine *= 0.72;
        detail();
      } else every = min(100, every * 1.5);
      cost = gap = 0;
      frames = 0;
    }
    function tick() {
      if (!pic) return;
      const now = performance.now();
      shown = min(1, max(shown, along(seg, now))); // (it never goes back)
      picture(now);
      drawLine(line, set.lw, set.lh, set.ls, shown, set);
      if (tape.length < 1200 && (!tape.length || now - tape[tape.length - 1][0] > 200))
        tape.push([Math.round(now), Math.round(shown * 1000) / 10]);
      spare(performance.now() - now, last ? now - last : 0);
      last = now;
      count++;
      // (a beat of the screen's comes for a picture it has taken; the clock's say nothing)
      if (!told && onSeen && (beats > 3 || (!beat && count > 3))) {
        told = true;
        onSeen();
      }
    }
    /* The next one comes with the screen's own beat: that is held back while the last pictures are not on the
       screen yet, so a slow machine is never sent more than it can show (sent by the clock alone they queue up
       before the game's own first frames, for seconds). By the clock all the same where the beat stops with the page. */
    function on() {
      rest();
      if (!pic) return;
      tick();
      timer = setTimeout(ask, every - 14);
    }
    function onBeat() {
      beats++;
      on();
    }
    function ask() {
      if (beat) asked = requestAnimationFrame(onBeat);
      timer = setTimeout(on, beat ? 220 : 0);
    }
    function rest() {
      clearTimeout(timer);
      if (asked) cancelAnimationFrame(asked);
      asked = 0;
    }
    return {
      init: function (d) {
        Object.assign(set, d);
        painter = Painter(set.id, set.paper);
        pic = set.pic.getContext("2d", { alpha: false, willReadFrequently: true });
        line = set.line.getContext("2d", CPU);
        born = performance.now();
        fit();
        on();
      },
      size: function (d) {
        Object.assign(set, d);
        if (pic) {
          fit();
          tick();
        }
      },
      seg: function (d) {
        seg = { f0: d.end ? max(d.f0, shown) : d.f0, f1: d.f1, d: d.d, end: d.end, since: performance.now() };
      },
      face: function () {
        set.face = true;
      },
      stop: function () {
        rest();
        pic = line = rough = painter = null;
      },
      tape: function () {
        return tape;
      },
    };
  }

  // ======================================================================
  //  THE THREAD
  // ======================================================================
  if (typeof document !== "undefined") {
    // (no worker here: the page draws, core/loadscreen.js)
    (window.CBZ = window.CBZ || {}).loadShow = { Show: Show, Painter: Painter };
    return;
  }
  /* A browser makes a thread's first canvas with the help of the page's thread, and the thread stands still until
     it has it. So one is made now, while the page has nothing to do: later that thread is inside a builder. */
  for (const plain of [true, false]) {
    try {
      const c = new OffscreenCanvas(8, 8);
      c.getContext("2d", { willReadFrequently: plain }).fillRect(0, 0, 4, 4);
      c.transferToImageBitmap().close();
    } catch (e) {}
  }
  const show = Show(function () {
    self.postMessage({ t: "drawn" });
  });
  self.onmessage = function (e) {
    const d = e.data;
    if (d.t === "init") {
      show.init(d);
      lettering(d.font);
    } else if (d.t === "poster") {
      // the picture a card of this game begins with
      const s = sheet(max(1, Math.round(d.w * d.s)), max(1, Math.round(d.h * d.s))),
        p = Painter(d.id, d.paper);
      p.size(d.w, d.h, d.s);
      p.frame(s.getContext("2d"), d.clock, 0);
      const pic = s.transferToImageBitmap();
      self.postMessage({ t: "poster", id: d.id, w: d.w, h: d.h, clock: d.clock, pic: pic }, [pic]);
    } else if (d.t === "tape") self.postMessage({ t: "tape", tape: show.tape(), now: performance.now() });
    else show[d.t](d); // (size, seg)
  };
  function lettering(url) {
    if (!self.FontFace || !self.fonts) return;
    const f = new FontFace("Oswald", "url(" + url + ")", { weight: "400 700" });
    f.load().then(
      function () {
        self.fonts.add(f);
        show.face();
      },
      function () {},
    );
  }
  self.postMessage({ t: "up" });
})();
