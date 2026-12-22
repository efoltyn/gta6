/* ============================================================
   city/hitman_paper.js — PAPER. Everything the hitman reads is drawn here.

   OWNER (2026-09-27): "Stop breaking the fourth wall... look at the room they
   spawn in and make the assets and things in that room more meaningful."

   So the contract is not a HUD panel. It is a manila folder you hold up to
   your face, a polaroid pinned to cork, an index card in your own hand, a map
   torn out of a street atlas with the places ringed in red marker, the
   evening paper, the local news on a motel TV, a burner's cracked screen.
   This file draws those things into canvases (pure 2D, no three.js) and the
   room / hands / story files turn them into textures.

   RULES
   - Deterministic: every sheet seeds its grain and its handwriting jitter from
     its own content, so a repaint never flickers.
   - A photo may be a canvas, an <img> or a dataURL. DataURLs land async: the
     sheet is redrawn into the SAME canvas and opts.onRedraw(canvas) fires so
     the caller can flag its texture.
   - No ctx.filter (iPad Safari ignores it) and no getImageData (a readback
     stalls the GPU): desaturation and halftone are composite-op tricks.
   - Words on paper read like paper. Never a game word.

   API (CBZ.hmPaper): folder, polaroid, note, map, clipping, newspaper,
   envelope, tv, phone, cable, bookPage. Sizes fixed per kind.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  if (typeof document === "undefined") return;

  const TYPE = '"Courier Prime","Courier New",Courier,monospace';
  const HAND = '"Bradley Hand","Segoe Print","Noteworthy","Marker Felt","Comic Neue","Comic Sans MS",cursive';
  const STAMP = '"Arial Narrow","Helvetica Neue",Arial,sans-serif';
  const SERIF = 'Georgia,"Times New Roman",Times,serif';
  const BLACK = '"Old English Text MT","UnifrakturMaguntia","Luminari",Georgia,serif';
  const SANS = '"Helvetica Neue",Helvetica,Arial,sans-serif';

  /* ---------------- seeded noise ---------------- */
  function hashStr(s) {
    s = String(s == null ? "" : s);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function str(v) { return v == null ? "" : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  // the text law, enforced at the last step: no em/en dashes, no middle dots
  function clean(s) { return str(s).replace(/[—–]/g, ", ").replace(/[·•]/g, ",").replace(/ ,/g, ","); }

  /* ---------------- canvases + async photos ---------------- */
  function canvas(w, h, reuse) {
    if (reuse && CBZ.canvasWake) CBZ.canvasWake(reuse);     // (on a phone it may have given its pixels back: core/texfree.js)
    const c = reuse && reuse.width === w && reuse.height === h ? reuse : document.createElement("canvas");
    c.width = w; c.height = h; c._cbzRead = c._cbzRead || "board";
    return c;
  }
  const IMG = {};
  // returns a drawable or null; a pending dataURL registers `again` to run when it lands
  function img(src, again) {
    if (!src) return null;
    if (typeof src !== "string") {
      if (src.width > 0 && src.height > 0 && (src.complete !== false)) return src;
      return null;
    }
    let rec = IMG[src];
    if (!rec) {
      rec = IMG[src] = { im: new Image(), ok: false, wait: [] };
      rec.im.onload = function () { rec.ok = true; const w = rec.wait; rec.wait = []; for (let i = 0; i < w.length; i++) { try { w[i](); } catch (e) {} } };
      rec.im.onerror = function () { rec.wait = []; };
      rec.im.src = src;
      const keys = Object.keys(IMG); if (keys.length > 80) delete IMG[keys[0]];
    }
    if (rec.ok) return rec.im;
    if (again && rec.wait.indexOf(again) < 0) rec.wait.push(again);
    return null;
  }
  // make(): draw once; if a photo was pending, redraw into the same canvas later
  function make(w, h, opts, draw) {
    opts = opts || {};
    const c = canvas(w, h, opts.canvas);
    let pending = false;
    const again = function () {
      pending = false;
      const cc = c.getContext("2d");
      cc.setTransform(1, 0, 0, 1, 0, 0); cc.clearRect(0, 0, w, h);
      draw(cc, loader);
      if (typeof opts.onRedraw === "function") { try { opts.onRedraw(c); } catch (e) {} }
    };
    const loader = function (src) { const i = img(src, again); if (!i && src) pending = true; return i; };
    const cc = c.getContext("2d");
    draw(cc, loader);
    void pending;
    return c;
  }

  /* ---------------- surfaces ---------------- */
  function grain(cc, x, y, w, h, seed, amt, dark) {
    const r = rng(seed);
    const n = Math.min(9000, Math.floor(w * h / 260 * (amt || 1)));
    for (let i = 0; i < n; i++) {
      const a = r() * 0.07 + 0.015;
      cc.fillStyle = r() < 0.55 ? "rgba(" + (dark || "60,45,20") + "," + a.toFixed(3) + ")" : "rgba(255,255,255," + (a * 0.9).toFixed(3) + ")";
      const s = r() < 0.92 ? 1 : 2;
      cc.fillRect(x + r() * w, y + r() * h, s, s);
    }
    // fibres
    cc.lineWidth = 0.7;
    for (let i = 0; i < n / 30; i++) {
      const fx = x + r() * w, fy = y + r() * h, a = r() * 6.28, L = 4 + r() * 14;
      cc.strokeStyle = "rgba(" + (dark || "60,45,20") + "," + (0.04 + r() * 0.05).toFixed(3) + ")";
      cc.beginPath(); cc.moveTo(fx, fy); cc.quadraticCurveTo(fx + Math.cos(a) * L * 0.5 + r() * 3, fy + Math.sin(a) * L * 0.5, fx + Math.cos(a) * L, fy + Math.sin(a) * L); cc.stroke();
    }
  }
  function paper(cc, x, y, w, h, o) {
    o = o || {};
    const seed = o.seed || 1;
    const base = o.color || "#ece4cf";
    cc.save();
    if (o.shadow !== false) { cc.shadowColor = "rgba(0,0,0,.35)"; cc.shadowBlur = o.shadowBlur || 10; cc.shadowOffsetY = o.shadowY != null ? o.shadowY : 3; }
    cc.fillStyle = base; cc.fillRect(x, y, w, h);
    cc.restore();
    cc.save();
    cc.beginPath(); cc.rect(x, y, w, h); cc.clip();
    // light falls from the top left; the far corner has sat in a drawer
    const gr = cc.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, "rgba(255,255,255,.18)"); gr.addColorStop(0.55, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(110,80,30," + (o.age != null ? o.age : 0.16) + ")");
    cc.fillStyle = gr; cc.fillRect(x, y, w, h);
    const eg = cc.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.max(w, h) * 0.75);
    eg.addColorStop(0, "rgba(0,0,0,0)"); eg.addColorStop(1, "rgba(90,60,20," + (o.edge != null ? o.edge : 0.18) + ")");
    cc.fillStyle = eg; cc.fillRect(x, y, w, h);
    if (o.ruled) {
      cc.strokeStyle = "rgba(70,100,150,.13)"; cc.lineWidth = 1;
      for (let yy = y + (o.ruledTop || 60); yy < y + h - 10; yy += o.ruled) { cc.beginPath(); cc.moveTo(x + 8, yy + 0.5); cc.lineTo(x + w - 8, yy + 0.5); cc.stroke(); }
    }
    grain(cc, x, y, w, h, seed, o.grain || 1, o.grainInk);
    if (o.crease) {
      const r = rng(seed + 7);
      const cy = y + h * (0.42 + r() * 0.16);
      cc.strokeStyle = "rgba(255,255,255,.35)"; cc.lineWidth = 2;
      cc.beginPath(); cc.moveTo(x, cy); cc.lineTo(x + w, cy + (r() - 0.5) * 8); cc.stroke();
      cc.strokeStyle = "rgba(80,60,30,.16)"; cc.lineWidth = 1.5;
      cc.beginPath(); cc.moveTo(x, cy + 2); cc.lineTo(x + w, cy + 2 + (r() - 0.5) * 8); cc.stroke();
    }
    if (o.ring) {
      const r = rng(seed + 11);
      const rx = x + w * (0.55 + r() * 0.35), ry = y + h * (0.55 + r() * 0.35), rr = Math.min(w, h) * (0.08 + r() * 0.04);
      cc.strokeStyle = "rgba(120,70,20,.16)"; cc.lineWidth = rr * 0.09;
      cc.beginPath(); cc.arc(rx, ry, rr, r() * 2, r() * 2 + 5.4); cc.stroke();
      cc.strokeStyle = "rgba(120,70,20,.08)"; cc.lineWidth = rr * 0.22;
      cc.beginPath(); cc.arc(rx, ry, rr * 0.93, 0, 6.29); cc.stroke();
    }
    cc.restore();
    // a hairline edge so the sheet reads against paper under it
    cc.strokeStyle = "rgba(90,70,40,.35)"; cc.lineWidth = 1; cc.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  /* ---------------- ink ---------------- */
  function wrap(cc, text, maxW) {
    const words = clean(text).split(/\s+/);
    const out = []; let line = "";
    for (let i = 0; i < words.length; i++) {
      const t = line ? line + " " + words[i] : words[i];
      if (cc.measureText(t).width > maxW && line) { out.push(line); line = words[i]; }
      else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  // typewriter: per-character baseline wobble and uneven ribbon
  function typed(cc, text, x, y, size, o) {
    o = o || {};
    text = clean(text);
    const r = rng(hashStr(text) ^ ((x * 31 + y * 17) | 0));
    cc.font = (o.bold ? "700 " : "") + size + "px " + TYPE;
    cc.textBaseline = "alphabetic";
    const ink = o.color || "30,27,24";
    let cx = x;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const cw = cc.measureText(ch).width;
      if (ch !== " ") {
        const a = (o.alpha || 0.88) * (0.72 + r() * 0.28);
        cc.fillStyle = "rgba(" + ink + "," + a.toFixed(3) + ")";
        cc.fillText(ch, cx + (r() - 0.5) * 0.8, y + (r() - 0.5) * 1.3);
        if (r() < 0.08) { cc.fillStyle = "rgba(" + ink + ",0.25)"; cc.fillText(ch, cx + 0.8, y + 0.4); }  // a heavy strike
      }
      cx += cw;
    }
    return cx;
  }
  function typedBlock(cc, text, x, y, maxW, size, lead, o) {
    cc.font = (o && o.bold ? "700 " : "") + size + "px " + TYPE;
    const L = wrap(cc, text, maxW);
    for (let i = 0; i < L.length; i++) typed(cc, L[i], x, y + i * lead, size, o);
    return y + L.length * lead;
  }
  // handwriting: glyph by glyph, tilted, the baseline drifting like a real hand
  function hand(cc, text, x, y, size, o) {
    o = o || {};
    text = clean(text);
    const r = rng(hashStr(text) ^ 0x5eed ^ ((x * 13 + y * 7) | 0));
    cc.save();
    cc.font = (o.weight || "400") + " " + size + "px " + HAND;
    cc.textBaseline = "alphabetic";
    cc.fillStyle = o.color || "#1f2d52";
    const slant = o.slant != null ? o.slant : -0.02;
    let cx = x, drift = 0;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const cw = cc.measureText(ch).width;
      drift += (r() - 0.5) * size * 0.02;
      drift *= 0.92;
      if (ch !== " ") {
        cc.save();
        cc.translate(cx, y + drift + (cx - x) * slant);
        cc.rotate((r() - 0.5) * 0.09);
        cc.globalAlpha = (o.alpha || 0.92) * (0.82 + r() * 0.18);
        cc.fillText(ch, 0, 0);
        cc.restore();
      }
      cx += cw * (0.96 + r() * 0.08);
    }
    cc.restore();
    return cx;
  }
  function handBlock(cc, text, x, y, maxW, size, lead, o) {
    cc.font = size + "px " + HAND;
    const L = wrap(cc, text, maxW);
    for (let i = 0; i < L.length; i++) hand(cc, L[i], x + (i % 2) * 3, y + i * lead, size, o);
    return y + L.length * lead;
  }
  // rubber stamp: double rule, ink breakup punched out with destination-out
  function stamp(cc, text, x, y, size, rot, o) {
    o = o || {};
    text = clean(text).toUpperCase();
    const col = o.color || "168,32,26";
    const pad = size * 0.32;
    const tc = document.createElement("canvas");
    const mc = tc.getContext("2d");
    mc.font = "700 " + size + "px " + STAMP;
    const tw = mc.measureText(text).width;
    tc.width = Math.ceil(tw + pad * 2 + 16); tc.height = Math.ceil(size * 1.5 + 16);
    mc.font = "700 " + size + "px " + STAMP;
    mc.fillStyle = mc.strokeStyle = "rgb(" + col + ")";
    mc.lineWidth = Math.max(2, size * 0.07);
    mc.strokeRect(6, 6, tc.width - 12, tc.height - 12);
    mc.lineWidth = Math.max(1, size * 0.03);
    mc.strokeRect(6 + size * 0.1, 6 + size * 0.1, tc.width - 12 - size * 0.2, tc.height - 12 - size * 0.2);
    mc.textBaseline = "middle"; mc.textAlign = "center";
    mc.fillText(text, tc.width / 2, tc.height / 2 + size * 0.04);
    // breakup
    const r = rng(hashStr(text) + (x | 0));
    mc.globalCompositeOperation = "destination-out";
    for (let i = 0; i < tc.width * tc.height / 40; i++) {
      mc.globalAlpha = 0.3 + r() * 0.7;
      mc.fillRect(r() * tc.width, r() * tc.height, 1 + r() * 2.2, 1 + r() * 1.6);
    }
    mc.globalAlpha = 0.5;
    for (let i = 0; i < 4; i++) { mc.beginPath(); mc.arc(r() * tc.width, r() * tc.height, 6 + r() * 14, 0, 6.29); mc.fill(); }
    cc.save();
    cc.translate(x, y); cc.rotate(rot || 0);
    cc.globalAlpha = o.alpha || 0.82;
    cc.globalCompositeOperation = "multiply";
    cc.drawImage(tc, -tc.width / 2, -tc.height / 2);
    cc.restore();
  }
  function redact(cc, x, y, w, h, seed) {
    const r = rng(seed || ((x * 7 + y * 3) | 0));
    cc.fillStyle = "rgba(12,12,12,.94)";
    cc.beginPath();
    cc.moveTo(x, y + r() * 2);
    for (let t = 0; t <= 1; t += 0.1) cc.lineTo(x + w * t, y + (r() - 0.5) * 2.2);
    for (let t = 1; t >= 0; t -= 0.1) cc.lineTo(x + w * t, y + h + (r() - 0.5) * 2.2);
    cc.closePath(); cc.fill();
  }
  function marker(cc, pts, color, width, seed) {
    // felt-tip: two passes, the second slightly off, low alpha at the ends
    const r = rng(seed || 3);
    cc.save();
    cc.lineCap = "round"; cc.lineJoin = "round";
    cc.strokeStyle = color || "rgba(196,28,24,.82)"; cc.lineWidth = width || 5;
    for (let pass = 0; pass < 2; pass++) {
      cc.globalAlpha = pass ? 0.45 : 0.85;
      cc.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const px = pts[i][0] + (pass ? (r() - 0.5) * 2 : 0), py = pts[i][1] + (pass ? (r() - 0.5) * 2 : 0);
        if (i) cc.lineTo(px, py); else cc.moveTo(px, py);
      }
      cc.stroke();
    }
    cc.restore();
  }
  function ringAround(cc, x, y, rx, ry, seed, color) {
    const r = rng(seed || 9);
    const pts = []; const a0 = r() * 6.28; const turns = 1.12;
    for (let i = 0; i <= 40; i++) {
      const a = a0 + (i / 40) * Math.PI * 2 * turns;
      const k = 1 + (r() - 0.5) * 0.06 + (i / 40) * 0.08;
      pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]);
    }
    marker(cc, pts, color, Math.max(3, rx * 0.09), seed);
  }
  function crossOut(cc, x, y, w, h, seed) {
    const r = rng(seed || 5);
    marker(cc, [[x + w * 0.08, y + h * 0.1], [x + w * 0.5 + r() * 6, y + h * 0.5], [x + w * 0.92, y + h * 0.9]], "rgba(190,24,20,.9)", Math.max(5, w * 0.05), seed);
    marker(cc, [[x + w * 0.9, y + h * 0.12], [x + w * 0.5, y + h * 0.52 + r() * 6], [x + w * 0.1, y + h * 0.88]], "rgba(190,24,20,.9)", Math.max(5, w * 0.05), seed + 1);
  }
  // a photograph printed on paper: desaturated, warm, a little crushed
  function photoInto(cc, src, x, y, w, h, load, o) {
    o = o || {};
    cc.save();
    cc.beginPath(); cc.rect(x, y, w, h); cc.clip();
    cc.fillStyle = o.empty || "#23211e"; cc.fillRect(x, y, w, h);
    const im = load ? load(src) : null;
    if (im) {
      // cover crop
      const iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight;
      const s = Math.max(w / iw, h / ih);
      const dw = iw * s, dh = ih * s;
      cc.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2 * (o.top ? 0 : 1), dw, dh);
      cc.globalCompositeOperation = "saturation";
      cc.fillStyle = "rgba(128,128,128," + (o.desat != null ? o.desat : 0.7) + ")"; cc.fillRect(x, y, w, h);
      cc.globalCompositeOperation = "multiply";
      cc.fillStyle = o.tint || "rgba(236,214,172,.55)"; cc.fillRect(x, y, w, h);
      cc.globalCompositeOperation = "source-over";
    } else {
      cc.fillStyle = "rgba(200,190,170,.35)"; cc.font = "700 " + Math.round(Math.min(w, h) * 0.07) + "px " + TYPE;
      cc.textAlign = "center"; cc.textBaseline = "middle";
      cc.fillText("NO PRINT", x + w / 2, y + h / 2);
      cc.textAlign = "left"; cc.textBaseline = "alphabetic";
    }
    if (o.halftone) {
      cc.globalCompositeOperation = "multiply";
      cc.fillStyle = halftonePattern(cc); cc.fillRect(x, y, w, h);
      cc.globalCompositeOperation = "source-over";
    }
    // vignette of an old print
    const vg = cc.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.3, x + w / 2, y + h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.35)");
    cc.fillStyle = vg; cc.fillRect(x, y, w, h);
    cc.restore();
    return !!im;
  }
  let htCanvas = null;
  function halftonePattern(cc) {
    if (!htCanvas) {
      htCanvas = document.createElement("canvas"); htCanvas.width = htCanvas.height = 5;
      const h = htCanvas.getContext("2d");
      h.fillStyle = "#fff"; h.fillRect(0, 0, 5, 5);
      h.fillStyle = "rgba(0,0,0,.22)"; h.beginPath(); h.arc(2.5, 2.5, 1.3, 0, 6.29); h.fill();
    }
    return cc.createPattern(htCanvas, "repeat");
  }
  function clip(cc, x, y) {
    // a steel paper clip, drawn as two nested rounded loops
    cc.save();
    cc.translate(x, y); cc.rotate(-0.08);
    cc.lineWidth = 5; cc.strokeStyle = "rgba(0,0,0,.25)";
    loop(cc, 3, 3, 34, 118, 17); loop(cc, 12, 18, 18, 86, 9);
    cc.lineWidth = 4; cc.strokeStyle = "#9aa0a8";
    loop(cc, 0, 0, 34, 118, 17); loop(cc, 9, 15, 18, 86, 9);
    cc.lineWidth = 1.4; cc.strokeStyle = "rgba(255,255,255,.7)";
    loop(cc, -1, -1, 34, 118, 17);
    cc.restore();
  }
  function loop(cc, x, y, w, h, r) {
    cc.beginPath();
    cc.moveTo(x + w, y + h - r); cc.lineTo(x + w, y + r); cc.arc(x + w - r, y + r, r, 0, Math.PI, true);
    cc.lineTo(x, y + h - r); cc.arc(x + r, y + h - r, r, Math.PI, 0, true); cc.lineTo(x + w, y + h * 0.35);
    cc.stroke();
  }
  function tape(cc, x, y, w, h, rot) {
    cc.save(); cc.translate(x, y); cc.rotate(rot || 0);
    cc.fillStyle = "rgba(236,230,205,.55)"; cc.fillRect(-w / 2, -h / 2, w, h);
    cc.strokeStyle = "rgba(0,0,0,.08)"; cc.strokeRect(-w / 2, -h / 2, w, h);
    cc.restore();
  }
  function heading(cc, text, x, y, w) {
    cc.font = "700 22px " + STAMP;
    cc.fillStyle = "rgba(60,54,44,.9)";
    let cx = x;
    const t = clean(text).toUpperCase();
    for (let i = 0; i < t.length; i++) { cc.fillText(t[i], cx, y); cx += cc.measureText(t[i]).width + 3.5; }
    cc.strokeStyle = "rgba(0,0,0,.35)"; cc.lineWidth = 1.2;
    cc.beginPath(); cc.moveTo(x, y + 8); cc.lineTo(x + w, y + 8); cc.stroke();
    return y + 36;
  }

  /* ================================================================
     THE FOLDER — the case file, an open manila folder, two sheets
     ================================================================ */
  function folder(file, opts) {
    const f = file || {};
    const W = 2048, H = 1320;
    return make(W, H, opts, function (cc, load) {
      const seed = hashStr((f.codename || "") + (f.subject && f.subject.name));
      // the folder itself, open flat
      cc.save();
      cc.shadowColor = "rgba(0,0,0,.5)"; cc.shadowBlur = 26; cc.shadowOffsetY = 10;
      cc.fillStyle = "#c9a15e";
      roundRect(cc, 18, 60, W - 36, H - 84, 10); cc.fill();
      cc.restore();
      // the tab on the back cover
      cc.fillStyle = "#c29a57"; roundRect(cc, W - 520, 22, 300, 70, 10); cc.fill();
      cc.save(); cc.beginPath(); roundRect(cc, 18, 60, W - 36, H - 84, 10); cc.clip();
      grain(cc, 18, 60, W - 36, H - 84, seed, 1.4, "90,60,20");
      const fg = cc.createLinearGradient(0, 0, W, 0);
      fg.addColorStop(0, "rgba(0,0,0,.12)"); fg.addColorStop(0.49, "rgba(0,0,0,0)"); fg.addColorStop(0.5, "rgba(0,0,0,.22)"); fg.addColorStop(0.51, "rgba(255,255,255,.06)"); fg.addColorStop(1, "rgba(0,0,0,.1)");
      cc.fillStyle = fg; cc.fillRect(0, 0, W, H);
      cc.restore();
      hand(cc, str(f.opLabel || ""), W - 500, 70, 30, { color: "#3a2a14" });

      // LEFT SHEET: the subject
      const Lx = 70, Ly = 104, Lw = 930, Lh = 1170;
      cc.save(); cc.translate(Lx + Lw / 2, Ly + Lh / 2); cc.rotate(-0.006); cc.translate(-(Lx + Lw / 2), -(Ly + Lh / 2));
      paper(cc, Lx, Ly, Lw, Lh, { seed: seed + 1, ruled: 34, ruledTop: 150, ring: true, age: 0.2 });
      let y = Ly + 70;
      stamp(cc, f.classification || "EYES ONLY", Lx + 150, y - 8, 30, -0.03);
      typed(cc, str(f.header || (f.classification === "PRIVATE" ? str(f.codename || "") : "OPERATION " + str(f.codename || ""))).toUpperCase(), Lx + 300, y, 40, { bold: true });
      y += 50;
      cc.strokeStyle = "rgba(0,0,0,.6)"; cc.lineWidth = 2.5; cc.beginPath(); cc.moveTo(Lx + 40, y); cc.lineTo(Lx + Lw - 40, y); cc.stroke();
      y += 30;
      const s = f.subject || {};
      // the photograph, clipped on
      const px = Lx + 50, py = y + 10, pw = 300, ph = 400;
      cc.save(); cc.translate(px + pw / 2, py + ph / 2); cc.rotate(-0.03); cc.translate(-(px + pw / 2), -(py + ph / 2));
      cc.save(); cc.shadowColor = "rgba(0,0,0,.35)"; cc.shadowBlur = 8; cc.shadowOffsetY = 3;
      cc.fillStyle = "#f7f4ec"; cc.fillRect(px - 12, py - 12, pw + 24, ph + 24); cc.restore();
      photoInto(cc, s.photo, px, py, pw, ph, load, { top: true });
      cc.restore();
      clip(cc, px + 30, py - 44);
      // name block beside the photo
      const nx = px + pw + 50, nw = Lx + Lw - 40 - nx;
      let ny = py + 20;
      ny = heading(cc, "Subject", nx, ny, nw);
      cc.font = "700 34px " + TYPE;
      const nameL = wrap(cc, str(s.name || "UNKNOWN").toUpperCase(), nw);
      for (let i = 0; i < nameL.length; i++) typed(cc, nameL[i], nx, ny + i * 40, 34, { bold: true });
      ny += nameL.length * 40 + 6;
      if (s.role) ny = typedBlock(cc, s.role, nx, ny + 6, nw, 24, 30, { color: "60,55,46" }) + 10;
      if (f.identified === false) { hand(cc, "Never seen him in the flesh.", nx, ny + 26, 30, { color: "#8a1f18" }); ny += 50; }
      else if (f.identified === true) { hand(cc, "Seen him. That's him.", nx, ny + 26, 30); ny += 50; }
      if (s.note) ny = handBlock(cc, s.note, nx, ny + 20, nw, 26, 32) + 6;
      // facts
      y = Math.max(py + ph + 50, ny + 10);
      const facts = arr(f.facts);
      for (let i = 0; i < facts.length; i++) {
        const fa = facts[i] || {};
        cc.font = "700 20px " + STAMP; cc.fillStyle = "rgba(60,54,44,.85)";
        cc.fillText(clean(fa.k).toUpperCase(), Lx + 50, y);
        if (fa.redacted) redact(cc, Lx + 240, y - 20, Math.min(560, 18 * Math.max(8, str(fa.v).length)), 24, seed + i);
        else typedBlock(cc, fa.v, Lx + 240, y, Lw - 300, 23, 28);
        cc.font = "23px " + TYPE;
        const n = fa.redacted ? 1 : wrap(cc, str(fa.v), Lw - 300).length;
        y += n * 28 + 12;
      }
      // protection
      const sec = arr(f.security);
      if (sec.length) {
        y = heading(cc, "Protection", Lx + 50, y + 22, Lw - 100);
        for (let i = 0; i < sec.length; i++) {
          const sc = sec[i] || {};
          typed(cc, clean(sc.label) + ":", Lx + 50, y, 23, { bold: true });
          if (sc.seen === false) { redact(cc, Lx + 250, y - 20, 420, 24, seed + 40 + i); hand(cc, "?", Lx + 690, y, 30, { color: "#8a1f18" }); y += 36; }
          else y = typedBlock(cc, sc.detail, Lx + 250, y, Lw - 310, 23, 28) + 8;
        }
      }
      // kit
      const kit = arr(f.kit);
      if (kit.length && y < Ly + Lh - 120) {
        y = heading(cc, "Carrying", Lx + 50, y + 22, Lw - 100);
        for (let i = 0; i < kit.length && y < Ly + Lh - 40; i++) { typed(cc, "- " + clean(kit[i]), Lx + 60, y, 23); y += 30; }
      }
      if (f.footer) { cc.font = "20px " + TYPE; typed(cc, clean(f.footer).slice(0, 72), Lx + 50, Ly + Lh - 30, 19, { color: "80,74,64" }); }
      cc.restore();

      // RIGHT SHEET: habits, access, notes
      const Rx = 1050, Ry = 96, Rw = 930, Rh = 1180;
      cc.save(); cc.translate(Rx + Rw / 2, Ry + Rh / 2); cc.rotate(0.005); cc.translate(-(Rx + Rw / 2), -(Ry + Rh / 2));
      paper(cc, Rx, Ry, Rw, Rh, { seed: seed + 2, ruled: 34, ruledTop: 90, crease: true, age: 0.14 });
      // measure-and-shrink: the file changes as you learn, the sheet never overflows
      let k = 1;
      for (let tries = 0; tries < 4; tries++) {
        const endY = rightPage(cc, f, Rx, Ry, Rw, Rh, k, seed, true);
        if (endY < Ry + Rh - 60) break;
        k -= 0.1;
      }
      rightPage(cc, f, Rx, Ry, Rw, Rh, k, seed, false);
      cc.restore();

      // the map, taped over the lower left corner of the right sheet
      if (f.map && arr(f.map.places).length) {
        const mc = map(f.map, {});
        cc.save(); cc.translate(800, 1080); cc.rotate(0.05);
        cc.shadowColor = "rgba(0,0,0,.4)"; cc.shadowBlur = 12; cc.shadowOffsetY = 4;
        cc.drawImage(mc, -170, -170, 340, 340);
        cc.restore();
        tape(cc, 800, 910, 120, 34, -0.1);
      }
      if (f.stamp) stamp(cc, f.stamp, 1500, 540, 110, -0.16, { alpha: 0.78 });
    });
  }
  function rightPage(cc, f, Rx, Ry, Rw, Rh, k, seed, dry) {
    const sz = Math.round(23 * k), ld = Math.round(29 * k);
    let y = Ry + 60;
    const mx = Rx + 50, mw = Rw - 100;
    const brief = arr(f.brief);
    const guard = function (fn) { if (!dry) fn(); };
    if (brief.length) {
      if (!dry) y = heading(cc, "Background", mx, y, mw); else y += 36;
      for (let i = 0; i < brief.length; i++) {
        cc.font = sz + "px " + TYPE;
        const L = wrap(cc, brief[i], mw);
        guard(function () { for (let j = 0; j < L.length; j++) typed(cc, L[j], mx, y + j * ld, sz); });
        y += L.length * ld + 10 * k;
      }
    }
    const routine = arr(f.routine);
    if (routine.length) {
      y += 14 * k;
      if (!dry) y = heading(cc, "Habits", mx, y, mw); else y += 36;
      for (let i = 0; i < routine.length; i++) {
        const r = routine[i] || {};
        const seen = r.seen !== false;
        guard(function () {
          cc.fillStyle = r.now ? "rgba(168,32,26,.9)" : "rgba(30,27,24,.85)";
          cc.beginPath(); cc.arc(mx + 8, y - 8, 7, 0, 6.29); r.now || seen ? cc.fill() : (cc.strokeStyle = cc.fillStyle, cc.lineWidth = 2, cc.stroke());
          typed(cc, clean(r.label || "?"), mx + 26, y, sz, { bold: true });
          if (seen && r.dur) { cc.font = "700 " + sz + "px " + TYPE; typed(cc, "(" + clean(r.dur) + ")", mx + 36 + cc.measureText(clean(r.label || "?")).width, y, Math.round(sz * 0.85), { color: "90,84,74" }); }
          if (r.now) hand(cc, "there now", mx + mw - 150, y, Math.round(26 * k), { color: "#a8201a" });
        });
        y += ld;
        if (seen) {
          cc.font = sz + "px " + TYPE;
          const L = wrap(cc, r.detail, mw - 30);
          guard(function () { for (let j = 0; j < L.length; j++) typed(cc, L[j], mx + 26, y + j * ld, sz, { color: "60,55,46" }); });
          y += L.length * ld + 6 * k;
        } else {
          guard(function () { redact(cc, mx + 26, y - 20, Math.min(mw - 90, 14 * Math.max(10, str(r.detail).length)), 22, seed + 70 + i); hand(cc, "?", mx + mw - 40, y, 30, { color: "#8a1f18" }); });
          y += ld + 4;
        }
      }
    }
    const ap = arr(f.approaches);
    if (ap.length) {
      y += 14 * k;
      if (!dry) y = heading(cc, "Access", mx, y, mw); else y += 36;
      for (let i = 0; i < ap.length; i++) {
        const a = ap[i] || {};
        const known = a.known !== false;
        if (!known) {
          cc.font = "700 " + sz + "px " + TYPE;
          const lw0 = cc.measureText(clean(a.label || "?")).width + 18;
          guard(function () { typed(cc, clean(a.label || "?"), mx, y, sz, { bold: true }); redact(cc, mx + lw0, y - 20, Math.min(mw - lw0, 12 * Math.max(10, str(a.detail).length)), 22, seed + 90 + i); });
          y += ld + 4;
          continue;
        }
        cc.font = "700 " + sz + "px " + TYPE;
        const lw = cc.measureText(clean(a.label) + ". ").width;
        cc.font = sz + "px " + TYPE;
        const L = wrap(cc, a.detail, mw - lw);
        guard(function () {
          typed(cc, clean(a.label) + ".", mx, y, sz, { bold: true });
          for (let j = 0; j < L.length; j++) typed(cc, L[j], mx + (j ? 0 : lw), y + j * ld, sz, { color: "60,55,46" });
          if (a.used) {
            cc.strokeStyle = "rgba(31,42,68,.8)"; cc.lineWidth = 3;
            cc.beginPath(); cc.moveTo(mx - 4, y - 8); cc.lineTo(mx + Math.min(mw, lw + cc.measureText(L[0] || "").width) + 4, y - 10); cc.stroke();
            hand(cc, "done", mx + mw - 90, y, 30, { color: "#1f2a44" });
          }
        });
        y += L.length * ld + 6 * k;
      }
    }
    const notes = arr(f.notes);
    if (notes.length) {
      y += 18 * k;
      if (!dry) y = heading(cc, "Notes", mx, y, mw); else y += 36;
      const start = Math.max(0, notes.length - 8);
      for (let i = start; i < notes.length; i++) {
        const nsz = Math.round(27 * k);
        cc.font = nsz + "px " + HAND;
        const L = wrap(cc, notes[i], mw - 20);
        guard(function () { for (let j = 0; j < L.length; j++) hand(cc, L[j], mx + (i % 2) * 8, y + j * Math.round(32 * k), nsz); });
        y += L.length * Math.round(32 * k) + 4;
      }
    }
    return y;
  }
  function roundRect(cc, x, y, w, h, r) {
    cc.beginPath();
    cc.moveTo(x + r, y); cc.lineTo(x + w - r, y); cc.arcTo(x + w, y, x + w, y + r, r);
    cc.lineTo(x + w, y + h - r); cc.arcTo(x + w, y + h, x + w - r, y + h, r);
    cc.lineTo(x + r, y + h); cc.arcTo(x, y + h, x, y + h - r, r);
    cc.lineTo(x, y + r); cc.arcTo(x, y, x + r, y, r); cc.closePath();
  }

  /* ================================================================
     POLAROID / NOTE / CLIPPING — what goes on the cork
     ================================================================ */
  function polaroid(o, opts) {
    o = o || {};
    return make(320, 384, opts, function (cc, load) {
      const seed = hashStr(str(o.caption) + "pol");
      cc.fillStyle = "#f4f1e8"; cc.fillRect(0, 0, 320, 384);
      grain(cc, 0, 0, 320, 384, seed, 0.6);
      cc.strokeStyle = "rgba(0,0,0,.18)"; cc.strokeRect(0.5, 0.5, 319, 383);
      photoInto(cc, o.photo, 22, 22, 276, 276, load, { top: true, desat: o.color ? 0.2 : 0.55, tint: "rgba(240,220,180,.4)" });
      if (o.caption) {
        cc.font = "30px " + HAND;
        const L = wrap(cc, o.caption, 270);
        for (let i = 0; i < Math.min(2, L.length); i++) hand(cc, L[i], 26, 336 + i * 30 - (L.length > 1 ? 12 : 0), 30, { color: "#15151a" });
      }
      if (o.crossed) crossOut(cc, 22, 22, 276, 276, seed);
    });
  }
  function note(o, opts) {
    o = o || {};
    return make(400, 260, opts, function (cc) {
      const seed = hashStr(arr(o.lines).join("|") + (o.tone || ""));
      const tone = o.tone || "index";
      const col = tone === "yellow" ? "#f0dc7a" : (tone === "white" ? "#f3efe4" : "#f1ede0");
      paper(cc, 0, 0, 400, 260, { seed: seed, color: col, shadow: false, age: 0.1, edge: 0.12 });
      if (tone === "index") {
        cc.strokeStyle = "rgba(200,60,60,.45)"; cc.lineWidth = 1.5; cc.beginPath(); cc.moveTo(0, 54.5); cc.lineTo(400, 54.5); cc.stroke();
        cc.strokeStyle = "rgba(80,120,180,.28)"; cc.lineWidth = 1;
        for (let y = 90; y < 260; y += 34) { cc.beginPath(); cc.moveTo(0, y + 0.5); cc.lineTo(400, y + 0.5); cc.stroke(); }
      }
      const L = arr(o.lines);
      let y = 42;
      for (let i = 0; i < L.length && y < 250; i++) {
        if (o.hand !== false) {
          const sz = i === 0 && L.length > 1 ? 32 : 28;
          cc.font = sz + "px " + HAND;
          const W = wrap(cc, L[i], 360);
          for (let j = 0; j < W.length && y < 250; j++) { hand(cc, W[j], 18, y, sz, { color: i === 0 && o.redTitle ? "#9c1c16" : "#1d2748" }); y += i === 0 ? 48 : 34; }
        } else {
          cc.font = "22px " + TYPE;
          const W = wrap(cc, L[i], 364);
          for (let j = 0; j < W.length && y < 250; j++) { typed(cc, W[j], 18, y, 22, { bold: i === 0 }); y += i === 0 ? 44 : 30; }
        }
      }
    });
  }
  function tornEdge(cc, w, h, seed) {
    const r = rng(seed);
    cc.beginPath();
    cc.moveTo(0, 4 + r() * 4);
    for (let x = 0; x <= w; x += 8) cc.lineTo(x, 2 + r() * 7);
    for (let y = 0; y <= h; y += 8) cc.lineTo(w - 2 - r() * 6, y);
    for (let x = w; x >= 0; x -= 8) cc.lineTo(x, h - 2 - r() * 7);
    for (let y = h; y >= 0; y -= 8) cc.lineTo(2 + r() * 6, y);
    cc.closePath();
  }
  function clipping(o, opts) {
    o = o || {};
    return make(480, 640, opts, function (cc, load) {
      const seed = hashStr(str(o.headline) + "clip");
      cc.save(); tornEdge(cc, 480, 640, seed); cc.clip();
      paper(cc, 0, 0, 480, 640, { seed: seed, color: "#e5dfcf", shadow: false, age: 0.24, grainInk: "40,40,40" });
      let y = 60;
      cc.fillStyle = "#151515"; cc.font = "700 40px " + SERIF;
      const H = wrap(cc, str(o.headline), 430);
      for (let i = 0; i < Math.min(3, H.length); i++) { cc.fillText(H[i], 24, y); y += 44; }
      y += 6;
      if (o.photo) { photoInto(cc, o.photo, 24, y, 432, 220, load, { halftone: true, desat: 1 }); y += 236; }
      cc.fillStyle = "#222"; cc.font = "19px " + SERIF;
      const body = arr(o.body).length ? arr(o.body).join(" ") : str(o.body);
      const B = wrap(cc, body || filler(seed, 60), 205);
      const colH = Math.floor((640 - y - 20) / 23);
      for (let i = 0; i < B.length && i < colH * 2; i++) {
        const col = i < colH ? 0 : 1, row = i % colH;
        cc.fillText(B[i], 24 + col * 228, y + row * 23);
      }
      cc.restore();
    });
  }

  /* ================================================================
     THE MAP — a street-atlas clipping of the real city
     ================================================================ */
  function arena() { return CBZ.city && CBZ.city.arena; }
  function map(o, opts) {
    o = o || {};
    return make(512, 512, opts, function (cc) {
      const places = arr(o.places);
      const seed = hashStr(places.map(function (p) { return str(p.label) + (p.x | 0); }).join("|") + str(o.title));
      paper(cc, 0, 0, 512, 512, { seed: seed, color: "#ebe3cd", shadow: false, crease: true, age: 0.18 });
      let cx = o.center ? o.center.x : 0, cz = o.center ? o.center.z : 0;
      if (!o.center && places.length) { cx = 0; cz = 0; for (let i = 0; i < places.length; i++) { cx += places[i].x; cz += places[i].z; } cx /= places.length; cz /= places.length; }
      let R = o.radius || 0;
      if (!R) { R = 90; for (let i = 0; i < places.length; i++) R = Math.max(R, Math.hypot(places[i].x - cx, places[i].z - cz) * 1.35); }
      const sc = 236 / R;
      const px = function (x) { return 256 + (x - cx) * sc; }, pz = function (z) { return 256 + (z - cz) * sc; };
      const A = arena();
      cc.save(); cc.beginPath(); cc.rect(10, 10, 492, 492); cc.clip();
      if (A) {
        // blocks, then streets as white ribbons with a grey casing: a printed atlas
        const lots = (A.lots || []).concat(A.shopLots || []);
        for (let i = 0; i < lots.length; i++) {
          const l = lots[i]; if (!l || !isFinite(l.cx)) continue;
          const w = (l.w || 18) * sc * 0.82, d = (l.d || l.w || 18) * sc * 0.82;
          const x = px(l.cx), z = pz(l.cz);
          if (x + w < 0 || x - w > 512 || z + d < 0 || z - d > 512) continue;
          cc.fillStyle = l.kind === "park" ? "rgba(120,160,100,.35)" : "rgba(196,176,140,.55)";
          cc.fillRect(x - w / 2, z - d / 2, w, d);
        }
        const roads = A.roads || [];
        for (let pass = 0; pass < 2; pass++) {
          cc.lineCap = "butt";
          for (let i = 0; i < roads.length; i++) {
            const r = roads[i]; if (!r) continue;
            const half = (r.len || 0) / 2;
            const x1 = r.vertical ? r.x : r.x - half, z1 = r.vertical ? r.z - half : r.z;
            const x2 = r.vertical ? r.x : r.x + half, z2 = r.vertical ? r.z + half : r.z;
            const w = Math.max(2, (r.w || A.ROAD || 12) * sc * 0.8);
            cc.strokeStyle = pass ? (r.avenue || r.district === "highway" ? "#f3d98f" : "#fbf8ef") : "rgba(110,95,70,.6)";
            cc.lineWidth = pass ? w : w + 2.5;
            cc.beginPath(); cc.moveTo(px(x1), pz(z1)); cc.lineTo(px(x2), pz(z2)); cc.stroke();
          }
        }
        if (!roads.length) {
          cc.strokeStyle = "#fbf8ef"; cc.lineWidth = Math.max(2, (A.ROAD || 12) * sc * 0.7);
          (A.xLines || []).forEach(function (x) { cc.beginPath(); cc.moveTo(px(x), 0); cc.lineTo(px(x), 512); cc.stroke(); });
          (A.zLines || []).forEach(function (z) { cc.beginPath(); cc.moveTo(0, pz(z)); cc.lineTo(512, pz(z)); cc.stroke(); });
        }
      }
      // atlas grid + page number, the way a torn-out page looks
      cc.strokeStyle = "rgba(60,90,140,.18)"; cc.lineWidth = 1;
      for (let g0 = 0; g0 <= 512; g0 += 128) { cc.beginPath(); cc.moveTo(g0, 0); cc.lineTo(g0, 512); cc.moveTo(0, g0); cc.lineTo(512, g0); cc.stroke(); }
      cc.restore();
      cc.font = "700 14px " + SANS; cc.fillStyle = "rgba(40,40,40,.6)";
      cc.fillText(String(10 + (seed % 80)), 470, 500);
      // the marks
      for (let i = 0; i < places.length; i++) {
        const p = places[i];
        const x = Math.max(40, Math.min(472, px(p.x))), z = Math.max(40, Math.min(472, pz(p.z)));
        ringAround(cc, x, z, 22, 18, seed + i * 13);
        if (p.label) {
          const lx = x + (x > 330 ? -150 : 28), lz = z + (z < 80 ? 44 : -26);
          hand(cc, p.label, lx, lz, 24, { color: "#9c1c16", weight: "700" });
        }
      }
      if (o.you) {
        const x = px(o.you.x), z = pz(o.you.z);
        if (x > 12 && x < 500 && z > 12 && z < 500) { marker(cc, [[x - 8, z - 8], [x + 8, z + 8]], "rgba(20,30,60,.8)", 3, 4); marker(cc, [[x + 8, z - 8], [x - 8, z + 8]], "rgba(20,30,60,.8)", 3, 5); }
      }
      if (o.title) hand(cc, o.title, 22, 44, 30, { color: "#1d2748", weight: "700" });
    });
  }

  /* ================================================================
     THE NEWSPAPER
     ================================================================ */
  const FILLER = [
    "The council met late into the evening and again declined to vote on the harbor dredging contract, citing a shortfall in the port authority's figures.",
    "Residents of the east side say the new bus timetable has added twenty minutes to the morning commute, and a petition is circulating.",
    "Police are asking anyone who saw a grey van near the market on Tuesday night to come forward. No arrests have been made.",
    "The weather service expects the warm spell to hold through the weekend, with a chance of fog along the waterfront before dawn.",
    "A fire in a disused warehouse on the industrial side burned for three hours before crews brought it under control. Nobody was hurt.",
    "The price of bread rose again this month, the third increase this year, and bakers blame the cost of flour and fuel.",
    "Local schools will close early on Friday for a staff meeting. Parents have been asked to arrange collection by noon.",
    "The hospital has opened a second emergency entrance on the north side, which administrators say will cut waiting times.",
    "Two men were taken to hospital after a fight outside a bar in the entertainment district in the early hours of Sunday.",
    "Traffic lights on the main avenue failed for most of Thursday afternoon, and officers directed cars by hand until repairs were made.",
  ];
  function filler(seed, words) {
    const r = rng(seed);
    let out = "";
    while (out.split(" ").length < (words || 80)) out += FILLER[(r() * FILLER.length) | 0] + " ";
    return out.trim();
  }
  function mastheadName() {
    try { if (CBZ.cityPaperName) return CBZ.cityPaperName(); } catch (e) {}
    return "The Evening Post";
  }
  function newspaper(issue, opts) {
    const o = issue || {};
    const W = 1400, H = 1900;
    return make(W, H, opts, function (cc, load) {
      const seed = hashStr(str(o.headline) + str(o.date));
      paper(cc, 0, 0, W, H, { seed: seed, color: "#e9e5d8", shadow: false, age: 0.12, edge: 0.1, grainInk: "40,40,40", crease: true });
      cc.fillStyle = "#121212";
      // masthead
      cc.textAlign = "center";
      cc.font = "108px " + BLACK;
      cc.fillText(clean(o.masthead || mastheadName()), W / 2, 150);
      cc.textAlign = "left";
      cc.fillRect(60, 180, W - 120, 5); cc.fillRect(60, 190, W - 120, 1.5);
      cc.font = "italic 24px " + SERIF;
      cc.fillText(clean(o.date || ""), 64, 222);
      cc.textAlign = "right"; cc.fillText(clean(o.price || "Evening edition"), W - 64, 222); cc.textAlign = "left";
      cc.fillRect(60, 238, W - 120, 1.5);
      // headline
      let y = 330;
      cc.font = "700 92px " + SERIF;
      const HL = wrap(cc, str(o.headline || "").toUpperCase(), W - 140);
      for (let i = 0; i < Math.min(3, HL.length); i++) { cc.fillText(HL[i], 64, y); y += 98; }
      if (o.deck) {
        cc.font = "italic 38px " + SERIF;
        const D = wrap(cc, o.deck, W - 140);
        for (let i = 0; i < Math.min(2, D.length); i++) { cc.fillText(D[i], 64, y); y += 46; }
      }
      y += 14;
      cc.fillRect(60, y, W - 120, 1.5); y += 26;
      const topY = y;
      const colW = 400, gap = 36;
      const hasSide = o.sidebar && arr(o.sidebar.rows).length;
      const mainW = hasSide ? colW * 2 + gap : W - 128;
      // photo
      if (o.photo) {
        const ph = 520;
        photoInto(cc, o.photo, 64, y, mainW, ph, load, { halftone: true, desat: 1, tint: "rgba(235,228,210,.6)" });
        y += ph + 8;
        cc.font = "italic 22px " + SERIF;
        cc.fillText(clean(o.caption || ""), 64, y + 18);
        y += 58;
      }
      // body in two columns under the photo
      const body = arr(o.body).length ? arr(o.body).join(" ") : filler(seed, 140);
      cc.font = "26px " + SERIF;
      const B = wrap(cc, body + " " + filler(seed + 3, 120), colW);
      const lineH = 32, rows = Math.floor((H - 520 - y) / lineH);
      const nCols = hasSide ? 2 : 3;
      const cw = hasSide ? colW : Math.floor((W - 128 - gap * 2) / 3);
      if (!hasSide) { cc.font = "26px " + SERIF; }
      const B2 = hasSide ? B : wrap(cc, body + " " + filler(seed + 3, 160), cw);
      for (let i = 0; i < B2.length && i < rows * nCols; i++) {
        const col = (i / rows) | 0, row = i % rows;
        cc.fillText(B2[i], 64 + col * (cw + gap), y + row * lineH);
      }
      // sidebar box
      if (hasSide) {
        const sx = 64 + mainW + gap, sw = W - 64 - sx;
        const sy = topY;
        cc.strokeStyle = "#121212"; cc.lineWidth = 3; cc.strokeRect(sx, sy, sw, 60 + arr(o.sidebar.rows).length * 96);
        cc.fillStyle = "#121212"; cc.fillRect(sx, sy, sw, 58);
        cc.fillStyle = "#e9e5d8";
        let tfs = 30; cc.font = "700 30px " + SERIF;
        while (tfs > 16 && cc.measureText(clean(o.sidebar.title || "")).width > sw - 28) { tfs -= 2; cc.font = "700 " + tfs + "px " + SERIF; }
        cc.fillText(clean(o.sidebar.title || ""), sx + 14, sy + 38);
        cc.fillStyle = "#121212";
        let ry = sy + 100;
        const R = arr(o.sidebar.rows);
        for (let i = 0; i < R.length; i++) {
          cc.font = "700 26px " + SERIF; cc.fillText(clean(R[i].k), sx + 16, ry);
          cc.font = "24px " + SERIF;
          const V = wrap(cc, R[i].v, sw - 32);
          for (let j = 0; j < Math.min(2, V.length); j++) cc.fillText(V[j], sx + 16, ry + 30 + j * 28);
          ry += 96;
        }
      }
      // the lower fold: other stories
      const lowerY = H - 480;
      cc.fillRect(60, lowerY, W - 120, 3);
      const stories = arr(o.stories).length ? arr(o.stories) : [
        { headline: "Council delays harbor vote again" }, { headline: "Bread up for the third time this year" }, { headline: "Warm spell to hold through weekend" },
      ];
      const sw3 = Math.floor((W - 128 - gap * 2) / 3);
      for (let i = 0; i < Math.min(3, stories.length); i++) {
        const sx = 64 + i * (sw3 + gap);
        let sy = lowerY + 56;
        cc.font = "700 36px " + SERIF;
        const SH = wrap(cc, stories[i].headline, sw3);
        for (let j = 0; j < Math.min(3, SH.length); j++) { cc.fillText(SH[j], sx, sy); sy += 40; }
        cc.font = "22px " + SERIF;
        const SB = wrap(cc, str(stories[i].body) || filler(seed + 20 + i, 70), sw3);
        for (let j = 0; j < SB.length && sy < H - 50; j++) { cc.fillText(SB[j], sx, sy + 8); sy += 27; }
      }
      // ink rubs through from the other side
      cc.globalAlpha = 0.04; cc.fillStyle = "#000";
      cc.save(); cc.translate(W, 0); cc.scale(-1, 1); cc.font = "700 90px " + SERIF; cc.fillText("CLASSIFIEDS", 120, 1300); cc.restore();
      cc.globalAlpha = 1;
    });
  }

  /* ================================================================
     ENVELOPE / CABLE / BLACK BOOK
     ================================================================ */
  function envelope(o, opts) {
    o = o || {};
    return make(512, 320, opts, function (cc) {
      const seed = hashStr(str(o.text) + "env");
      paper(cc, 0, 0, 512, 320, { seed: seed, color: "#d8bf8a", shadow: false, age: 0.2, grainInk: "90,60,20" });
      // back flap seams
      cc.strokeStyle = "rgba(80,55,20,.35)"; cc.lineWidth = 2;
      cc.beginPath(); cc.moveTo(0, 0); cc.lineTo(256, 170); cc.lineTo(512, 0); cc.stroke();
      cc.beginPath(); cc.moveTo(0, 320); cc.lineTo(200, 175); cc.moveTo(512, 320); cc.lineTo(312, 175); cc.stroke();
      if (o.sealed !== false) { cc.fillStyle = "rgba(120,20,16,.0)"; }
      if (o.text) {
        cc.font = "40px " + HAND;
        const L = wrap(cc, o.text, 420);
        for (let i = 0; i < Math.min(2, L.length); i++) hand(cc, L[i], 60, 240 + i * 44 - (L.length - 1) * 22, 40, { color: "#1a1a1e", weight: "700" });
      }
    });
  }
  function cable(o, opts) {
    o = o || {};
    return make(768, 1024, opts, function (cc) {
      const seed = hashStr(arr(o.lines).join("|") + "cable");
      paper(cc, 0, 0, 768, 1024, { seed: seed, color: "#ece8dc", shadow: false, age: 0.1, grainInk: "40,40,40", crease: true });
      // tractor-feed holes
      cc.fillStyle = "rgba(40,30,20,.25)";
      for (let y = 30; y < 1024; y += 48) { cc.beginPath(); cc.arc(24, y, 8, 0, 6.29); cc.arc(744, y, 8, 0, 6.29); cc.fill(); }
      let y = 90;
      const L = arr(o.lines);
      for (let i = 0; i < L.length && y < 990; i++) {
        cc.font = "700 26px " + TYPE;
        const W = wrap(cc, str(L[i]).toUpperCase(), 620);
        for (let j = 0; j < W.length; j++) { typed(cc, W[j], 70, y, 26, { bold: i === 0 }); y += 36; }
        y += 10;
      }
    });
  }
  function bookPage(o, opts) {
    o = o || {};
    return make(1024, 720, opts, function (cc) {
      const seed = hashStr(str(o.title) + arr(o.rows).length + "book");
      cc.fillStyle = "#0f0e10"; roundRect(cc, 0, 0, 1024, 720, 22); cc.fill();
      grain(cc, 0, 0, 1024, 720, seed, 0.8, "255,255,255");
      paper(cc, 40, 30, 470, 660, { seed: seed + 1, color: "#efe7d2", shadow: false, ruled: 38, ruledTop: 90 });
      paper(cc, 514, 30, 470, 660, { seed: seed + 2, color: "#efe7d2", shadow: false, ruled: 38, ruledTop: 90 });
      cc.fillStyle = "rgba(0,0,0,.25)"; cc.fillRect(508, 30, 8, 660);
      cc.fillStyle = "#6b1a17"; cc.fillRect(700, 0, 26, 720);
      if (o.title) hand(cc, o.title, 70, 80, 36, { color: "#141414", weight: "700" });
      const R = arr(o.rows);
      let y = 140, x = 70;
      for (let i = 0; i < R.length; i++) {
        if (y > 660) { if (x > 500) break; x = 544; y = 90; }
        hand(cc, clean(R[i].k), x, y, 28, { color: "#141414", weight: "700" });
        cc.font = "26px " + HAND;
        const V = wrap(cc, R[i].v, 390);
        for (let j = 0; j < V.length; j++) hand(cc, V[j], x + 12, y + 34 + j * 32, 26, { color: "#222" });
        y += 38 + V.length * 32 + 6;
      }
    });
  }

  /* ================================================================
     THE TV — the local news on a motel set
     ================================================================ */
  function tv(o, opts) {
    o = o || {};
    return make(1024, 576, opts, function (cc, load) {
      const seed = hashStr(str(o.headline) + "tv");
      // studio or location shot
      if (o.photo) photoInto(cc, o.photo, 0, 0, 1024, 576, load, { desat: 0.1, tint: "rgba(255,245,230,.2)" });
      else {
        const g0 = cc.createLinearGradient(0, 0, 1024, 576);
        g0.addColorStop(0, "#15243b"); g0.addColorStop(1, "#0a1220");
        cc.fillStyle = g0; cc.fillRect(0, 0, 1024, 576);
        // a desk and a city skyline behind it
        cc.fillStyle = "rgba(90,120,170,.25)";
        const r = rng(seed);
        for (let x = 0; x < 1024; x += 40 + r() * 30) { const h = 90 + r() * 220; cc.fillRect(x, 390 - h, 30 + r() * 30, h); }
        cc.fillStyle = "#1c2a40"; cc.fillRect(0, 390, 1024, 186);
        // the anchor, a silhouette in a suit
        cc.fillStyle = "#0b0f18"; cc.beginPath(); cc.ellipse(512, 250, 52, 64, 0, 0, 6.29); cc.fill();
        cc.beginPath(); cc.moveTo(400, 420); cc.quadraticCurveTo(512, 290, 624, 420); cc.fill();
        cc.fillStyle = "#2a3b58"; cc.fillRect(330, 400, 364, 90);
      }
      if (o.live !== false) {
        cc.fillStyle = "#c81d1d"; cc.fillRect(40, 36, 96, 40);
        cc.fillStyle = "#fff"; cc.font = "700 26px " + SANS; cc.fillText("LIVE", 58, 65);
      }
      cc.fillStyle = "rgba(255,255,255,.85)"; cc.font = "700 22px " + SANS; cc.fillText("LOCAL NEWS", 870, 64);
      // lower third
      cc.fillStyle = "rgba(150,18,18,.94)"; cc.fillRect(0, 404, 1024, 64);
      cc.fillStyle = "#fff"; cc.font = "700 36px " + SANS;
      cc.fillText(clean(o.headline || "").toUpperCase().slice(0, 48), 30, 448);
      cc.fillStyle = "rgba(10,14,22,.92)"; cc.fillRect(0, 468, 1024, 50);
      cc.fillStyle = "#e9edf2"; cc.font = "26px " + SANS;
      cc.fillText(clean(o.sub || "").slice(0, 70), 30, 502);
      // ticker
      cc.fillStyle = "#f2c230"; cc.fillRect(0, 526, 1024, 50);
      cc.fillStyle = "#111"; cc.font = "700 24px " + SANS;
      const tk = clean(o.ticker || "") + "     ";
      const off = (o.tickerOffset || 0) % 1600;
      cc.save(); cc.beginPath(); cc.rect(0, 526, 1024, 50); cc.clip();
      cc.fillText(tk + tk, 20 - off, 560);
      cc.restore();
      // scanlines and a curved-glass sheen
      cc.fillStyle = "rgba(0,0,0,.12)";
      for (let y = 0; y < 576; y += 3) cc.fillRect(0, y, 1024, 1);
      const sh = cc.createRadialGradient(300, 120, 20, 300, 120, 700);
      sh.addColorStop(0, "rgba(255,255,255,.12)"); sh.addColorStop(1, "rgba(255,255,255,0)");
      cc.fillStyle = sh; cc.fillRect(0, 0, 1024, 576);
    });
  }

  /* ================================================================
     THE BURNER'S SCREEN
     ================================================================ */
  function phone(o, opts) {
    o = o || {};
    return make(360, 740, opts, function (cc) {
      const state = o.state || "idle";
      cc.fillStyle = state === "idle" ? "#050607" : "#0b1016";
      cc.fillRect(0, 0, 360, 740);
      const hh = CBZ.cityHour ? CBZ.cityHour() : 12;
      const h = Math.floor(hh), m = Math.floor((hh - h) * 60);
      const t = (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
      cc.fillStyle = "rgba(230,236,240,.85)"; cc.font = "600 22px " + SANS; cc.fillText(t, 22, 40);
      cc.fillRect(300, 26, 34, 14); cc.fillRect(334, 30, 4, 6);
      if (state === "ringing") {
        cc.textAlign = "center";
        cc.fillStyle = "rgba(200,210,220,.7)"; cc.font = "24px " + SANS; cc.fillText("incoming call", 180, 190);
        cc.fillStyle = "#fff"; cc.font = "600 42px " + SANS; cc.fillText(clean(o.from || "Unknown"), 180, 250);
        cc.fillStyle = "#1fa855"; cc.beginPath(); cc.arc(270, 600, 44, 0, 6.29); cc.fill();
        cc.fillStyle = "#d33a2c"; cc.beginPath(); cc.arc(90, 600, 44, 0, 6.29); cc.fill();
        cc.textAlign = "left";
      } else if (state === "text") {
        cc.fillStyle = "rgba(200,210,220,.7)"; cc.font = "22px " + SANS; cc.fillText(clean(o.from || "Unknown"), 22, 100);
        let y = 140;
        const L = arr(o.lines);
        for (let i = 0; i < L.length && y < 700; i++) {
          cc.font = "26px " + SANS;
          const W = wrap(cc, L[i], 270);
          const bh = W.length * 32 + 24;
          cc.fillStyle = "#26303c"; roundRect(cc, 18, y, 300, bh, 18); cc.fill();
          cc.fillStyle = "#eef2f6";
          for (let j = 0; j < W.length; j++) cc.fillText(W[j], 34, y + 36 + j * 32);
          y += bh + 14;
        }
      } else {
        cc.textAlign = "center";
        cc.fillStyle = "rgba(230,236,240,.9)"; cc.font = "200 96px " + SANS; cc.fillText(t, 180, 300);
        cc.textAlign = "left";
      }
      // cracked glass in one corner, a burner that has lived in pockets
      cc.strokeStyle = "rgba(255,255,255,.18)"; cc.lineWidth = 1.2;
      const r = rng(7);
      for (let i = 0; i < 7; i++) { cc.beginPath(); cc.moveTo(330, 700); let x = 330, y = 700; for (let j = 0; j < 5; j++) { x -= r() * 40; y -= r() * 50; cc.lineTo(x, y); } cc.stroke(); }
    });
  }

  CBZ.hmPaper = {
    folder: folder, polaroid: polaroid, note: note, map: map, clipping: clipping, newspaper: newspaper,
    envelope: envelope, tv: tv, phone: phone, cable: cable, bookPage: bookPage,
    // shared ink for callers that draw their own sheets
    _ink: { typed: typed, hand: hand, stamp: stamp, redact: redact, paper: paper, wrap: wrap, clean: clean, hash: hashStr },
  };
})();
