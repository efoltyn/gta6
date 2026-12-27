/* ============================================================
   city/carryitems.js — THE THINGS PEOPLE CARRY: cases, bags, boxes, bottles,
   cups, papers and phones, each modelled once (entities/carry.js holds them).

   Every builder here is a kind of city/itemassets.js: the model in the hand is
   the model on the pavement, on the shelf and in the bag's icon. Its rules
   hold: real metres, base at y = 0, centred, long axis along Z, drawn as one
   baked mesh by CBZ.itemAssetBaked.

   userData.hold says how a body holds the thing (metres, in the model's frame):
     kg        what it weighs
     how       hang | arms | under | shoulder | back | sling | tray | neck |
               cup | clip | card | pull (entities/carry.js HOW)
     grip      the middle of the handle      r     the handle's radius
     up, long  what is up, and what runs fore and aft, while it hangs
     box       [x, y, z] the space it takes up
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, K = CBZ && CBZ.itemAssetKit;
  if (!K || !THREE) return;
  const G = K.G, S = K.S, put = K.put, bx = K.bx, cy = K.cy, la = K.la, tb = K.tb, dk = K.dk, lt = K.lt, sg = K.sg, build = K.build;
  const TAU = Math.PI * 2, LZ = Math.PI / 2;
  const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const s2l = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const LIN = new Map();
  function lin(hex) { let v = LIN.get(hex); if (!v) { v = [s2l(hex >> 16 & 255), s2l(hex >> 8 & 255), s2l(hex & 255)]; LIN.set(hex, v); } return v; }
  // a mesh that brings its own colours (vertex colours, or the print sheet)
  const vc = () => CBZ.itemAssetVCMat();
  const wave = (a, b, s) => Math.sin(a * 1.7 + s) * 0.5 + Math.sin(a * 0.9 - b * 1.3 + s * 2.1) * 0.35 + Math.sin(b * 2.3 + a * 0.4 + s * 0.7) * 0.3;

  // ---------------------------------------------------------------- shapes
  // a box with a soft edge r all round, centred (n arcs to the quarter)
  function gSoft(w, h, d, r, n) {
    n = sg(n || 1, 1);
    return G("soft" + w + "," + h + "," + d + "," + r + "," + n, function () {
      const N = 1 + 2 * n, geo = new THREE.BoxGeometry(w, h, d, N, N, N), P = geo.attributes.position, A = geo.attributes.normal;
      const line = (v, H) => { const k = Math.round((v / H + 1) / 2 * N), q = Math.min(k, N - k), s = k <= n ? -1 : 1; return s * (H - r + (q >= n ? 0 : r * Math.tan((1 - q / n) * Math.PI / 4))); };
      const H = [w / 2, h / 2, d / 2];
      for (let i = 0; i < P.count; i++) {
        const c = [line(P.getX(i), H[0]), line(P.getY(i), H[1]), line(P.getZ(i), H[2])], q = c.map((v, k) => clamp(v, r - H[k], H[k] - r)), e = [c[0] - q[0], c[1] - q[1], c[2] - q[2]], l = hyp(e[0], e[1], e[2]) || 1;
        P.setXYZ(i, q[0] + e[0] / l * r, q[1] + e[1] / l * r, q[2] + e[2] / l * r); A.setXYZ(i, e[0] / l, e[1] / l, e[2] / l);
      }
      return geo;
    });
  }
  const soft = (g, m, w, h, d, r, x, y, z, rx, ry, rz) => put(g, gSoft(w, h, d, r), m, x, y, z, rx, ry, rz);
  // the three outer faces of a corner, a hair proud of a soft box's own (sx, sy, sz say which corner)
  function corner(g, m, s, r, x, y, z, sx, sy, sz) {
    const geo = G("corn" + s + "," + r + "," + sx + sy + sz, function () {
      const T = [0, s - r, s], P = [], N = [], I = [], v = (a, b, c) => { const q = [Math.min(a, s - r), Math.min(b, s - r), Math.min(c, s - r)], e = [a - q[0], b - q[1], c - q[2]], l = hyp(e[0], e[1], e[2]) || 1; P.push(sx * (q[0] + e[0] / l * r - s), sy * (q[1] + e[1] / l * r - s), sz * (q[2] + e[2] / l * r - s)); N.push(sx * e[0] / l, sy * e[1] / l, sz * e[2] / l); };
      for (let f = 0; f < 3; f++) { const o = P.length / 3; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) f === 0 ? v(s, T[i], T[j]) : f === 1 ? v(T[j], s, T[i]) : v(T[i], T[j], s); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const a = o + i * 3 + j, t = sx * sy * sz > 0 ? [a, a + 3, a + 1, a + 1, a + 3, a + 4] : [a, a + 1, a + 3, a + 1, a + 4, a + 3]; I.push(...t); } }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); q.setIndex(I); return q;
    });
    return put(g, geo, m, x, y, z);
  }
  // numbers, nested as they are, as one: two shapes under one name are two shapes
  function mark(v, h) { h = h || 7; if (typeof v === "number") return (Math.imul(h, 31) + Math.round(v * 1e4)) | 0; for (let i = 0; i < v.length; i++) h = mark(v[i], h); return h; }
  /* A SOFT BODY: rings along a line. R[i] = { c: middle, a: half axis across, b: half axis up, e: how square above
     (2 = round, 6 = boxy), f: below }. move(p, i, a) pushes a point about; paint(p, i, a) says its colour. */
  function gLoft(key, R, n, o) {
    n = sg(n, 6);
    return G("loft" + key + "," + n + "," + mark(R.map((r) => [r.c, r.a, r.b, r.e || 2, r.f || 0])), function () {
      const P = [], C = [], I = [], pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e), col = (p, i, a) => { const c = lin(o.paint(p, i, a)); C.push(c[0], c[1], c[2]); };
      R.forEach(function (r, i) {
        for (let j = 0; j < n; j++) {
          const a = j / n * TAU, e = Math.sin(a) >= 0 ? r.e || 2 : r.f || r.e || 2, u = pw(Math.cos(a), e), v = pw(Math.sin(a), e), p = [0, 1, 2].map((k) => r.c[k] + r.a[k] * u + r.b[k] * v);
          if (o.move) o.move(p, i, a); P.push(p[0], p[1], p[2]); col(p, i, a);
        }
      });
      for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
      for (const end of o.open ? (o.open === "top" ? [0] : []) : [0, R.length - 1]) {
        const at = P.length / 3, r = R[end]; P.push(r.c[0], r.c[1], r.c[2]); col([r.c[0], r.c[1], r.c[2]], end, 0);
        for (let j = 0; j < n; j++) { const k = (end * n + j) * 3; P.push(P[k], P[k + 1], P[k + 2]); C.push(C[k], C[k + 1], C[k + 2]); }
        for (let j = 0; j < n; j++) { const a = at + 1 + j, b = at + 1 + (j + 1) % n; end ? I.push(at, a, b) : I.push(at, b, a); }
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); q.setIndex(I);
      // (whichever way round the axes were given, the outside is out)
      let vol = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
      if (vol < 0) { for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } q.setIndex(I); }
      q.computeVertexNormals(); return q;
    });
  }
  // the point of a ring at an angle, `off` further out (for what is sewn onto it)
  function onRing(r, a, off) { const e = Math.sin(a) >= 0 ? r.e || 2 : r.f || r.e || 2, pw = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e), u = pw(Math.cos(a)), v = pw(Math.sin(a)), L = (q) => hyp(q[0], q[1], q[2]) || 1, ka = 1 + (off || 0) / L(r.a), kb = 1 + (off || 0) / L(r.b); return [0, 1, 2].map((k) => r.c[k] + r.a[k] * u * ka + r.b[k] * v * kb); }
  // the ring at a height (or a place along the bag): the axis the rings run on is `k`
  function ringAt(R, k, v) { let i = 0; while (i + 2 < R.length && R[i + 1].c[k] < v) i++; const a = R[i], b = R[i + 1], t = clamp((v - a.c[k]) / ((b.c[k] - a.c[k]) || 1), 0, 1), m = (u, w) => u.map((q, n) => mix(q, w[n], t)); return { c: m(a.c, b.c), a: m(a.a, b.a), b: m(a.b, b.b), e: a.e, f: a.f }; }
  // points along a smooth line through a few
  const smooth = (pts, n) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, "centripetal").getPoints(sg(n, 4)).map((v) => [v.x, v.y, v.z]);
  /* WEBBING: a flat strap w wide and t thick along pts. `face` is the way its flat side looks: one direction, or one
     to a point (from which it is made square to the strap). */
  function gStrap(key, pts, w, t, face) {
    return G("strap" + key + "," + w + "," + t + "," + mark(pts), function () {
      const P = [], N = [], I = [], T = new THREE.Vector3(), F = new THREE.Vector3(), W = new THREE.Vector3(), rows = [];
      pts.forEach(function (p, i) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], f = typeof face === "function" ? face(i, p) : Array.isArray(face[0]) ? face[i] : face;
        T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); F.fromArray(f).addScaledVector(T, -F.dot(T)).normalize(); W.crossVectors(T, F);
        rows.push([[1, 1], [-1, 1], [-1, -1], [1, -1]].map((q) => [0, 1, 2].map((k) => p[k] + W.getComponent(k) * q[0] * w / 2 + F.getComponent(k) * q[1] * t / 2)).concat([F.toArray(), W.toArray()]));
      });
      const quad = (a, b, c, d, na, nb) => { const o = P.length / 3; for (const q of [a, b, c, d]) P.push(q[0], q[1], q[2]); for (const m of [na, na, nb, nb]) N.push(m[0], m[1], m[2]); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }, neg = (v) => [-v[0], -v[1], -v[2]];
      for (let i = 0; i + 1 < rows.length; i++) {
        const a = rows[i], b = rows[i + 1];
        quad(a[0], a[1], b[1], b[0], a[4], b[4]); quad(a[2], a[3], b[3], b[2], neg(a[4]), neg(b[4])); quad(a[1], a[2], b[2], b[1], neg(a[5]), neg(b[5])); quad(a[3], a[0], b[0], b[3], a[5], b[5]);
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); q.setIndex(I);
      // (a strap's four faces wind the way its frame came out)
      const A = new THREE.Vector3(P[3] - P[0], P[4] - P[1], P[5] - P[2]), B = new THREE.Vector3(P[6] - P[0], P[7] - P[1], P[8] - P[2]); if (A.cross(B).dot(new THREE.Vector3(N[0], N[1], N[2])) < 0) { for (let i = 0; i < I.length; i += 3) { const s = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = s; } q.setIndex(I); }
      return q;
    });
  }
  const strap = (g, m, key, pts, w, t, face) => put(g, gStrap(key, pts, w, t, face), m, 0, 0, 0);
  // a run of stitches: four thin lines round a panel on the face looking along x (s: which side)
  function stitch(g, m, x, y, z, h, l) { const t = 0.0012, e = 0.0016; for (const q of [-1, 1]) { bx(g, m, t, e, l, x, y + q * h / 2, z); bx(g, m, t, h, e, x, y, z + q * l / 2); } }

  /* ---------------------------------------------------------------- THE PRINT SHEET
     Paper, labels and lit glass: one canvas, one material, the lit parts of it
     (the phones' screens) lighting themselves. A part that samples nothing of it
     takes the white square, so a baked thing with a label is still one draw. */
  const SHEET = { w: 512, h: 512 }, AREA = {
    home: [0, 0, 96, 208], chat: [98, 0, 96, 208], call: [196, 0, 96, 208], map: [294, 0, 96, 208], film: [392, 0, 96, 208],
    label: [0, 212, 128, 96], form: [130, 212, 128, 176], notes: [260, 212, 112, 160], news: [374, 212, 136, 176], fragile: [0, 310, 128, 60], thanks: [0, 372, 128, 128], brand: [130, 392, 128, 60], wine: [260, 392, 72, 88], whisky: [336, 392, 72, 88], sitter: [412, 392, 74, 106], cafe: [130, 454, 100, 56], white: [500, 500, 10, 10],
  };
  let PRINT = null, PMAT = null;
  function print() {
    if (PRINT || typeof document === "undefined") return PRINT;
    let cv = null, x = null; try { cv = document.createElement("canvas"); cv.width = SHEET.w; cv.height = SHEET.h; x = cv.getContext("2d"); } catch (e) { x = null; } if (!x || !x.fillRect || !THREE.CanvasTexture) return null;
    const R = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); }, T = (t, a, b, c, f, al) => { x.fillStyle = c; x.font = f; x.textAlign = al || "left"; x.fillText(t, a, b); }, lines = (a, b, w, n, gap, c, s) => { for (let i = 0; i < n; i++) R(c, a, b + i * gap, w * (0.62 + 0.38 * Math.abs(Math.sin(i * 7.3 + s))), 2); };
    const at = (k, f) => { const q = AREA[k]; x.save(); x.beginPath(); x.rect(q[0], q[1], q[2], q[3]); x.clip(); x.translate(q[0], q[1]); f(q[2], q[3]); x.restore(); };
    R("#ffffff", 0, 0, SHEET.w, SHEET.h);
    const bar = (w, dark) => { const c = dark ? "#1a1c20" : "#ffffff"; T("9:41", 9, 13, c, "bold 8px sans-serif"); R(c, w - 18, 7, 10, 5); R(c, w - 26, 6, 5, 6); };
    at("home", (w, h) => { const q = x.createLinearGradient(0, 0, w, h); q.addColorStop(0, "#23406e"); q.addColorStop(0.55, "#5a7fb8"); q.addColorStop(1, "#d99a7a"); x.fillStyle = q; x.fillRect(0, 0, w, h); bar(w); const C = ["#f2f4f7", "#4cc764", "#2f86ff", "#ffb02e", "#ff5147", "#7a5cff", "#1d1f24", "#38c6d9"]; for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) { x.fillStyle = C[(r * 5 + c * 3) % 8]; const X = 8 + c * 21, Y = 28 + r * 26; if (x.roundRect) { x.beginPath(); x.roundRect(X, Y, 16, 16, 4); x.fill(); } else x.fillRect(X, Y, 16, 16); } R("rgba(255,255,255,.35)", 5, h - 30, w - 10, 24); for (let c = 0; c < 4; c++) R(C[(c * 3 + 1) % 8], 10 + c * 20, h - 26, 15, 15); });
    at("chat", (w, h) => { R("#f4f5f8", 0, 0, w, h); bar(w, 1); R("#d8dbe2", 0, 18, w, 1); T("Mia", w / 2, 29, "#1a1c20", "bold 9px sans-serif", "center"); let Y = 38; for (let i = 0; i < 9; i++) { const me = Math.sin(i * 3.1) > 0, L = 34 + (i * 17) % 30, H = i % 3 ? 11 : 20; R(me ? "#2f86ff" : "#dfe2e8", me ? w - L - 6 : 6, Y, L, H); R(me ? "#bcd8ff" : "#9aa0aa", (me ? w - L - 6 : 6) + 4, Y + 4, L - 8, 2); if (H > 12) R(me ? "#bcd8ff" : "#9aa0aa", (me ? w - L - 6 : 6) + 4, Y + 11, L - 14, 2); Y += H + 4; } R("#ffffff", 6, h - 17, w - 12, 11); });
    at("call", (w, h) => { const q = x.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "#2b3440"); q.addColorStop(1, "#11151b"); x.fillStyle = q; x.fillRect(0, 0, w, h); bar(w); T("Mia", w / 2, 50, "#ffffff", "bold 15px sans-serif", "center"); T("02:17", w / 2, 63, "#aab4c0", "9px sans-serif", "center"); for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) { x.fillStyle = "#3b4552"; x.beginPath(); x.arc(20 + c * 28, 116 + r * 28, 10, 0, 7); x.fill(); } x.fillStyle = "#ff4238"; x.beginPath(); x.arc(w / 2, 184, 12, 0, 7); x.fill(); });
    at("map", (w, h) => { R("#e9e6df", 0, 0, w, h); R("#bfe0b4", 8, 40, 34, 46); R("#a9d3ee", 60, 130, 40, 80); x.strokeStyle = "#ffffff"; x.lineWidth = 5; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 24 + i * 34); x.lineTo(w, 34 + i * 34); x.stroke(); x.beginPath(); x.moveTo(8 + i * 22, 0); x.lineTo(18 + i * 22, h); x.stroke(); } x.strokeStyle = "#2f86ff"; x.lineWidth = 4; x.beginPath(); x.moveTo(30, h); x.lineTo(38, 120); x.lineTo(66, 98); x.lineTo(70, 46); x.stroke(); x.fillStyle = "#ff4238"; x.beginPath(); x.arc(70, 44, 5, 0, 7); x.fill(); bar(w, 1); });
    at("film", (w, h) => { R("#0c0d10", 0, 0, w, h); const q = x.createLinearGradient(0, 24, 0, 160); q.addColorStop(0, "#8fb2d2"); q.addColorStop(0.5, "#b9b6a8"); q.addColorStop(1, "#5b5d60"); x.fillStyle = q; x.fillRect(0, 24, w, 140); R("#6d6257", 12, 58, 26, 62); R("#8a7f72", 58, 46, 30, 74); R("#2b2d33", 42, 92, 8, 30); R("#ff3b30", w / 2 - 12, 8, 24, 10); T("0:12", w / 2, 16, "#ffffff", "bold 8px sans-serif", "center"); x.strokeStyle = "#ffffff"; x.lineWidth = 2; x.beginPath(); x.arc(w / 2, 186, 12, 0, 7); x.stroke(); R("#ff3b30", w / 2 - 5, 181, 10, 10); });
    at("label", (w, h) => { R("#f6f4ee", 0, 0, w, h); x.strokeStyle = "#3a3a3a"; x.lineWidth = 1.5; x.strokeRect(3, 3, w - 6, h - 6); R("#26272b", 3, 3, 30, 20); T("P", 18, 19, "#ffffff", "bold 17px sans-serif", "center"); lines(38, 9, 70, 3, 5, "#4a4c52", 1); R("#3a3a3a", 3, 26, w - 6, 1); lines(9, 32, 96, 4, 6, "#4a4c52", 4); R("#3a3a3a", 3, 58, w - 6, 1); let X = 9; for (let i = 0; X < w - 12; i++) { const s = 1 + ((i * 7) % 3); R("#17181b", X, 63, s, 22); X += s + 1 + ((i * 5) % 2); } });
    at("form", (w, h) => { R("#fbfaf6", 0, 0, w, h); T("DELIVERY NOTE", 10, 16, "#26272b", "bold 10px sans-serif"); lines(10, 22, 60, 2, 5, "#7c7f86", 2); for (let i = 0; i < 9; i++) { x.strokeStyle = "#5c5f66"; x.lineWidth = 1; x.strokeRect(10, 40 + i * 12, 7, 7); if (i < 5) { x.strokeStyle = "#1f4fa8"; x.lineWidth = 1.6; x.beginPath(); x.moveTo(11, 44 + i * 12); x.lineTo(13, 47 + i * 12); x.lineTo(19, 38 + i * 12); x.stroke(); } R("#8a8d94", 22, 43 + i * 12, 54 + (i * 23) % 40, 2); } x.strokeStyle = "#1f4fa8"; x.lineWidth = 1.4; x.beginPath(); x.moveTo(70, 164); x.bezierCurveTo(78, 148, 84, 172, 92, 156); x.bezierCurveTo(98, 150, 104, 166, 116, 158); x.stroke(); R("#5c5f66", 64, 167, 54, 1); });
    at("notes", (w, h) => { R("#f7f3e6", 0, 0, w, h); for (let i = 0; i < 13; i++) R("#b9c4d8", 0, 16 + i * 11, w, 1); R("#d98a86", 14, 0, 1, h); x.strokeStyle = "#2b2f3c"; x.lineWidth = 1.3; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(18, 14 + i * 11); for (let k = 1; k < 12 - (i * 5) % 5; k++) x.lineTo(18 + k * 7, 14 + i * 11 + (k % 2 ? -4 : 1)); x.stroke(); } });
    at("news", (w, h) => { R("#e9e5da", 0, 0, w, h); T("THE HERALD", w / 2, 20, "#1c1d20", "bold 17px serif", "center"); R("#1c1d20", 6, 25, w - 12, 1); T("CITY BANK HIT AGAIN", w / 2, 41, "#1c1d20", "bold 11px serif", "center"); R("#7d7a72", 6, 48, 74, 50); R("#55534d", 18, 66, 22, 32); R("#9a978e", 46, 58, 26, 40); for (const c of [0, 1, 2]) lines(6 + c * 43, c < 2 ? 104 : 50, 36, c < 2 ? 14 : 25, 5, "#6d6b64", c * 3); });
    at("fragile", (w, h) => { R("#c23b2c", 0, 0, w, h); T("FRAGILE", w / 2, 30, "#ffffff", "bold 25px sans-serif", "center"); T("THIS WAY UP", w / 2, 50, "#ffffff", "bold 13px sans-serif", "center"); });
    at("thanks", (w, h) => { R("#fbfbfa", 0, 0, w, h); for (let i = 0; i < 5; i++) T("THANK YOU", w / 2, 24 + i * 23, "#c8372d", "bold 19px sans-serif", "center"); });
    at("brand", (w, h) => { R("#ffffff", 0, 0, w, h); T("MAISON", w / 2, 32, "#17181b", "26px serif", "center"); T("M A R I N E", w / 2, 49, "#17181b", "11px serif", "center"); });
    at("wine", (w, h) => { R("#efe8d6", 0, 0, w, h); R("#7c1f2b", 0, 0, w, 14); T("Costa", w / 2, 38, "#3a1a1c", "italic 16px serif", "center"); R("#a88f5a", 18, 46, w - 36, 2); lines(16, 56, 40, 3, 7, "#6b5a4a", 1); });
    at("whisky", (w, h) => { R("#1b1712", 0, 0, w, h); x.strokeStyle = "#c9a455"; x.lineWidth = 2; x.strokeRect(4, 4, w - 8, h - 8); T("OLD", w / 2, 32, "#e8d3a0", "bold 14px serif", "center"); T("No. 9", w / 2, 52, "#e8d3a0", "bold 17px serif", "center"); T("BOURBON", w / 2, 70, "#c9a455", "9px serif", "center"); });
    const ov = (cx, cy, rx, ry, c) => { x.save(); x.translate(cx, cy); x.scale(rx, ry); x.beginPath(); x.arc(0, 0, 1, 0, 7); x.restore(); x.fillStyle = c; x.fill(); }, poly = (c, P) => { x.fillStyle = c; x.beginPath(); P.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill(); };
    // a man in uniform, as the photographer had him: from the left the light, a grey cloth behind him
    at("sitter", (w, h) => {
      const q = x.createLinearGradient(0, 0, w, h); q.addColorStop(0, "#a9aeb0"); q.addColorStop(1, "#5d6468"); x.fillStyle = q; x.fillRect(0, 0, w, h); const c = w / 2;
      poly("#2c3a2e", [[c - 9, 66], [c - 28, 75], [c - 35, 86], [c - 37, h], [c + 37, h], [c + 35, 86], [c + 28, 75], [c + 9, 66]]); poly("#223025", [[c + 9, 66], [c + 28, 75], [c + 35, 86], [c + 37, h], [c + 14, h]]);
      poly("#b98a6c", [[c - 8, 52], [c - 9, 70], [c, 76], [c + 9, 70], [c + 8, 52]]); poly("#e8e4d8", [[c - 10, 66], [c, 78], [c - 6, 86], [c - 14, 72]]); poly("#d6d1c4", [[c + 10, 66], [c, 78], [c + 6, 86], [c + 14, 72]]); poly("#1b211d", [[c - 3, 77], [c + 3, 77], [c + 4, h], [c - 4, h]]);
      poly("#38483a", [[c - 14, 72], [c - 6, 86], [c - 12, h], [c - 24, h], [c - 20, 76]]); poly("#2b392d", [[c + 14, 72], [c + 6, 86], [c + 12, h], [c + 24, h], [c + 20, 76]]); for (let i = 0; i < 6; i++) R(["#b23a30", "#d9b64a", "#3a5f9a"][i % 3], c + 14 + (i % 3) * 5, 88 + (i > 2 ? 4 : 0), 5, 3);
      ov(c - 16.5, 41, 3, 5, "#b58365"); ov(c + 16.5, 41, 3, 5, "#94664c"); ov(c, 38, 16.5, 21, "#cf9f80"); x.save(); x.beginPath(); x.rect(c + 5, 10, 14, 54); x.clip(); ov(c, 38, 16.5, 21, "rgba(120,72,50,.35)"); x.restore();
      ov(c, 24, 17, 12, "#35261c"); ov(c, 32, 15, 11, "#cf9f80"); R("#35261c", c - 17, 24, 3, 12); R("#35261c", c + 14, 24, 3, 12);
      for (const s of [-1, 1]) { ov(c + s * 6.8, 37.5, 3.2, 1.7, "#efe9df"); ov(c + s * 6.8, 37.6, 1.6, 1.6, "#2d211a"); R("#3a2a1f", c + s * 6.8 - 4, 32.6, 8, 1.8); R("rgba(90,54,38,.5)", c + s * 6.8 - 3.2, 35.2, 6.4, 0.9); }
      poly("rgba(110,66,46,.45)", [[c + 0.5, 37], [c + 3.6, 46.5], [c - 2, 47.4]]); R("#8f4f40", c - 5, 51.4, 10, 1.6); R("rgba(120,72,50,.35)", c - 4, 54, 8, 1.2); R("rgba(120,72,50,.22)", c - 10, 57, 20, 1.4);
    });
    at("cafe", (w, h) => { R("#b4844e", 0, 0, w, h); x.save(); x.translate(w / 2, 20); x.rotate(0.5); ov(0, 0, 7.5, 11, "#3d2414"); x.strokeStyle = "#b4844e"; x.lineWidth = 1.8; x.beginPath(); x.moveTo(1, -11); x.bezierCurveTo(-4, -4, 4, 4, -1, 11); x.stroke(); x.restore(); T("CORNER COFFEE", w / 2, 46, "#3d2414", "bold 10px sans-serif", "center"); });
    const t = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t._shared = true;
    // the lit half of it: the screens as they are, everything else black
    const ev = document.createElement("canvas"); ev.width = SHEET.w / 2; ev.height = SHEET.h / 2; const ex = ev.getContext("2d"); ex.fillStyle = "#000"; ex.fillRect(0, 0, ev.width, ev.height); for (const k of ["home", "chat", "call", "map", "film"]) { const q = AREA[k]; ex.drawImage(cv, q[0], q[1], q[2], q[3], q[0] / 2, q[1] / 2, q[2] / 2, q[3] / 2); }
    const e = new THREE.CanvasTexture(ev); if (THREE.SRGBColorSpace) e.colorSpace = THREE.SRGBColorSpace; e._shared = true;
    const W = AREA.white; t.userData.sheet = { u: (W[0] + W[2] / 2) / SHEET.w, v: 1 - (W[1] + W[3] / 2) / SHEET.h, material: pmat }; t.userData.lit = e;
    return (PRINT = t);
  }
  // (Lambert: the glass lights itself, the rest of it is ordinary paper and paint)
  function pmat() {
    if (!PMAT) { const t = print(); PMAT = new THREE.MeshLambertMaterial({ vertexColors: true, map: t, emissive: 0xffffff, emissiveMap: t.userData.lit, emissiveIntensity: 0.55 }); PMAT._shared = true; }
    return PMAT;
  }
  /* a printed rectangle w x h, its face along +z, its top along +y, centred. `tone` where there is no canvas to print on */
  function sheet(g, area, w, h, x, y, z, rx, ry, rz, tone) {
    if (!print()) return bx(g, S(tone == null ? 0xe9e5da : tone), w, h, 0.0004, x, y, z, rx, ry, rz);
    const q = AREA[area], geo = G("sheet" + area + w + "," + h, function () {
      const p = new THREE.PlaneGeometry(w, h), U = p.attributes.uv, c = new Float32Array(p.attributes.position.count * 3).fill(1); p.setAttribute("color", new THREE.BufferAttribute(c, 3));
      for (let i = 0; i < U.count; i++) U.setXY(i, (q[0] + 0.5 + U.getX(i) * (q[2] - 1)) / SHEET.w, 1 - (q[1] + 0.5 + (1 - U.getY(i)) * (q[3] - 1)) / SHEET.h); return p;
    });
    return put(g, geo, pmat(), x, y, z, rx, ry, rz);
  }
  const hold = (g, h) => { g.userData.hold = h; };

  // ================================================================ CASES
  // A LEATHER BRIEFCASE: two shells and the welt between them, stitched panels, patched corners, two locks either side of a
  // hinged handle, brass feet. opts { hex }
  build("briefcase", function (g, C, name, row, o) {
    const hex = o && o.hex != null ? o.hex : 0x4a2c1a, L = 0.44, H = 0.325, T = 0.112, F = 0.008, y = F + H / 2, top = F + H;
    const lea = S(hex), dark = S(dk(hex, 0.6)), panel = S(lt(hex, 0.06)), thread = S(lt(hex, 0.40)), brass = S(0xc2a060), brassD = S(0x8d7038), ink = S(0x1c1612);
    soft(g, lea, T * 0.60, H, L, 0.017, -T * 0.20, y, 0); soft(g, lea, T * 0.42, H, L, 0.015, T * 0.29, y, 0); soft(g, dark, 0.008, H + 0.004, L + 0.004, 0.0035, T * 0.09, y, 0);
    for (const s of [-1, 1]) {
      bx(g, panel, 0.003, H - 0.082, L - 0.082, s * (T / 2 + 0.0004), y, 0); stitch(g, thread, s * (T / 2 + 0.0018), y, 0, H - 0.094, L - 0.094);
      for (const q of [-1, 1]) for (const z of [-1, 1]) { corner(g, dark, 0.038, 0.0165, s * (T / 2 + 0.0012), y + q * (H / 2 + 0.0012), z * (L / 2 + 0.0012), s, q, z); cy(g, brass, 0.006, 0.007, 0.010, s * T * 0.32, 0.005, z * L * 0.41, 0, 0, 0, 8); }
      const z = s * 0.142; bx(g, brass, 0.040, 0.0035, 0.044, T * 0.09, top + 0.0015, z); bx(g, brassD, 0.018, 0.0060, 0.020, T * 0.09 - 0.008, top + 0.004, z); bx(g, ink, 0.009, 0.0050, 0.017, T * 0.09 + 0.011, top + 0.0035, z); cy(g, brass, 0.0036, 0.0036, 0.004, T * 0.09 - 0.008, top + 0.008, z, 0, 0, 0, 6);
      bx(g, brass, 0.028, 0.005, 0.022, 0, top + 0.002, s * 0.064); cy(g, brassD, 0.0045, 0.0045, 0.026, 0, top + 0.008, s * 0.064, 0, 0, LZ, 6);
    }
    const h = top + 0.0435; tb(g, dark, "brief", [[0, top + 0.006, -0.064], [0, top + 0.026, -0.063], [0, h - 0.004, -0.046], [0, h, -0.022], [0, h, 0.022], [0, h - 0.004, 0.046], [0, top + 0.026, 0.063], [0, top + 0.006, 0.064]], 0.0105, 16);
    hold(g, { kg: 4.5, how: "hang", grip: [0, h, 0], r: 0.0105, up: [0, 1, 0], long: [0, 0, 1], box: [T, H, L], plain: 1 });
  });
  /* A HARD CASE, lying on its back: the ribbed waterproof kind (or, `metal`, the aluminium attache with its bright bands). The
     latches and the handle are on +X, which is its top when it is carried. opts { shell, metal, open: true | radians,
     inside: "foam" | "bare" | a function that puts things in it, part: "base" | "lid" (a lid that is to swing: hinge at
     userData.hinge), W, L, HB, HL } */
  function hardcase(g, o) {
    o = o || {}; const metal = !!o.metal, hex = o.shell != null ? o.shell : metal ? 0x8b9299 : 0x26292d, W = o.W || 0.36, L = o.L || 0.52, HB = o.HB || 0.128, HL = o.HL || 0.058, F = 0.007, r = metal ? 0.012 : 0.020, top = F + HB;
    const shell = S(hex), dark = S(dk(hex, 0.58)), rib = S(metal ? lt(hex, 0.16) : lt(hex, 0.05)), steel = S(metal ? 0xb9bec4 : 0x565c64), rub = S(0x141518), foam = S(0x3b3e43), cut = S(0x111214), open = o.open === true ? 1.95 : +o.open || 0, hollow = !!open || o.part === "base", ribs = metal ? [-0.36, -0.12, 0.12, 0.36] : [-0.34, -0.17, 0, 0.17, 0.34];
    if (o.part !== "lid") {
      for (const fx of [-1, 1]) for (const fz of [-1, 1]) bx(g, rub, 0.04, F + 0.004, 0.04, fx * (W / 2 - 0.05), F / 2 + 0.002, fz * (L / 2 - 0.06));
      const deep = hollow ? 0.052 : 0; soft(g, shell, W, HB - deep, L, r, 0, F + (HB - deep) / 2, 0);
      if (hollow) {                                                        // four walls round what is in it
        const t = 0.012, y = top - deep / 2 - 0.004, h = deep + 0.008; for (const s of [-1, 1]) { bx(g, shell, t, h, L - 2 * r, s * (W / 2 - t / 2), y, 0); bx(g, shell, W - 2 * r, h, t, 0, y, s * (L / 2 - t / 2)); for (const q of [-1, 1]) cy(g, shell, r, r, h, s * (W / 2 - r), y, q * (L / 2 - r), 0, 0, 0, 10); }
        const x0 = -W / 2 + t, x1 = W / 2 - t, z0 = -L / 2 + t, z1 = L / 2 - t, fy = top - 0.008; bx(g, cut, x1 - x0, 0.004, z1 - z0, 0, top - deep + 0.002, 0);
        if (typeof o.inside === "function") o.inside(g, { x0, x1, z0, z1, y0: top - deep + 0.004, y1: fy });
        else if (o.inside !== "bare") {
          const holes = [[-0.125, 0.012, -0.200, -0.010], [-0.125, -0.050, -0.010, 0.060], [0.042, 0.125, -0.060, 0.080], [-0.110, 0.110, 0.110, 0.185]].map((q) => [q[0] * W / 0.36, q[1] * W / 0.36, q[2] * L / 0.52, q[3] * L / 0.52]), Z = [z0, z1].concat(...holes.map((q) => [q[2], q[3]])).sort((a, b) => a - b);
          for (let i = 0; i + 1 < Z.length; i++) { const a = Z[i], b = Z[i + 1]; if (b - a < 0.002) continue; const H = holes.filter((q) => q[2] < b - 1e-6 && q[3] > a + 1e-6).sort((p, q) => p[0] - q[0]); let x = x0; for (const q of H.concat([[x1, x1]])) { if (q[0] - x > 0.002) bx(g, foam, q[0] - x, deep - 0.010, b - a, (q[0] + x) / 2, fy - (deep - 0.010) / 2, (a + b) / 2); x = Math.max(x, q[1]); } }
        }
      }
      soft(g, dark, W + 0.010, 0.011, L + 0.010, 0.005, 0, top - 0.007, 0);
      if (hollow) { /* (the flange is a rim, not a floor) */ g.remove(g.children[g.children.length - 1]); for (const s of [-1, 1]) { bx(g, dark, 0.008, 0.011, L + 0.004, s * (W / 2 + 0.001), top - 0.007, 0); bx(g, dark, W + 0.004, 0.011, 0.008, 0, top - 0.007, s * (L / 2 + 0.001)); } }
      for (const z of ribs) for (const s of [-1, 1]) bx(g, rib, 0.007, HB - 0.036, metal ? 0.016 : 0.030, s * (W / 2 + 0.0015), F + HB / 2 - 0.004, z * L);
      for (const s of [-1, 1]) {
        const z = s * L * 0.285; soft(g, steel, 0.014, 0.058, 0.050, 0.004, W / 2 + 0.009, top - 0.012, z); bx(g, rub, 0.004, 0.018, 0.034, W / 2 + 0.0165, top - 0.024, z); cy(g, dark, 0.005, 0.005, 0.052, W / 2 + 0.010, top - 0.036, z, LZ, 0, 0, 6);
        bx(g, dark, 0.030, 0.034, 0.016, W / 2 + 0.012, F + HB * 0.5, s * 0.074); cy(g, dark, 0.009, 0.009, 0.026, -W / 2 - 0.004, top - 0.006, s * L * 0.3, LZ, 0, 0, 8);
        if (metal) for (const q of [-1, 1]) corner(g, steel, 0.030, r, s * (W / 2 + 0.0015), F - 0.0015, q * (L / 2 + 0.0015), s, -1, q);
      }
      tb(g, rub, "hard" + W, [[W / 2 + 0.010, F + HB * 0.5, -0.074], [W / 2 + 0.034, F + HB * 0.5, -0.070], [W / 2 + 0.0445, F + HB * 0.5, -0.050], [W / 2 + 0.046, F + HB * 0.5, 0], [W / 2 + 0.0445, F + HB * 0.5, 0.050], [W / 2 + 0.034, F + HB * 0.5, 0.070], [W / 2 + 0.010, F + HB * 0.5, 0.074]], 0.0115, 14);
    }
    if (o.part !== "base") {
      const lid = new THREE.Group(), lone = o.part === "lid"; lid.position.set(-W / 2, top, 0); if (!lone) g.add(lid); else { lid.position.set(0, 0, 0); g.add(lid); } lid.rotation.z = lone ? 0 : open;
      soft(lid, shell, W, HL, L, r, W / 2, HL / 2, 0); for (const z of ribs) { bx(lid, rib, W - 0.05, 0.007, metal ? 0.016 : 0.030, W / 2, HL + 0.0012, z * L); for (const s of [-1, 1]) bx(lid, rib, 0.007, HL - 0.026, metal ? 0.016 : 0.030, W / 2 + s * (W / 2 + 0.0012), HL / 2 + 0.002, z * L); }
      if (metal) for (const s of [-1, 1]) for (const q of [-1, 1]) corner(lid, steel, 0.030, r, W / 2 + s * (W / 2 + 0.0015), HL + 0.0015, q * (L / 2 + 0.0015), s, 1, q);
      if (hollow || lone) { bx(lid, foam, W - 0.024, 0.006, L - 0.024, W / 2, -0.002, 0); const nx = 5, nz = 7, e = G("egg", () => { const q = new THREE.CylinderGeometry(0.004, 0.030, 0.014, 4, 1, true); q.rotateY(Math.PI / 4); q.rotateX(Math.PI); return q; }); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) put(lid, e, foam, 0.034 + (W - 0.068) * i / (nx - 1), -0.011, -L / 2 + 0.040 + (L - 0.080) * j / (nz - 1)); }
    }
    g.userData.hinge = [-W / 2, top, 0];
    hold(g, { kg: o.kg || 7, how: "hang", grip: [W / 2 + 0.046, F + HB * 0.5, 0], r: 0.0115, up: [1, 0, 0], long: [0, 0, 1], box: [W, F + HB + HL, L] });
  }
  build("stashcase", (g, C, name, row, o) => hardcase(g, o));
  // A ROLLING SUITCASE: a ribbed shell zipped round the middle, four pairs of wheels, a handle on the top and one on the side,
  // and the pull that slides out of its back (opts.up). opts { hex, h: 0.55 | 0.72, up }
  build("suitcase", function (g, C, name, row, o) {
    o = o || {}; const big = (o.h || 0.55) > 0.62, H = big ? 0.66 : 0.49, W = big ? 0.46 : 0.365, D = big ? 0.285 : 0.225, F = 0.058, hex = o.hex != null ? o.hex : 0x2f3d4e, y = F + H / 2, top = F + H, r = 0.042;
    const shell = S(hex), rib = S(lt(hex, 0.09)), dark = S(dk(hex, 0.45)), rub = S(0x17181b), alu = S(0xb4b9bf);
    put(g, gSoft(D, H, W, r, 2), shell, 0, y, 0); put(g, K.gRRect(H + 0.003, W + 0.003, r, 0.011), dark, 0.0055, y, 0, 0, 0, LZ);
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) bx(g, rib, 0.010, H - 2 * r + 0.004, 0.024, s * (D / 2 - 0.0020), y, i * W * 0.165);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (D / 2 - 0.040), z = sz * (W / 2 - 0.045); cy(g, rub, 0.021, 0.026, 0.024, x, F - 0.004, z, 0, 0, 0, 10); for (const q of [-1, 1]) { cy(g, rub, 0.0235, 0.0235, 0.011, x + sx * 0.007, 0.0235, z + q * 0.0095, LZ, 0, 0, 12); cy(g, dark, 0.012, 0.012, 0.0125, x + sx * 0.007, 0.0235, z + q * 0.0095, LZ, 0, 0, 8); } }
    const hx = D * 0.06; for (const s of [-1, 1]) bx(g, rub, 0.030, 0.012, 0.028, hx, top + 0.002, s * 0.066); tb(g, rub, "suit", [[hx, top + 0.002, -0.066], [hx, top + 0.026, -0.062], [hx, top + 0.038, -0.040], [hx, top + 0.040, 0], [hx, top + 0.038, 0.040], [hx, top + 0.026, 0.062], [hx, top + 0.002, 0.066]], 0.0095, 12);
    tb(g, rub, "suitside" + W, [[hx, y - 0.070, W / 2], [hx, y - 0.062, W / 2 + 0.018], [hx, y, W / 2 + 0.024], [hx, y + 0.062, W / 2 + 0.018], [hx, y + 0.070, W / 2]], 0.0085, 8);
    const px = -D / 2 + 0.030, up = o.up ? (big ? 0.36 : 0.44) : 0.004; soft(g, rub, 0.034, 0.010, 0.170, 0.004, px, top + 0.001, 0); if (o.up) for (const s of [-1, 1]) cy(g, alu, 0.0068, 0.0068, up, px, top + up / 2, s * 0.062, 0, 0, 0, 8); soft(g, rub, 0.030, 0.026, 0.152, 0.010, px, top + up + 0.010, 0); if (o.up) bx(g, alu, 0.012, 0.004, 0.018, px, top + up + 0.0235, 0);
    bx(g, alu, 0.004, 0.030, 0.022, D / 2 + 0.002, y + H * 0.30, W * 0.33); bx(g, S(0xd8c9a0), 0.002, 0.040, 0.070, hx, top - 0.030, W / 2 + 0.012, 0.25, 0, 0);
    if (o.up) hold(g, { kg: big ? 20 : 11, how: "pull", grip: [px, top + up + 0.010, 0], r: 0.013, up: [0, 1, 0], long: [0, 0, 1], box: [D, top, W], wheel: [-D / 2 + 0.040, 0, 0] });
    else hold(g, { kg: big ? 20 : 11, how: "hang", grip: [hx, top + 0.040, 0], r: 0.0095, up: [0, 1, 0], long: [0, 0, 1], box: [D, top, W], plain: 1 });
  });

  // ================================================================ SOFT BAGS
  /* A HOLDALL. One body of canvas along Z that is as full as what is in it: full it is a barrel, empty its top falls in
     between the two bands of webbing. The bands go right round and become the handles: together in one fist (`up`), or fallen
     open at its sides. opts { hex, trim, fill 0..1, up, L, W, H, e (how square), bare, face(g, rings) }
     `sling`: on somebody, by a strap from the ring at each end (the strap is drawn round him, entities/wornkit.js); no handles, no end loops */
  function holdall(g, o) {
    const fill = o.fill == null ? 0.8 : clamp(o.fill, 0, 1), up = !!o.up, L = o.L || 0.60, W = o.W || 0.30, H0 = o.H || 0.285, H = H0 * (0.60 + 0.40 * fill), hex = o.hex != null ? o.hex : 0x2c3646, trim = o.trim != null ? o.trim : 0x17191d, e = o.e || 2.7, bz = o.bz || L * 0.19, bare = !!o.bare;
    const Z = [-1, -0.985, -0.93, -0.80, -0.62, -0.38, -0.19, 0, 0.19, 0.38, 0.62, 0.80, 0.93, 0.985, 1], sagK = 1 - fill, R = Z.map(function (t) {
      const a = Math.abs(t), k = a > 0.99 ? 0.80 : a > 0.98 ? 0.93 : a > 0.92 ? 0.985 : 1, band = Math.exp(-Math.pow((a * L / 2 - bz) / 0.055, 2)), dip = sagK * 0.075 * (1 - band) * (1 - a * a * 0.6), belly = up ? 0.022 * (1 - t * t) * (0.5 + fill) : 0;
      const yt = H * (1 - (1 - k) * 0.8) - dip + (up ? band * 0.012 : 0), yb = (1 - k) * H * 0.55 - belly, w = W / 2 * k * (1 + 0.07 * fill * (1 - a * a) + sagK * 0.05) * (up ? 1 - 0.05 * band : 1);
      return { c: [0, (yt + yb) / 2, t * L / 2], a: [w, 0, 0], b: [0, (yt - yb) / 2, 0], e: e, f: up ? e : e + 2.2 };
    });
    const under = dk(hex, 0.62), seam = dk(hex, 0.45), am = 0.0030 + 0.0085 * sagK;
    put(g, gLoft("hold" + [L, W, H, e, fill, up, hex, trim, bz], R, 18, {
      move(p, i, a) { const q = Math.abs(p[2]) / (L / 2); if (q > 0.97) return; const k = wave(p[2] * 34, a * 3.2, 1.3) * am * (1 - 0.5 * q); p[0] += Math.cos(a) * k; p[1] += Math.sin(a) * k * (Math.sin(a) > 0 ? 1 : 0.35); },
      paint(p, i, a) { const q = Math.abs(p[2]) / (L / 2); if (q > 0.975 && q < 0.99) return seam; const w = wave(p[2] * 34, a * 3.2, 1.3), base = Math.sin(a) < -0.62 ? under : hex; return w < -0.35 ? dk(base, 0.86) : w > 0.45 ? lt(base, 0.05) : base; },
    }), vc(), 0, 0, 0);
    const web = S(trim), webL = S(lt(trim, 0.10)), steel = S(0x9aa0a8), at = (z) => ringAt(R, 2, z), sew = (m, name, z, a0, a1, w, t, off) => { const q = at(z), P = []; for (let i = 0; i <= 5; i++) P.push(onRing(q, mix(a0, a1, i / 5), (off || 0) + am + 0.002)); P.forEach((p) => { p[2] = z; }); return strap(g, m, key + name, P, w, t, (i, p) => [p[0] / q.a[0], (p[1] - q.c[1]) / q.b[1] * 0.7, 0]); };
    const gy = H + (o.rise || 0.125), key = "hd" + [L, W, H, e, fill, up, bz];
    for (const s of [-1, 1]) {
      const q = at(s * bz), pts = []; for (let i = 0; i <= 12; i++) pts.push(onRing(q, (-0.30 - i / 12 * 0.40 * 2 + 0.05) * Math.PI + 0.55 * Math.PI, 0.003 + am * 0.7)); strap(g, web, key + "b" + s, pts, 0.036, 0.0035, (i, p) => [p[0] / q.a[0], (p[1] - q.c[1]) / q.b[1], 0]);
      if (o.sling) continue;
      for (const z of [-1, 1]) { const m = onRing(q, 0.20 * Math.PI, 0.004); if (z === 1) bx(g, webL, 0.004, 0.034, 0.036, s * m[0], m[1] - 0.010, s * bz, 0, 0, 0); }
      const A = onRing(at(-bz), s > 0 ? 0.13 * Math.PI : 0.87 * Math.PI, 0.005), B = [A[0], A[1], bz];
      const h = up ? smooth([A, [mix(A[0], s * 0.02, 0.45), mix(A[1], gy, 0.42), -bz * 0.86], [s * 0.012, gy - 0.026, -bz * 0.58], [s * 0.006, gy, -bz * 0.26], [s * 0.006, gy, bz * 0.26], [s * 0.012, gy - 0.026, bz * 0.58], [mix(B[0], s * 0.02, 0.45), mix(B[1], gy, 0.42), bz * 0.86], B], 18)
        : smooth([A, [A[0] * 1.02 + s * 0.012, A[1] + 0.026, -bz * 0.92], [A[0] + s * 0.034, A[1] + 0.012, -bz * 0.50], [A[0] + s * 0.040, A[1] - 0.030, 0], [A[0] + s * 0.034, A[1] + 0.012, bz * 0.50], [A[0] * 1.02 + s * 0.012, A[1] + 0.026, bz * 0.92], B], 16);
      strap(g, web, key + "h" + s, h, 0.030, 0.0042, up ? [s, 0.16, 0] : [s, 0.7, 0]);
    }
    if (up) { cy(g, S(dk(trim, 0.8)), 0.0155, 0.0155, 0.112, 0, gy, 0, LZ, 0, 0, 10); bx(g, webL, 0.012, 0.0315, 0.020, 0.006, gy, 0); }
    // the zip along the top of it, open a finger at one end, and its puller
    const zip = []; for (let i = 0; i <= 14; i++) { const z = (-0.40 + 0.80 * i / 14) * L, q = at(z); zip.push([0, q.c[1] + q.b[1] + 0.0025 + wave(z * 34, Math.PI / 2 * 3.2, 1.3) * am, z]); } strap(g, S(0x101114), key + "z", zip, 0.026, 0.002, [0, 1, 0]); strap(g, S(0x6d7278), key + "t", zip.map((p) => [p[0], p[1] + 0.0014, p[2]]), 0.0055, 0.0016, [0, 1, 0]);
    const zp = zip[zip.length - 1]; bx(g, steel, 0.009, 0.006, 0.015, zp[0], zp[1] + 0.003, zp[2]); bx(g, steel, 0.006, 0.002, 0.026, zp[0] + 0.004, zp[1] + 0.005, zp[2] + 0.018, 0.3, 0.3, 0);
    for (const s of [-1, 1]) {                                          // the ends: a loop to grab, a ring for the shoulder strap
      const q = R[s < 0 ? 1 : Z.length - 2], cyy = q.c[1], zz = s * (L / 2 + 0.002); if (!o.sling) strap(g, web, key + "e" + s, smooth([[-0.052, cyy, zz], [-0.030, cyy + 0.004, zz + s * 0.020], [0.030, cyy + 0.004, zz + s * 0.020], [0.052, cyy, zz]], 8), 0.024, 0.0035, [0, 0, s]);
      const yy = q.c[1] + q.b[1] * 0.86; K.to(g, steel, 0.013, 0.0026, 0, yy, zz + s * 0.010, 0, 0, 0); bx(g, web, 0.022, 0.026, 0.004, 0, yy - 0.014, zz + s * 0.002);
      if (!bare && !up && !o.sling && s > 0) { const w = W / 2; strap(g, web, key + "s", smooth([[0, yy, -zz], [w * 0.7, H * 0.86, -L * 0.40], [w + 0.03, H * 0.50, -L * 0.28], [w + 0.055, 0.012, -L * 0.10], [w + 0.085, 0.004, L * 0.06], [w + 0.040, 0.030, L * 0.26], [w * 0.8, H * 0.80, L * 0.40], [0, yy, zz]], 22), 0.034, 0.0035, [0.35, 1, 0]); }
    }
    if (o.face) o.face(sew);
    hold(g, { kg: o.kg != null ? o.kg : Math.round(3 + 11 * fill), how: "hang", grip: [0, gy, 0], r: 0.0155, up: [0, 1, 0], long: [0, 0, 1], box: [W * 1.04, H, L], soft: 1, rings: L, ring: [ringAt(R, 2, L / 2 - 0.006).c[1] + ringAt(R, 2, L / 2 - 0.006).b[1] * 0.86, L / 2 + 0.012], plain: 1 });
  }
  build("duffel", function (g, C, name, row, o) {
    const p = Object.assign({}, o), hex = p.hex != null ? p.hex : 0x2c3646; p.hex = hex;
    if (!p.face) p.face = function (sew) { sew(S(lt(hex, 0.05)), "pk", 0, 0.12 * Math.PI, -0.16 * Math.PI, 0.150, 0.007); sew(S(0x101114), "pz", 0, 0.105 * Math.PI, 0.085 * Math.PI, 0.128, 0.0025, 0.0045); };
    holdall(g, p);
  });
  // A MEDIC'S BAG: the same holdall, squared up, red, a white cross on it and a band that shines
  build("medbag", function (g, C, name, row, o) {
    const p = Object.assign({ hex: 0xc4311f, trim: 0x2a2c30, L: 0.46, W: 0.25, H: 0.27, e: 4.6, fill: 0.95, bz: 0.085, kg: 7 }, o || {});
    p.face = function (sew) {
      const w = S(0xf2f3f0), bright = S(0xdfe6e2), P = Math.PI; for (const s of [-1, 1]) { const A = (v) => s > 0 ? v * P : P - v * P; sew(S(dk(p.hex, 0.72)), "pk" + s, 0, A(0.13), A(-0.15), 0.128, 0.006); sew(w, "cv" + s, 0, A(0.095), A(-0.095), 0.030, 0.003, 0.0045); sew(w, "ch" + s, 0, A(0.032), A(-0.032), 0.090, 0.003, 0.0045); for (const z of [-0.337 * p.L, 0.337 * p.L]) sew(bright, "rf" + s + z, z, A(-0.12), A(-0.17), 0.080, 0.002); }
    };
    holdall(g, p);
  });
  /* A TOOL BAG: stiff canvas with its mouth held open by a steel bar that is also the handle, pockets round the outside, and
     what a man works with standing up out of it */
  build("toolbag", function (g, C, name, row, o) {
    const hex = o && o.hex != null ? o.hex : 0x8a6a3c, L = 0.42, W = 0.215, H = 0.235, dark = dk(hex, 0.5), lea = S(0x4b2f1c), steel = S(0x9aa1a9), iron = S(0x3c4148);
    const R = [0, 0.03, 0.30, 0.68, 1].map((t, i) => ({ c: [0, t * H, 0], a: [W / 2 * [0.96, 1, 1.04, 1.02, 0.94][i], 0, 0], b: [0, 0, L / 2 * [0.97, 1, 1.02, 1, 0.98][i]], e: 7 })), P = { move(p, i, a) { if (i > 0 && i < 4) { const k = wave(p[1] * 30, a * 4, 2.2) * 0.0035; p[0] += Math.cos(a) * k; p[2] += Math.sin(a) * k; } }, paint(p, i) { return i < 2 ? dark : i === 4 ? dk(hex, 0.7) : wave(p[1] * 30, p[2] * 20, 1) < -0.3 ? dk(hex, 0.88) : hex; }, open: "top" };
    put(g, gLoft("tool" + hex, R, 24, P), vc(), 0, 0, 0); bx(g, S(0x17150f), W * 0.90, 0.004, L * 0.92, 0, H * 0.86, 0);
    for (const s of [-1, 1]) {
      bx(g, lea, 0.006, 0.030, L * 0.88, s * W * 0.474, H - 0.012, 0); for (const z of [-0.13, 0, 0.13]) { soft(g, S(lt(hex, 0.05)), 0.020, H * 0.50, 0.105, 0.007, s * (W / 2 + 0.008), H * 0.32, z); bx(g, lea, 0.004, 0.012, 0.100, s * (W / 2 + 0.018), H * 0.55, z); }
      bx(g, steel, 0.006, 0.030, 0.014, 0, H + 0.004, s * (L / 2 - 0.006)); cy(g, steel, 0.0048, 0.0048, 0.108, 0, H + 0.060, s * (L / 2 - 0.022), s * -0.28, 0, 0, 8);
      bx(g, lea, 0.045, H * 0.8, 0.004, 0, H * 0.45, s * (L / 2 + 0.010));
    }
    const gy = H + 0.112; cy(g, steel, 0.0048, 0.0048, L * 0.835, 0, gy, 0, LZ, 0, 0, 8); cy(g, lea, 0.0125, 0.0125, 0.125, 0, gy, 0, LZ, 0, 0, 10);
    // a hammer, a wrench, two screwdrivers, a saw's grip, a roll of tape
    cy(g, S(0xb98a52), 0.0125, 0.014, 0.200, 0.045, H + 0.010, -0.120, 0.22, 0, -0.16, 8); cy(g, iron, 0.0135, 0.0135, 0.082, 0.058, H + 0.105, -0.099, 0, 0, LZ, 8); bx(g, iron, 0.030, 0.012, 0.022, 0.012, H + 0.108, -0.099, 0, 0, 0.25);
    bx(g, steel, 0.010, 0.170, 0.024, -0.050, H - 0.012, -0.055, -0.16, 0, 0.12); K.to(g, steel, 0.017, 0.006, -0.061, H + 0.080, -0.069, 0, LZ, 0);
    for (const [x, z, c] of [[0.030, 0.050, 0xc8322b], [0.056, 0.085, 0xe0a826]]) { cy(g, S(c), 0.012, 0.0135, 0.075, x, H + 0.018, z, 0.10, 0, -0.10, 6); cy(g, steel, 0.0035, 0.0035, 0.09, x - 0.006, H - 0.055, z - 0.007, 0.10, 0, -0.10, 5); }
    soft(g, S(0xc8322b), 0.022, 0.075, 0.115, 0.009, -0.030, H + 0.004, 0.105, 0.20, 0, 0); K.to(g, S(0x9aa1a9), 0.034, 0.013, 0.040, H - 0.016, 0.150, 0, LZ, 0);
    hold(g, { kg: 11, how: "hang", grip: [0, gy, 0], r: 0.0125, up: [0, 1, 0], long: [0, 0, 1], box: [W + 0.03, H, L], plain: 1 });
  });
  /* A BACKPACK standing on its foot, what it carries behind it at +X, the side that goes to the back at -X. Full it stands;
     half empty it slumps on itself. Its padded straps are its own here; on somebody they are drawn round his shoulders
     (`bare`: entities/wornkit.js). opts { hex, trim, fill, bare, small } */
  function packRings(o) {
    const f = o.fill == null ? 0.85 : clamp(o.fill, 0, 1), k = o.small ? 0.78 : 1, T = [0, 0.012, 0.07, 0.22, 0.42, 0.60, 0.76, 0.88, 0.955, 0.992, 1], w = [0.108, 0.126, 0.142, 0.150, 0.150, 0.147, 0.140, 0.126, 0.098, 0.052, 0.012], d = [0.068, 0.084, 0.102, 0.112, 0.112, 0.106, 0.096, 0.080, 0.056, 0.026, 0.006], H = 0.475 * k * (0.82 + 0.18 * f);
    return T.map(function (t, i) { const dd = d[i] * k * (0.66 + 0.34 * f + (t < 0.35 ? (1 - f) * 0.20 : 0)), lean = (1 - f) * 0.05 * t * t; return { c: [dd * 0.5 - 0.045 * k + lean, t * H, 0], a: [0, 0, w[i] * k], b: [dd * 0.92, 0, 0], e: 2.7, f: 5.5, H }; });
  }
  function pack(g, o) {
    o = o || {}; const hex = o.hex != null ? o.hex : 0x35506b, trim = o.trim != null ? o.trim : dk(hex, 0.45), f = o.fill == null ? 0.85 : clamp(o.fill, 0, 1), k = o.small ? 0.78 : 1, R = packRings(o), H = R[0].H, back = dk(hex, 0.5), key = "pack" + [hex, trim, f, k], am = 0.0025 + 0.008 * (1 - f);
    const web = S(trim), pad = S(dk(hex, 0.55)), zipM = S(0x101114), steel = S(0x9aa0a8), front = (y) => { let i = 0; while (i + 2 < R.length && R[i + 1].c[1] < y) i++; const q = clamp((y - R[i].c[1]) / ((R[i + 1].c[1] - R[i].c[1]) || 1), 0, 1); return mix(R[i].c[0] + R[i].b[0], R[i + 1].c[0] + R[i + 1].b[0], q); }, side = (y) => { let i = 0; while (i + 2 < R.length && R[i + 1].c[1] < y) i++; const q = clamp((y - R[i].c[1]) / ((R[i + 1].c[1] - R[i].c[1]) || 1), 0, 1); return mix(R[i].a[2], R[i + 1].a[2], q); };
    put(g, gLoft(key, R, 20, { move(p, i, a) { if (i < 2 || i > 8 || Math.sin(a) < -0.3) return; const q = wave(p[1] * 26, a * 2.6, 0.6) * am; p[0] += Math.sin(a) * q; p[2] += Math.cos(a) * q; }, paint(p, i, a) { if (Math.sin(a) < -0.72) return back; if (i < 2) return trim; const q = wave(p[1] * 26, a * 2.6, 0.6); return q < -0.35 ? dk(hex, 0.88) : q > 0.5 ? lt(hex, 0.05) : hex; } }), vc(), 0, 0, 0);
    // the pocket on the front of it, and the smaller one over it
    for (const [y0, y1, w, d, n] of [[0.030, 0.205, 0.116, 0.044, 0], [0.225, 0.320, 0.096, 0.020, 1]]) {
      const hh = (y1 - y0) * k * (0.82 + 0.18 * f), Q = [0, 0.05, 0.22, 0.62, 0.88, 0.97, 1].map((t, i) => { const y = y0 * k * (0.82 + 0.18 * f) + t * hh, b = [0.10, 0.62, 1, 0.98, 0.66, 0.30, 0.05][i]; return { c: [front(y) - 0.010, y, 0], a: [0, 0, w * k * [0.86, 0.95, 1, 1, 0.95, 0.86, 0.72][i]], b: [d * k * b * (0.7 + 0.3 * f) + 0.010, 0, 0], e: 3.2, f: 3.2 }; });
      put(g, gLoft(key + "p" + n, Q, 14, { paint(p, i) { return i > 4 ? dk(hex, 0.7) : n ? lt(hex, 0.05) : hex; }, move(p, i, a) { if (i > 1 && i < 5 && Math.sin(a) > 0.2) p[0] += wave(p[1] * 30, a * 3, 2) * am * 0.8; } }), vc(), 0, 0, 0);
      const zy = Q[4].c[1], zx = Q[4].c[0] + Q[4].b[0] + 0.001; strap(g, zipM, key + "pz" + n, smooth([[zx - 0.020, zy - 0.020, -w * k * 0.93], [zx - 0.002, zy, -w * k * 0.72], [zx, zy + 0.002, 0], [zx - 0.002, zy, w * k * 0.72], [zx - 0.020, zy - 0.020, w * k * 0.93]], 12), 0.010, 0.0022, [1, 0.35, 0]); bx(g, steel, 0.0025, 0.022, 0.006, zx + 0.002, zy - 0.012, w * k * 0.60);
    }
    // the long zip over the top of it, round to the sides
    const arch = [], up = [0.56, 0.68, 0.79, 0.87, 0.93, 0.972]; for (const sd of [0, 1]) for (const t of sd ? up.slice().reverse() : up) arch.push(onRing(ringAt(R, 1, t * H), sd ? 0.86 * Math.PI : 0.14 * Math.PI, 0.002 + am * 0.6)); const top = R[9]; arch.splice(6, 0, [top.c[0] + 0.012, H * 0.998, top.a[2] * 0.62], [top.c[0] + 0.014, H * 1.004, 0], [top.c[0] + 0.012, H * 0.998, -top.a[2] * 0.62]);
    strap(g, zipM, key + "arch", smooth(arch, 20), 0.012, 0.0024, (i, p) => { const q = ringAt(R, 1, Math.min(p[1], H * 0.97)); return [0.30 + (p[0] - q.c[0]) / 0.08, p[1] > H * 0.93 ? 1.6 : 0.25, p[2] / (q.a[2] || 1)]; });
    for (const s of [-1, 1]) {
      // a stretch pocket at each side (a bottle in one), a strap that pulls the bag together above it
      const y1 = 0.165 * k, bot = s > 0, z = s * (side(0.09 * k) + (bot ? 0.014 : 0.004)); soft(g, S(dk(hex, 0.72)), 0.092 * k, y1, bot ? 0.074 : 0.030, bot ? 0.026 : 0.012, 0.006, y1 / 2 + 0.014, z); if (bot) { cy(g, S(0xaeb4bb), 0.029, 0.029, 0.190, 0.006, 0.128, z, 0, 0, 0, 12); cy(g, S(0x23262b), 0.020, 0.023, 0.030, 0.006, 0.236, z, 0, 0, 0, 10); }
      const q2 = ringAt(R, 1, H * 0.62), cp = []; for (let i = 0; i <= 6; i++) { const a = mix(0.34, -0.20, i / 6) * Math.PI; cp.push(onRing(q2, s > 0 ? a : Math.PI - a, 0.002 + am * 0.8)); } strap(g, web, key + "c" + s, cp, 0.018, 0.003, (i, p) => [(p[0] - q2.c[0]) / q2.b[0], 0, p[2] / q2.a[2]]); const bk = cp[2]; bx(g, S(0x1b1d21), 0.022, 0.024, 0.008, bk[0], bk[1], bk[2] + s * 0.002, 0, s * 0.5, 0);
      if (o.bare) continue;
      // the shoulder strap: padded from the top of the back half way down, webbing on to the foot
      const xb = R[7].c[0] - R[7].b[0], P = smooth([[xb + 0.004, H * 0.90, s * 0.045 * k], [xb - 0.040, H * 0.915, s * 0.052 * k], [xb - 0.078, H * 0.72, s * 0.068 * k], [xb - 0.074, H * 0.44, s * 0.088 * k], [xb - 0.040, H * 0.20, s * 0.112 * k], [xb + 0.006, 0.030, s * 0.118 * k]], 16), cut = Math.round(P.length * 0.66);
      strap(g, pad, key + "s" + s, P.slice(0, cut + 1), 0.060 * k, 0.013, [-1, 0.2, 0]); strap(g, web, key + "w" + s, P.slice(cut), 0.022, 0.003, [-1, 0.2, 0]); strap(g, web, key + "v" + s, P.slice(2, cut).map((p) => [p[0] - 0.0078, p[1], p[2]]), 0.022, 0.0025, [-1, 0.2, 0]); bx(g, S(0x1b1d21), 0.008, 0.024, 0.030, P[cut][0] - 0.002, P[cut][1], P[cut][2]);
    }
    // the loop it is picked up by
    const xb = R[7].c[0] - R[7].b[0] + 0.012, gy = H * 0.955 + 0.052; tb(g, web, "loop" + key, [[xb, H * 0.93, -0.044], [xb - 0.004, gy - 0.014, -0.040], [xb - 0.004, gy, -0.020], [xb - 0.004, gy, 0.020], [xb - 0.004, gy - 0.014, 0.040], [xb, H * 0.93, 0.044]], 0.0078, 12);
    bx(g, S(0xd9dde2), 0.003, 0.018, 0.044, front(H * 0.74) + 0.001, H * 0.745, 0, 0, 0, 0.22);
    hold(g, { kg: Math.round(2 + 7 * f), how: "hang", grip: [xb - 0.004, gy, 0], r: 0.0078, up: [0, 1, 0], long: [0, 0, 1], box: [0.22 * k, H, 0.31 * k], soft: 1, worn: "back" });
  }
  build("backpack", (g, C, name, row, o) => pack(g, o));

  /* A HANDBAG: stiff leather, a flap with a turn-lock, piping round its edges, two rolled handles that come together in the
     hand, a tag on a loop. opts { hex, up } (`up`: the handles as a hand holds them; `sling`: none, a ring at each end) */
  build("handbag", function (g, C, name, row, o) {
    o = o || {}; const hex = o.hex != null ? o.hex : 0x8a4f2a, W = 0.29, H = 0.215, D = 0.125, dark = dk(hex, 0.62), lea = S(dark), gold = S(0xd2ab4e), up = o.up !== false, am = 0.0016;
    const R = [0, 0.03, 0.10, 0.45, 0.80, 0.95, 1].map((t, i) => ({ c: [0, t * H, 0], a: [D / 2 * [0.90, 0.99, 1.02, 1.01, 0.90, 0.80, 0.66][i], 0, 0], b: [0, 0, W / 2 * [0.96, 1, 1.01, 0.99, 0.95, 0.92, 0.86][i]], e: 5.5 })), key = "hbag" + hex, face = (y) => { let i = 0; while (i + 2 < R.length && R[i + 1].c[1] < y) i++; return mix(R[i].a[0], R[i + 1].a[0], clamp((y - R[i].c[1]) / (R[i + 1].c[1] - R[i].c[1]), 0, 1)); };
    put(g, gLoft(key, R, 22, { move(p, i, a) { const k = wave(p[1] * 20, a * 3, 0.4) * am; p[0] += Math.cos(a) * k; }, paint(p, i, a) { return i < 2 ? dark : wave(p[1] * 20, a * 3, 0.4) < -0.4 ? dk(hex, 0.93) : hex; } }), vc(), 0, 0, 0);
    // the flap: over the top, down the front to the lock
    const F = [[-0.030, H + 0.003], [0.020, H + 0.004], [face(H * 0.93) + 0.002, H * 0.945], [face(H * 0.75) + 0.0045, H * 0.75], [face(H * 0.55) + 0.0055, H * 0.55]].map((p) => [p[0], p[1], 0]); strap(g, S(lt(hex, 0.04)), key + "f", F, W * 0.86, 0.0045, (i) => [[0, 1, 0], [0.2, 1, 0], [0.8, 0.6, 0], [1, 0.2, 0], [1, 0.1, 0]][i]);
    const fx = face(H * 0.55) + 0.0080; bx(g, lea, 0.003, 0.004, W * 0.86, fx, H * 0.552, 0); bx(g, gold, 0.004, 0.026, 0.034, fx + 0.001, H * 0.60, 0); cy(g, gold, 0.0062, 0.0062, 0.010, fx + 0.006, H * 0.60, 0, 0, 0, LZ, 10); for (const s of [-1, 1]) { tb(g, lea, key + "p" + s, R.slice(1, 6).map((r) => onRing(r, s > 0 ? 0.30 * Math.PI : -0.30 * Math.PI, 0.001)), 0.0024, 10); if (!o.sling) for (const x of [-1, 1]) cy(g, gold, 0.005, 0.006, 0.008, x * D * 0.34, 0.001, s * W * 0.40, 0, 0, 0, 8); else { K.to(g, gold, 0.011, 0.0022, 0, H * 0.90, s * (W * 0.46 + 0.010), 0, 0, 0); bx(g, lea, 0.020, 0.030, 0.004, 0, H * 0.84, s * W * 0.466); } }
    const gy = H + 0.128; if (!o.sling) for (const s of [-1, 1]) {
      const x0 = s * face(H * 0.86), z0 = 0.068; for (const q of [-1, 1]) { K.to(g, gold, 0.0095, 0.0022, x0 + s * 0.003, H * 0.895, q * z0, 0, LZ, 0); bx(g, lea, 0.004, 0.040, 0.020, x0 + s * 0.001, H * 0.83, q * z0); }
      tb(g, lea, key + "h" + s + up, up ? [[x0 + s * 0.003, H * 0.93, -z0], [x0 * 0.75, H + 0.055, -z0 * 0.96], [s * 0.012, gy - 0.020, -0.050], [s * 0.0055, gy, -0.022], [s * 0.0055, gy, 0.022], [s * 0.012, gy - 0.020, 0.050], [x0 * 0.75, H + 0.055, z0 * 0.96], [x0 + s * 0.003, H * 0.93, z0]] : [[x0 + s * 0.003, H * 0.93, -z0], [x0 + s * 0.022, H + 0.030, -z0 * 0.96], [x0 + s * 0.048, H * 0.92, -0.034], [x0 + s * 0.052, H * 0.84, 0], [x0 + s * 0.048, H * 0.92, 0.034], [x0 + s * 0.022, H + 0.030, z0 * 0.96], [x0 + s * 0.003, H * 0.93, z0]], 0.0056, 18);
    }
    bx(g, S(dk(hex, 0.8)), 0.003, 0.050, 0.026, face(H * 0.7) + 0.008, H * 0.76, 0.080, 0.12, 0, 0);
    hold(g, { kg: 1.8, how: "hang", grip: [0, gy, 0], r: 0.0105, up: [0, 1, 0], long: [0, 0, 1], box: [D, H, W], light: 1, ring: [H * 0.90, W * 0.46 + 0.010] });
  });

  /* A SATCHEL, leather, for letters and books: a deep flap over its front, held by two straps with a buckle each, a short
     handle on top, a ring at each end for the strap it hangs from. opts { hex, L, h, d } */
  build("satchel", function (g, C, name, row, o) {
    o = o || {}; const hex = o.hex != null ? o.hex : 0x7a5230, L = o.L || 0.33, H = o.h || 0.25, D = o.d || 0.095, dark = dk(hex, 0.62), lea = S(dark), brass = S(0xb9964a), am = 0.0030, key = "satchel" + [hex, L, H, D];
    const R = [0, 0.03, 0.14, 0.50, 0.86, 0.97, 1].map((t, i) => ({ c: [0, t * H, 0], a: [D / 2 * [0.84, 0.97, 1.05, 1.06, 0.94, 0.86, 0.74][i], 0, 0], b: [0, 0, L / 2 * [0.96, 0.99, 1.005, 1, 0.98, 0.96, 0.92][i]], e: 5 })), face = (y) => { let i = 0; while (i + 2 < R.length && R[i + 1].c[1] < y) i++; return mix(R[i].a[0], R[i + 1].a[0], clamp((y - R[i].c[1]) / (R[i + 1].c[1] - R[i].c[1]), 0, 1)); };
    put(g, gLoft(key, R, 20, { move(p, i, a) { if (!i || i > 4) return; const k = wave(p[1] * 22, a * 3, 1.9) * am; p[0] += Math.cos(a) * k; p[2] += Math.sin(a) * k * 0.6; }, paint(p, i, a) { return i < 2 ? dark : wave(p[1] * 22, a * 3, 1.9) < -0.35 ? dk(hex, 0.88) : dk(hex, 0.96); } }), vc(), 0, 0, 0);
    const F = [[-D * 0.44, H * 0.90], [-D * 0.36, H + 0.004], [0, H + 0.0075], [D * 0.36, H + 0.005], [face(H * 0.90) + 0.0055, H * 0.90], [face(H * 0.66) + 0.0050, H * 0.66], [face(H * 0.42) + 0.0045, H * 0.42], [face(H * 0.26) + 0.0050, H * 0.26]].map((p) => [p[0], p[1], 0]), N = [[-1, 0.5, 0], [-0.6, 1, 0], [0, 1, 0], [0.6, 1, 0], [1, 0.35, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]];
    strap(g, S(lt(hex, 0.05)), key + "f", F, L * 0.965, 0.0045, (i) => N[i]); bx(g, lea, 0.0052, 0.007, L * 0.968, F[7][0] + 0.0002, F[7][1] + 0.002, 0);
    for (const s of [-1, 1]) {
      bx(g, lea, 0.0050, H * 0.62, 0.006, F[6][0] + 0.0003, H * 0.58, s * L * 0.480);
      const z = s * L * 0.27, x = F[6][0] + 0.0036; strap(g, lea, key + "b" + s, [[F[4][0] + 0.0036, H * 0.86, z], [F[5][0] + 0.0036, H * 0.64, z], [x, H * 0.42, z], [F[7][0] + 0.0040, H * 0.27, z], [face(H * 0.14) + 0.0030, H * 0.15, z]], 0.026, 0.0030, [1, 0, 0]); K.to(g, brass, 0.0145, 0.0022, x + 0.0030, H * 0.36, z, 0, LZ, 0); bx(g, brass, 0.0030, 0.0030, 0.016, x + 0.0042, H * 0.36, z);
      K.to(g, brass, 0.0135, 0.0025, 0, H * 0.905, s * (L * 0.48 + 0.012), 0, 0, 0); bx(g, lea, 0.028, H * 0.42, 0.0042, 0, H * 0.70, s * L * 0.488);
    }
    const gy = H + 0.036; tb(g, lea, key + "g", [[0, H + 0.004, -0.060], [0, gy - 0.010, -0.052], [0, gy, -0.030], [0, gy, 0.030], [0, gy - 0.010, 0.052], [0, H + 0.004, 0.060]], 0.0062, 12);
    hold(g, { kg: 3.5, how: "hang", grip: [0, gy, 0], r: 0.0062, up: [0, 1, 0], long: [0, 0, 1], box: [D, H, L], soft: 1, ring: [H * 0.905, L * 0.48 + 0.012] });
  });

  // ================================================================ BOXES AND PAPER
  /* A CARDBOARD BOX: its sides bulge a little with what is in it, a corner or two is crushed, the tape runs over the seam and
     down the ends, there is a hole for each hand. opts { w (Z), d (X), h, seed, open, label, hex, kg } */
  build("cardbox", function (g, C, name, row, o) {
    o = o || {}; const w = o.w || 0.46, d = o.d || 0.34, h = o.h || 0.32, sd = o.seed || 1, hex = o.hex != null ? o.hex : 0xb4895a, rnd = (i) => { const q = Math.sin(i * 12.9898 + sd * 78.233) * 43758.5453; return q - Math.floor(q); }, crush = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => rnd(i) > 0.55 ? 0.006 + 0.010 * rnd(i + 9) : 0.001);
    const geo = G("cardbox" + [w, d, h, sd, hex, !!o.open], function () {
      const q = new THREE.BoxGeometry(d, h, w, 4, 4, 4), P = q.attributes.position, A = q.attributes.normal, col = new Float32Array(P.count * 3), wear = lt(hex, 0.16);
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) / (d / 2), y = P.getY(i) / (h / 2), z = P.getZ(i) / (w / 2), n = [A.getX(i), A.getY(i), A.getZ(i)], t = [Math.abs(n[0]) > 0.5 ? [y, z] : Math.abs(n[1]) > 0.5 ? [x, z] : [x, y]][0], fat = 0.0045 * (1 - t[0] * t[0]) * (1 - t[1] * t[1]) * (Math.abs(n[1]) > 0.5 ? (n[1] > 0 ? -0.6 : 0) : 1);
        let p = [P.getX(i) + n[0] * fat, P.getY(i) + n[1] * fat, P.getZ(i) + n[2] * fat];
        for (let c = 0; c < 8; c++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], near = Math.max(0, 1 - hyp(x - s[0], y - s[1], z - s[2]) / 0.62); if (near > 0) p = p.map((v, k) => v - s[k] * crush[c] * near); }
        P.setXYZ(i, p[0], p[1] + h / 2, p[2]);
        const edge = Math.max(Math.abs(x) + Math.abs(y), Math.abs(y) + Math.abs(z), Math.abs(x) + Math.abs(z)) > 1.95, low = y < -0.9 ? 0.86 : 1, c = lin(edge ? wear : dk(hex, low * (0.95 + 0.07 * rnd(i * 3))));
        col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      }
      q.setAttribute("color", new THREE.BufferAttribute(col, 3)); q.computeVertexNormals(); return q;
    });
    const tape = S(0xc9ab72), tapeD = S(0xa98a55), dark = S(0x2a1d10), side = S(dk(hex, 0.80)), top = h - 0.0022;
    if (!o.open) { put(g, geo, vc(), 0, 0, 0); bx(g, tape, 0.052, 0.0016, w * 1.002, 0, top + 0.0006, 0); bx(g, tapeD, 0.0022, 0.0018, w * 0.996, 0, top + 0.0012, 0); for (const s of [-1, 1]) bx(g, tape, 0.052, 0.078, 0.0018, 0, h - 0.038, s * (w / 2 + 0.0015), s * 0.02, 0, 0); }
    else {                                                                 // the four flaps turned out, what is in it to be seen
      const q = G("cardopen" + [w, d, h, sd, hex], () => { const a = geo.clone(), N = a.attributes.normal, I = Array.from(a.index.array), keep = []; for (let i = 0; i < I.length; i += 3) if (!(N.getY(I[i]) > 0.8 && N.getY(I[i + 1]) > 0.8 && N.getY(I[i + 2]) > 0.8)) keep.push(I[i], I[i + 1], I[i + 2]); a.setIndex(keep); return a; }); put(g, q, vc(), 0, 0, 0);
      for (const s of [-1, 1]) { bx(g, side, 0.003, h - 0.02, w - 0.008, s * (d / 2 - 0.007), h / 2, 0); bx(g, side, d - 0.008, h - 0.02, 0.003, 0, h / 2, s * (w / 2 - 0.007)); bx(g, S(lt(hex, 0.10)), d * 0.48, 0.0032, w - 0.006, s * (d / 2 + d * 0.21), h - d * 0.105 + 0.002, 0, 0, 0, -s * 0.46); bx(g, S(lt(hex, 0.07)), d - 0.006, 0.0032, d * 0.40, 0, h - d * 0.06, s * (w / 2 + d * 0.18), s * 0.34, 0, 0); }
      bx(g, dark, d - 0.02, 0.004, w - 0.02, 0, h * 0.52, 0); for (let i = 0; i < 9; i++) soft(g, S([0xe9e5da, 0xd8d3c6, 0x9fb4c4, 0xc8b48c][i % 4]), 0.05 + 0.05 * rnd(i + 20), 0.05 + 0.05 * rnd(i + 30), 0.06 + 0.07 * rnd(i + 40), 0.012, (rnd(i + 50) - 0.5) * d * 0.62, h * (0.60 + 0.16 * rnd(i + 60)), (rnd(i + 70) - 0.5) * w * 0.66, rnd(i) * 0.7, rnd(i + 5) * 3, rnd(i + 7) * 0.7);
    }
    for (const s of [-1, 1]) { const z = s * (w / 2 + 0.0030); bx(g, dark, 0.074, 0.024, 0.003, 0, h * 0.74, z); for (const q of [-1, 1]) cy(g, dark, 0.012, 0.012, 0.003, q * 0.037, h * 0.74, z, LZ, 0, 0, 8); }
    if (o.label !== false) { sheet(g, "label", Math.min(0.15, w * 0.4), Math.min(0.112, w * 0.30), d / 2 + 0.0058, h * 0.56, -w * 0.16, 0, LZ, 0.03); if (sd % 3 === 1) sheet(g, "fragile", 0.12, 0.056, d / 2 + 0.0058, h * 0.26, w * 0.22, 0, LZ, -0.05, 0xc23b2c); }
    hold(g, { kg: o.kg != null ? o.kg : Math.round(w * d * h * 150), how: Math.max(w, d) < 0.31 ? "under" : "arms", box: [d, h, w], edge: 0.004, plain: 1 });
  });
  /* A WOODEN CRATE of slats on four posts, no two boards quite alike, a gap at each end to put a hand in. opts { w (Z), d (X),
     h, seed, hex (painted), fill: "apples" | "bottles" | "lid" (nailed down) | "none", kg } */
  build("crate", function (g, C, name, row, o) {
    o = o || {}; const w = o.w || 0.56, d = o.d || 0.40, h = o.h || 0.30, sd = o.seed || 1, rnd = (i) => { const q = Math.sin(i * 9.17 + sd * 51.7) * 9651.13; return q - Math.floor(q); }, WOOD = o.hex != null ? [o.hex, lt(o.hex, 0.05), dk(o.hex, 0.93), lt(o.hex, 0.025)] : [0xb98f5a, 0xc59c66, 0xa97f4c, 0xb28652], nail = S(0x4c4740), t = 0.012; let k = 0;
    const board = (a, b, c, x, y, z) => { const i = k++; bx(g, S(dk(WOOD[(i * 5 + sd) % 4], 0.90 + 0.14 * rnd(i))), a, b, c, x, y, z, (rnd(i + 40) - 0.5) * 0.010, 0, (rnd(i + 80) - 0.5) * 0.010); };
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) board(0.030, h - 0.006, 0.030, sx * (d / 2 - t - 0.015), h / 2, sz * (w / 2 - t - 0.015));
    const n = 3, sh = (h - 0.030) / n - 0.018;
    for (let i = 0; i < n; i++) { const y = 0.012 + sh / 2 + i * (h - 0.018 - sh) / (n - 1); for (const s of [-1, 1]) { board(t, sh, w - 0.002 * i, s * (d / 2 - t / 2), y, 0); board(d - 2 * t - 0.002, sh, t, 0, y - (i === n - 1 ? 0 : 0), s * (w / 2 - t / 2 - 0.001)); if (sg(12) >= 10) for (const q of [-1, 1]) for (const v of [-1, 1]) bx(g, nail, 0.002, 0.005, 0.005, s * (d / 2 + 0.0005), y + v * sh * 0.26, q * (w / 2 - 0.028)); } }
    for (let i = 0; i < 4; i++) board((d - 0.034) / 4 - 0.006, 0.010, w - 2 * t, -d / 2 + 0.017 + (d - 0.034) * (i + 0.5) / 4, 0.010, 0);
    if (o.fill === "bottles") { for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const x = (j - 1) * 0.112, z = (i - 2) * 0.100; la(g, S((i + j) % 2 ? 0x2f4a2a : 0x4a3216), "cbottle", [[0.0001, 0.02], [0.034, 0.02], [0.034, 0.19], [0.015, 0.245], [0.014, 0.315], [0.0001, 0.315]], x, 0, z, 9); cy(g, S(0xb9a26a), 0.0155, 0.0155, 0.022, x, 0.312, z, 0, 0, 0, 8); } }
    else if (o.fill === "lid") { for (let i = 0; i < 4; i++) board(d / 4 - 0.004, 0.012, w + 0.006, -d / 2 + d * (i + 0.5) / 4, h + 0.003, 0); for (const s of [-1, 1]) bx(g, S(0x3a3d3a), d + 0.006, 0.010, 0.026, 0, h + 0.012, s * w * 0.30); }
    else if (o.fill !== "none") { bx(g, S(0x4a3a26), d - 0.04, 0.01, w - 0.04, 0, h - 0.075, 0); for (let i = 0; i < 24; i++) { const a = i % 6, b = (i / 6) | 0, r = 0.036 + 0.006 * rnd(i); put(g, G("apple" + r.toFixed(3), () => new THREE.SphereGeometry(r, sg(7, 5), sg(5, 4))), S([0xb3352a, 0x9c2620, 0xc4472f, 0x8fa63c, 0xb82f28][(i * 7 + sd) % 5]), (b - 1.5) * 0.088 + (rnd(i + 9) - 0.5) * 0.02, h - 0.040 + rnd(i + 5) * 0.022, (a - 2.5) * 0.084 + (rnd(i + 3) - 0.5) * 0.02); } }
    hold(g, { kg: o.kg != null ? o.kg : 13, how: "arms", box: [d, h, w], edge: 0, plain: 1 });
  });
  /* A PARCEL in brown paper: the ends folded in, string both ways round it and tied, somebody's address. `loop`: the string
     runs up to a loop to carry it by. opts { w (Z), d (X), h, loop, seed } */
  build("parcel", function (g, C, name, row, o) {
    o = o || {}; const w = o.w || 0.29, d = o.d || 0.17, h = o.h || 0.135, paper = 0xa9824f, pd = S(dk(paper, 0.80)), str = S(0xe3d8bd);
    soft(g, S(paper), d, h, w, 0.006, 0, h / 2, 0);
    for (const s of [-1, 1]) { const z = s * (w / 2 + 0.0004), T = G("fold" + d + "," + h, () => { const q = new THREE.BufferGeometry(), a = d / 2 - 0.006, b = h / 2 - 0.004; q.setAttribute("position", new THREE.Float32BufferAttribute([-a, b, 0, a, b, 0, 0, -b * 0.30, 0.0024, -a, -b, 0, 0, b * 0.10, 0.0012, a, -b, 0], 3)); q.setIndex([0, 2, 1, 3, 5, 4]); q.computeVertexNormals(); return q; }); put(g, T, S(lt(paper, 0.07)), 0, h / 2, z, 0, s < 0 ? Math.PI : 0, 0); bx(g, pd, d * 0.9, 0.0008, 0.001, 0, h * 0.40, z + s * 0.0016, 0, 0, 0); }
    const e = 0.0016; for (const a of [1, 0]) { const X = a ? 0.004 : d + 2 * e, Z = a ? w + 2 * e : 0.004; bx(g, str, X, 0.0028, Z, 0, h + e * 0.5, 0); bx(g, str, X, 0.0028, Z, 0, -e * 0.2, 0); for (const s of [-1, 1]) bx(g, str, a ? 0.004 : 0.0028, h, a ? 0.0028 : 0.004, a ? 0 : s * (d / 2 + e * 0.5), h / 2, a ? s * (w / 2 + e * 0.5) : 0); }
    if (o.loop) tb(g, str, "ploop", [[0, h, -0.045], [0, h + 0.038, -0.034], [0, h + 0.062, -0.014], [0, h + 0.062, 0.014], [0, h + 0.038, 0.034], [0, h, 0.045]], 0.0024, 12);
    else for (const s of [-1, 1]) { tb(g, str, "bow" + s, [[0, h + 0.002, 0], [s * 0.018, h + 0.013, s * 0.010], [s * 0.032, h + 0.004, s * 0.020], [s * 0.016, h + 0.003, s * 0.020], [0, h + 0.003, 0]], 0.0016, 10); tb(g, str, "tail" + s, [[0, h + 0.002, 0], [s * 0.012, h + 0.004, -s * 0.016], [s * 0.030, h + 0.002, -s * 0.030]], 0.0014, 6); }
    cy(g, str, 0.0045, 0.0045, 0.005, 0, h + 0.003, 0, 0, 0, 0, 6); sheet(g, "label", 0.082, 0.060, d / 2 + 0.0020, h * 0.46, w * 0.24, 0, LZ, -0.04);
    hold(g, o.loop ? { kg: 2, how: "hang", grip: [0, h + 0.061, 0], r: 0.0050, up: [0, 1, 0], long: [0, 0, 1], box: [d, h, w] } : { kg: 2, how: "under", box: [d, h, w], edge: 0.003 });
  });
  /* A PAPER SHOPPING BAG, folded in at its sides, on two twisted cords. `brand`: the stiff white kind a dress shop gives you,
     on ribbon. `grocer`: no handles, what was bought standing out of the top of it. opts { hex, w, d, h } */
  build("paperbag", function (g, C, name, row, o) {
    o = o || {}; const gro = !!o.grocer, brand = !!o.brand, hex = o.hex != null ? o.hex : brand ? 0xf1efe9 : 0xb98d5c, w = o.w || (gro ? 0.29 : 0.27), d = o.d || (gro ? 0.17 : 0.115), h = o.h || (gro ? 0.37 : 0.32), dark = dk(hex, 0.80), am = brand ? 0.0012 : 0.0040;
    const R = [0, 0.03, 0.30, 0.62, 0.86, 1].map((t) => ({ c: [0, t * h, 0], a: [d / 2, 0, 0], b: [0, 0, w / 2], e: 11 })), shape = (off) => ({
      open: "top", move(p, i, a) { const t = p[1] / h, q = Math.abs(p[2]) / (w / 2), n = Math.abs(p[0]) / (d / 2); if (q > 0.97 && n < 0.8) p[2] -= Math.sign(p[2]) * d * 0.30 * t * t * (1 - n); if (n > 0.97) p[0] += Math.sign(p[0]) * (0.006 * Math.sin(Math.PI * t) * (1 - q * q) * (gro ? 2.2 : 1)); const k = wave(p[1] * 30, p[2] * 26 + p[0] * 14, 1.1) * am * (i ? 1 : 0); p[0] += Math.sign(p[0]) * k; p[1] += i === 5 ? k * 1.4 : 0; p[0] -= Math.sign(p[0]) * off; p[2] -= Math.sign(p[2]) * off; },
      paint(p, i, a) { const q = Math.abs(p[2]) / (w / 2); return off ? dk(hex, 0.62) : i === 5 ? lt(hex, 0.10) : q > 0.9 ? dark : wave(p[1] * 30, p[2] * 26 + p[0] * 14, 1.1) < -0.35 ? dk(hex, 0.93) : hex; } });
    put(g, gLoft("pbag" + [w, d, h, hex], R, 20, shape(0)), vc(), 0, 0, 0);
    const inner = G("pbagin" + [w, d, h, hex], () => { const q = gLoft("pbagi" + [w, d, h, hex], R, 20, shape(0.0022)).clone(), I = Array.from(q.index.array); for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } q.setIndex(I); q.computeVertexNormals(); return q; }); put(g, inner, vc(), 0, 0.001, 0);
    if (gro) {
      bx(g, S(0x6d5336), d * 0.86, 0.004, w * 0.84, 0, h * 0.86, 0); const bread = S(0xc58a45), leaf = S(0x5d8a3a), leafD = S(0x47702c);
      for (const [x, z, rx, rz] of [[-0.030, -0.060, -0.16, 0.10], [0.012, -0.030, -0.05, -0.08]]) { cy(g, bread, 0.026, 0.030, 0.30, x, h + 0.010, z, rx, 0, rz, 9); K.shl(g, bread, 0.026, x - Math.sin(rz) * 0.15, h + 0.158, z + Math.sin(rx) * 0.15, 1, 1.5, 1); for (let i = 0; i < 3; i++) bx(g, S(0xe2b878), 0.030, 0.006, 0.006, x - Math.sin(rz) * (0.03 + i * 0.045), h + 0.040 + i * 0.045, z + Math.sin(rx) * (0.03 + i * 0.045) + 0.0245, 0, 0, 0.5); }
      for (let i = 0; i < 7; i++) { const a = i * 0.9; cy(g, i % 2 ? leaf : leafD, 0.013, 0.003, 0.150, 0.028 + Math.cos(a) * 0.022, h + 0.020, 0.075 + Math.sin(a) * 0.026, Math.sin(a) * 0.34, 0, -Math.cos(a) * 0.34, 4); } soft(g, S(0xe8e9ea), 0.07, 0.10, 0.07, 0.008, -0.034, h - 0.008, 0.070, 0.05, 0.3, 0.06); K.shl(g, S(0xc0392b), 0.036, 0.044, h - 0.020, 0.018); K.shl(g, S(0xd97a26), 0.036, 0.050, h - 0.026, -0.058);
      hold(g, { kg: 6, how: "arms", box: [d, h, w], one: 1, edge: 0.006, tall: 1 }); return;
    }
    bx(g, S(dk(hex, 0.5)), d * 0.80, 0.003, w * 0.70, 0, h * 0.66, 0); const tis = S(brand ? 0xe9c9cf : 0xe6e0d2); for (let i = 0; i < 6; i++) bx(g, tis, 0.030, 0.085, 0.048, ((i % 2) - 0.5) * d * 0.40, h * 0.80 + 0.012 * Math.sin(i * 5), (i - 2.5) * w * 0.125, 0.3 * Math.sin(i * 3), i, 0.3 * Math.cos(i * 4));
    const cord = S(brand ? 0x17181b : lt(hex, 0.08)), gy = h + 0.110, r = brand ? 0.0030 : 0.0034;
    for (const s of [-1, 1]) { tb(g, cord, "pcord" + [s, h, d, brand], [[s * (d / 2 + 0.001), h - 0.030, -0.058], [s * (d / 2 + 0.002), h + 0.004, -0.056], [s * 0.020, gy - 0.030, -0.046], [s * 0.0035, gy, -0.024], [s * 0.0035, gy, 0.024], [s * 0.020, gy - 0.030, 0.046], [s * (d / 2 + 0.002), h + 0.004, 0.056], [s * (d / 2 + 0.001), h - 0.030, 0.058]], r, 20); if (!brand) bx(g, S(lt(hex, 0.05)), 0.0016, 0.034, 0.150, s * (d / 2 + 0.0024), h - 0.028, 0); }
    if (brand) for (const s of [-1, 1]) sheet(g, "brand", 0.150, 0.070, s * (d / 2 + 0.0085), h * 0.52, 0, 0, s * LZ, 0); 
    hold(g, { kg: brand ? 2 : 3, how: "hang", grip: [0, gy, 0], r: 0.0070, up: [0, 1, 0], long: [0, 0, 1], box: [d * 1.05, h, w], light: 1, plain: 1 });
  });
  /* A PLASTIC BAG, its handles stretched up into the fingers by what is in it: the round of the shopping at the foot, creases
     running up from it to the hand. opts { hex, fill } */
  build("plasticbag", function (g, C, name, row, o) {
    o = o || {}; const hex = o.hex != null ? o.hex : 0xf1f2f2, f = o.fill == null ? 0.8 : o.fill, H = 0.335, q = 0.72 + 0.28 * f, gy = H + 0.135;
    const R = [[0, 0.030, 0.045], [0.012, 0.062, 0.088], [0.060, 0.088, 0.122], [0.130, 0.094, 0.132], [0.205, 0.080, 0.124], [0.270, 0.055, 0.112], [H, 0.030, 0.108]].map((r) => ({ c: [0, r[0], 0], a: [r[1] * q, 0, 0], b: [0, 0, r[2] * (0.86 + 0.14 * f)], e: 2.5 }));
    const crease = (p, a) => Math.sin(a * 9 + p[1] * 16) * 0.55 + Math.sin(a * 5 - p[1] * 34 + 1) * 0.45;
    put(g, gLoft("plast" + hex + f, R, 24, { move(p, i, a) { const k = crease(p, a) * (i < 2 ? 0.002 : 0.0045 + 0.0016 * i); p[0] += Math.cos(a) * k; p[2] += Math.sin(a) * k; if (i === 6) p[1] += Math.pow(Math.abs(Math.sin(a)), 3) * 0.018 - 0.022 * Math.pow(Math.abs(Math.cos(a)), 2); }, paint(p, i, a) { const k = crease(p, a); return i < 3 && Math.sin(a * 3 + p[1] * 40) > 0.55 ? dk(hex, 0.90) : k < -0.35 ? dk(hex, 0.82) : k > 0.5 ? lt(hex, 0.3) : dk(hex, 0.96); } }), vc(), 0, 0, 0);
    const pl = S(dk(hex, 0.95)); for (const s of [-1, 1]) for (const t of [-1, 1]) strap(g, pl, "plh" + s + t, smooth([[t * 0.020, H - 0.030, s * 0.098], [t * 0.018, H + 0.030, s * 0.084], [t * 0.010, gy - 0.034, s * 0.052], [t * 0.005, gy, s * 0.012], [t * 0.005, gy + 0.001, -s * 0.004]], 9), 0.030, 0.0032, (i) => [t, 0, s * (0.9 - i * 0.09)]);
    for (const s of [-1, 1]) sheet(g, "thanks", 0.105, 0.105, s * 0.094 * q, 0.150, 0, 0, s * LZ, 0);
    hold(g, { kg: 1.5 + 3 * f, how: "hang", grip: [0, gy, 0], r: 0.0070, up: [0, 1, 0], long: [0, 0, 1], box: [0.18 * q, H, 0.25], light: 1, soft: 1, plain: 1 });
  });
  // A CLIPBOARD lying face up: the brown board, the sprung clip, the sheet it holds, a pen under the clip (not `bare`)
  build("clipboard", function (g, C, name, row, o) {
    const W = 0.225, L = 0.315, T = 0.0035; put(g, K.gRRect(W, L, 0.010, T), S(0x7a5230), 0, 0, 0); for (let i = 0; i < 3; i++) bx(g, S(0xf4f2ea), 0.206 - i * 0.001, 0.0005, 0.272, 0.0006 * i, T + 0.0004 + i * 0.0005, 0.012 + 0.0008 * i, 0, 0.004 * (i - 1), 0);
    sheet(g, "form", 0.200, 0.268, 0, T + 0.0021, 0.012, -LZ, 0, 0); const st = S(0xb9bfc5), stD = S(0x7f868d); bx(g, stD, 0.105, 0.004, 0.026, 0, T + 0.003, -L / 2 + 0.022); bx(g, st, 0.092, 0.004, 0.034, 0, T + 0.008, -L / 2 + 0.024, -0.22, 0, 0); cy(g, st, 0.005, 0.005, 0.100, 0, T + 0.008, -L / 2 + 0.008, 0, 0, LZ, 8); cy(g, stD, 0.011, 0.011, 0.003, 0, T + 0.011, -L / 2 + 0.016, 0, 0, 0, 10);
    if (!(o && o.bare)) { cy(g, S(0x1f4fa8), 0.0040, 0.0040, 0.118, 0.062, T + 0.012, -L / 2 + 0.036, 0, 0, LZ, 7); cy(g, st, 0.0042, 0.0042, 0.020, 0.012, T + 0.012, -L / 2 + 0.036, 0, 0, LZ, 7); }
    hold(g, { kg: 0.4, how: "clip", box: [W, T + 0.010, L], flat: 1 });
  });
  // a pen along Z, its point at z = 0
  build("pen", function (g, C, name, row, o) { const m = S(o && o.hex != null ? o.hex : 0x1b2b52), st = S(0xc3c8ce); cy(g, st, 0.0042, 0.0008, 0.016, 0, 0, 0.008, LZ, 0, 0, 7); cy(g, m, 0.0043, 0.0043, 0.092, 0, 0, 0.062, LZ, 0, 0, 7); cy(g, st, 0.0044, 0.0044, 0.006, 0, 0, 0.088, LZ, 0, 0, 7); cy(g, m, 0.0032, 0.0040, 0.030, 0, 0, 0.122, LZ, 0, 0, 7); bx(g, st, 0.0016, 0.0024, 0.034, 0, 0.0052, 0.116); hold(g, { kg: 0.02, how: "card", box: [0.009, 0.009, 0.138] }); });
  // a policeman's notebook, open at the written page: lying, its spiral at -Z
  build("notebook", function (g) { const W = 0.078, L = 0.128; put(g, K.gRRect(W, L, 0.004, 0.003), S(0x1b1d22), 0, 0, 0); put(g, K.gRRect(W - 0.003, L - 0.003, 0.003, 0.007), S(0xf0ebdc), 0, 0.003, 0); sheet(g, "notes", W - 0.004, L - 0.006, 0, 0.0104, 0.001, -LZ, 0, 0); for (let i = 0; i < 7; i++) put(g, G("spiral", () => new THREE.TorusGeometry(0.0062, 0.0009, 3, 8)), S(0xa9afb6), (i - 3) * 0.0105, 0.0055, -L / 2, 0, LZ, 0); hold(g, { kg: 0.15, how: "clip", box: [W, 0.012, L], flat: 1 }); });
  // a photograph of somebody, a white border round it: lying face up. The face goes on by its own material (opts.bare leaves room)
  build("photo", function (g) { const W = 0.150, L = 0.200; bx(g, S(0xf6f3ea), W, 0.0010, L, 0, 0.0005, 0); bx(g, S(0x8b8f93), W - 0.016, 0.0003, L - 0.024, 0, 0.0011, -0.004); hold(g, { kg: 0.02, how: "show", box: [W, 0.002, L], flat: 1 }); });
  // a framed portrait, standing: a moulded wooden frame, the mount, the glass
  build("portrait", function (g) { const W = 0.21, H = 0.27, m = S(0x4a3120), l = S(0x6d4a2f), au = S(0xb1904c); bx(g, S(0x8a6f50), 0.008, H - 0.01, W - 0.01, -0.006, H / 2, 0); for (const s of [-1, 1]) { soft(g, m, 0.020, 0.026, W, 0.005, 0.004, H / 2 + s * (H / 2 - 0.013), 0); soft(g, m, 0.020, H, 0.026, 0.005, 0.004, H / 2, s * (W / 2 - 0.013)); bx(g, au, 0.004, 0.003, W - 0.050, 0.013, H / 2 + s * (H / 2 - 0.027), 0); bx(g, au, 0.004, H - 0.050, 0.003, 0.013, H / 2, s * (W / 2 - 0.027)); } bx(g, l, 0.002, 0.004, W, 0.0145, H - 0.008, 0); bx(g, S(0xe6dfcc), 0.003, H - 0.055, W - 0.055, 0.006, H / 2, 0); bx(g, S(0xb9ad95), 0.0004, H - 0.100, W - 0.090, 0.0077, H / 2, 0); sheet(g, "sitter", W - 0.095, H - 0.105, 0.0081, H / 2, 0, 0, LZ, 0, 0x7d8488); hold(g, { kg: 0.8, how: "present", box: [0.022, H, W] }); });

  // ================================================================ GLASS, CUPS, A TRAY
  // the label round something round: a patch of a cylinder r, `turn` of a full circle wide, printed
  function around(g, area, r, h, y, turn, tone, rt) { rt = rt || r; if (!print()) { put(g, K.gCyl(rt, r, h, 14, -turn * Math.PI, turn * TAU), S(tone), 0, y, 0); return; } const q = AREA[area], geo = G("round" + area + [r, rt, h, turn], () => { const c = new THREE.CylinderGeometry(rt, r, h, 10, 1, true, Math.PI / 2 - turn * Math.PI, turn * TAU), U = c.attributes.uv; c.setAttribute("color", new THREE.BufferAttribute(new Float32Array(U.count * 3).fill(1), 3)); for (let i = 0; i < U.count; i++) U.setXY(i, (q[0] + 0.5 + U.getX(i) * (q[2] - 1)) / SHEET.w, 1 - (q[1] + 0.5 + (1 - U.getY(i)) * (q[3] - 1)) / SHEET.h); return c; }); put(g, geo, pmat(), 0, y, 0); }
  const glass = (kind, s) => build(kind, function (g) {
    const m = S(s.glass), H = s.H; la(g, m, kind, s.line, 0, 0, 0, 14); if (s.in) cy(g, S(s.in), s.r * 0.90, s.r * 0.90, 0.002, 0, H * 0.5, 0, 0, 0, 0, 12); if (s.area) around(g, s.area, s.r + 0.0008, s.lh, s.ly, 0.42, s.tone); else if (s.tone) K.bd(g, S(s.tone), s.r + 0.0008, s.lh, s.ly, 14);
    cy(g, S(s.cap), s.nr + 0.0022, s.nr + 0.0024, s.ch, 0, H - s.ch / 2 + 0.001, 0, 0, 0, 0, 12); if (s.foil) K.bd(g, S(s.foil), s.nr + 0.0014, 0.050, H - 0.052, 12);
    hold(g, { kg: s.kg, how: "neck", neck: [0, H - s.n, 0], nr: s.nr, grip: [0, s.gy, 0], r: s.r, box: [s.r * 2, H, s.r * 2], top: H });
  });
  glass("beer", { glass: 0x5a3414, H: 0.228, r: 0.0305, nr: 0.0125, n: 0.040, gy: 0.085, kg: 0.6, cap: 0xb9bdc2, ch: 0.010, tone: 0xe9e1c8, lh: 0.062, ly: 0.080, line: [[0.0001, 0.004], [0.026, 0], [0.0305, 0.004], [0.0305, 0.132], [0.027, 0.152], [0.0165, 0.178], [0.0135, 0.196], [0.0125, 0.212], [0.0142, 0.216], [0.0142, 0.222], [0.0001, 0.224]] });
  glass("wine", { glass: 0x1f3320, H: 0.305, r: 0.0375, nr: 0.0142, n: 0.050, gy: 0.110, kg: 1.3, cap: 0x6a1a26, ch: 0.004, foil: 0x6a1a26, area: "wine", tone: 0xefe8d6, lh: 0.092, ly: 0.095, line: [[0.0001, 0.010], [0.022, 0.004], [0.033, 0], [0.0375, 0.005], [0.0375, 0.182], [0.034, 0.204], [0.020, 0.228], [0.0148, 0.244], [0.0142, 0.286], [0.0160, 0.289], [0.0160, 0.300], [0.0001, 0.302]] });
  glass("whisky", { glass: 0x8a4c14, H: 0.262, r: 0.0400, nr: 0.0150, n: 0.034, gy: 0.095, kg: 1.2, cap: 0x17130e, ch: 0.032, area: "whisky", tone: 0x1b1712, lh: 0.092, ly: 0.088, line: [[0.0001, 0.006], [0.034, 0], [0.0400, 0.006], [0.0400, 0.158], [0.0375, 0.170], [0.0180, 0.186], [0.0155, 0.196], [0.0150, 0.236], [0.0001, 0.238]] });
  // a mug of something hot, by its ear (the ear at +Z)
  build("mug", function (g, C, name, row, o) { const hex = o && o.hex != null ? o.hex : 0xe9e6de, m = S(hex); la(g, m, "mug", [[0.0001, 0.004], [0.034, 0], [0.0385, 0.004], [0.0400, 0.092], [0.0385, 0.095], [0.0362, 0.092], [0.0350, 0.074], [0.0001, 0.074]], 0, 0, 0, 16); cy(g, S(0x2a160b), 0.0352, 0.0352, 0.002, 0, 0.0785, 0, 0, 0, 0, 14); tb(g, m, "mugear", [[0, 0.078, 0.037], [0, 0.082, 0.052], [0, 0.066, 0.066], [0, 0.042, 0.066], [0, 0.024, 0.052], [0, 0.024, 0.037]], 0.0050, 14); K.bd(g, S(0x2f5a8c), 0.0402, 0.010, 0.060, 16, 0.0396); hold(g, { kg: 0.5, how: "cup", grip: [0, 0.052, 0], r: 0.040, ear: [0, 0.052, 0.063], box: [0.08, 0.095, 0.11], top: 0.095 }); });
  // a paper cup to take away: the rolled rim, the board sleeve round it, the lid pressed over
  build("coffeecup", function (g) {
    const paper = S(0xf1eee6), board = S(0xb4844e), lid = S(0x1f2125), n = 18;
    la(g, paper, "togo", [[0.0001, 0.003], [0.0290, 0], [0.0312, 0.002], [0.0438, 0.110], [0.0458, 0.1110], [0.0458, 0.1135], [0.0440, 0.1145]], 0, 0, 0, n); la(g, board, "togosleeve", [[0.0346, 0.0335], [0.0363, 0.0340], [0.0421, 0.0840], [0.0406, 0.0845]], 0, 0, 0, n); around(g, "cafe", 0.03715, 0.040, 0.0595, 0.30, 0xb4844e, 0.04185);
    la(g, lid, "togolid", [[0.0456, 0.1095], [0.0476, 0.1100], [0.0480, 0.1165], [0.0466, 0.1185], [0.0432, 0.1190], [0.0416, 0.1295], [0.0404, 0.1310], [0.0378, 0.1310], [0.0364, 0.1285], [0.0001, 0.1280]], 0, 0, 0, n); soft(g, S(0x08090a), 0.012, 0.0016, 0.0045, 0.0007, 0, 0.1290, 0.0310);
  });
  // the waiter's round tray and what is on it (opts.fill "drinks"), or the oblong one of a canteen ("meal")
  build("tray", function (g, C, name, row, o) {
    const meal = o && o.fill === "meal", st = S(meal ? 0x8d8a7c : 0x2a2c30), rim = S(meal ? 0xa5a294 : 0x8f969e);
    if (meal) { const W = 0.30, L = 0.41; put(g, K.gRRect(W, L, 0.030, 0.006), st, 0, 0, 0); for (const s of [-1, 1]) { bx(g, rim, 0.008, 0.016, L - 0.05, s * (W / 2 - 0.004), 0.011, 0); bx(g, rim, W - 0.05, 0.016, 0.008, 0, 0.011, s * (L / 2 - 0.004)); } for (const [x, z, a, b, c] of [[-0.070, 0.090, 0.110, 0.165, 0xb98a4e], [-0.070, -0.095, 0.110, 0.165, 0x7f9b4a], [0.075, 0.120, 0.105, 0.110, 0xc65a34]]) { bx(g, S(0x74726a), a, 0.002, b, x, 0.0072, z); soft(g, S(c), a * 0.80, 0.022, b * 0.78, 0.010, x, 0.016, z, 0, 0.1, 0); } soft(g, S(0xe6e0cf), 0.075, 0.034, 0.095, 0.014, 0.072, 0.023, 0.000); cy(g, S(0xe9eaec), 0.026, 0.022, 0.082, 0.072, 0.047, -0.115, 0, 0, 0, 12); cy(g, S(0xd7a14a), 0.0235, 0.0235, 0.002, 0.072, 0.0815, -0.115, 0, 0, 0, 12); hold(g, { kg: 1.4, how: "arms", box: [W, 0.02, L], tray: 1, edge: 0 }); return; }
    la(g, st, "tray", [[0.0001, 0], [0.165, 0], [0.178, 0.006], [0.182, 0.020], [0.178, 0.020], [0.170, 0.008], [0.0001, 0.006]], 0, 0, 0, 22); K.bd(g, rim, 0.1825, 0.004, 0.0195, 22, 0.1825);
    // a glass: what is in it up to y, the wall of the glass over that, both sides of it
    const wall = S(0xb9c4ca), pour = (n, x, z, prof, y, H, rt, c) => { const rf = prof[prof.length - 1][0]; la(g, S(c), "pour" + n, prof, x, 0.007, z, 14); la(g, wall, "wall" + n, [[rf, y], [rt, H], [rt - 0.0016, H], [rf - 0.0016, y + 0.001]], x, 0.007, z, 14); cy(g, S(lt(c, 0.16)), rf - 0.001, rf - 0.001, 0.0012, x, 0.007 + y + 0.001, z, 0, 0, 0, 14); };
    pour("beer", 0.062, 0.052, [[0.0001, 0], [0.026, 0], [0.0285, 0.030], [0.0325, 0.108]], 0.108, 0.132, 0.0340, 0xb9781f); la(g, S(0xefe8d6), "foam", [[0.0330, 0.104], [0.0338, 0.118], [0.026, 0.127], [0.0001, 0.129]], 0.062, 0.007, 0.052, 14);
    pour("long", -0.074, 0.030, [[0.0001, 0], [0.027, 0], [0.0285, 0.100]], 0.100, 0.136, 0.0295, 0x3a1c12); cy(g, S(0xc9b63a), 0.021, 0.021, 0.004, -0.074 + 0.020, 0.007 + 0.134, 0.030, LZ, 0.5, 0, 10); cy(g, S(0xc4313a), 0.0025, 0.0025, 0.150, -0.082, 0.007 + 0.100, 0.026, 0.10, 0, 0.12, 5);
    pour("short", 0.002, -0.080, [[0.0001, 0], [0.032, 0], [0.0345, 0.044]], 0.044, 0.086, 0.0370, 0xa4581a); for (const [a, b, q] of [[0.010, 0.006, 0.4], [-0.012, -0.004, 1.1]]) soft(g, S(0xd7e2e6), 0.022, 0.020, 0.022, 0.003, 0.002 + a, 0.007 + 0.046, -0.080 + b, 0.2, q, 0.1);
    la(g, wall, "stem", [[0.0001, 0], [0.031, 0], [0.029, 0.003], [0.005, 0.006], [0.0035, 0.012], [0.0035, 0.070], [0.012, 0.079]], -0.010, 0.007, 0.098, 14); pour("wine", -0.010, 0.098, [[0.010, 0.077], [0.029, 0.092], [0.0355, 0.112]], 0.112, 0.158, 0.0290, 0x4a0f1c);
    hold(g, { kg: 1.8, how: "tray", box: [0.365, 0.02, 0.365] });
  });

  /* A GAS CAN, the moulded plastic kind: a body with soft edges that falls away to the neck in front, the raised cross and
     frame on each side, the handle moulded out of its back over the top, the screwed collar and the yellow spout. */
  build("gascan", function (g) {
    const red = 0x93261f, W = 0.079, L = 0.152, H = 0.236, body = S(red), hi = S(lt(red, 0.05)), blk = S(0x191a1d), yel = S(0xd0a21f), yelD = S(0x9a7614), pap = S(0xe9e5d8), ink = S(0x24262a), warn = S(0xb03a22);
    const Y = [[0, 0.90, 0.95, 0], [0.005, 0.965, 0.98, 0], [0.018, 1, 1, 0], [0.050, 1, 1, 0], [0.054, 0.985, 0.992, 0], [0.060, 0.985, 0.992, 0], [0.064, 1, 1, 0], [0.176, 1, 1, 0], [0.200, 0.985, 0.985, 0.35], [0.217, 0.93, 0.95, 0.7], [0.229, 0.80, 0.88, 0.9], [H, 0.62, 0.78, 1]];
    put(g, gLoft("gascan", Y.map((q) => ({ c: [0, q[0], 0], a: [W * q[1], 0, 0], b: [0, 0, L * q[2]], e: 6 })), 28, {
      move(v, i) { const k = Y[i][3]; if (k && v[2] > 0.045) v[1] -= k * Math.min(1, (v[2] - 0.045) / 0.09) * 0.034; const s = clamp((v[1] - 0.075) / 0.12, 0, 1); if (s > 0 && s < 1) v[0] += Math.sign(v[0]) * 0.0022 * Math.sin(s * Math.PI); },
      paint(v, i) { return i === 4 || i === 5 ? dk(red, 0.72) : v[1] < 0.012 ? dk(red, 0.62) : i === Y.length - 1 ? dk(red, 0.92) : red; },
    }), vc(), 0, 0, 0);
    for (const s of [-1, 1]) {
      const x = s * (W + 0.0012), rib = (l, y, z, rx) => cy(g, hi, 0.0056, 0.0056, l, x - s * 0.0022, y, z, LZ + rx, 0, 0, 6);
      rib(0.226, 0.079, 0, 0); rib(0.226, 0.182, 0, 0); rib(0.103, 0.1305, -0.112, LZ); rib(0.103, 0.1305, 0.112, LZ); if (s < 0) { rib(0.243, 0.1305, 0, 0.43); rib(0.243, 0.1305, 0, -0.43); }
      else { rib(0.123, 0.1305, -0.072, 0.93); rib(0.123, 0.1305, -0.072, -0.93); bx(g, pap, 0.0012, 0.080, 0.102, x + 0.0004, 0.131, 0.045); bx(g, warn, 0.0014, 0.018, 0.102, x + 0.0005, 0.158, 0.045); bx(g, warn, 0.0014, 0.026, 0.026, x + 0.0006, 0.126, 0.016, LZ / 2, 0, 0); for (let i = 0; i < 4; i++) bx(g, ink, 0.0014, 0.0032, i === 3 ? 0.036 : 0.054, x + 0.0006, 0.140 - i * 0.0095, 0.066 - (i === 3 ? 0.009 : 0)); }
    }
    tb(g, body, "gascan", [[0, 0.205, -0.128], [0, 0.246, -0.124], [0, 0.280, -0.108], [0, 0.2965, -0.078], [0, 0.297, -0.030], [0, 0.2955, 0.020], [0, 0.284, 0.050], [0, 0.262, 0.066], [0, 0.215, 0.070]], 0.0150, 16);
    const nz = 0.113, ny = 0.204; cy(g, body, 0.026, 0.030, 0.022, 0, ny + 0.004, nz, 0.30, 0, 0, 14); cy(g, blk, 0.0275, 0.0275, 0.022, 0, ny + 0.022, nz + 0.005, 0.30, 0, 0, 14); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; bx(g, ink, 0.0035, 0.019, 0.0035, Math.cos(a) * 0.0278, ny + 0.022 - Math.sin(a) * 0.0082, nz + 0.005 + Math.sin(a) * 0.0266, 0.30, 0, 0); }
    tb(g, yel, "gasspout", [[0, ny + 0.030, nz + 0.008], [0, ny + 0.052, nz + 0.016], [0, ny + 0.083, nz + 0.034], [0, ny + 0.112, nz + 0.062]], 0.0125, 8); cy(g, yelD, 0.0165, 0.0165, 0.008, 0, ny + 0.038, nz + 0.0105, 0.30, 0, 0, 12); cy(g, blk, 0.0145, 0.0145, 0.020, 0, ny + 0.118, nz + 0.069, 0.80, 0, 0, 10);
    cy(g, yelD, 0.0095, 0.011, 0.012, 0.034, 0.233, -0.085, 0, 0, 0, 10);
    hold(g, { kg: 9, how: "hang", grip: [0, 0.297, -0.028], r: 0.0150, up: [0, 1, 0], long: [0, 0, 1], box: [0.162, 0.236, 0.304] });
  });

  // ================================================================ A PHONE
  /* A SMARTPHONE, 71.5 x 147.5 x 8 mm, in the frame a hand holds it by when opts.hand (its long side +Y, the glass +Z, centred),
     else lying on its back. A case round it (opts.shell; false: none), the bump with its three lenses, the island, the keys, and
     a screen that is lit: opts.screen home | chat | call | map | film | off. */
  function phoneParts(g, o) {
    const W = 0.0715, H = 0.1475, T = 0.0078, cs = o.shell === false ? null : o.shell != null ? o.shell : 0x26303c, f = S(0x74787e), blk = S(0x07080a), lens = S(0x0d1016), ring = S(0x9ba1a8), grow = cs == null ? 0 : 0.0013, slab = (m, w, h, r, d, z) => { const q = put(g, K.gRRect(w, h, r, d), m, 0, 0, z); q.rotation.x = LZ; return q; };
    // (a rounded slab lies on XZ and rises: stood up, its thickness runs from z to z + d)
    if (cs != null) { slab(S(cs), W + 2 * grow, H + 2 * grow, 0.0118, T + 0.0010, -T / 2 - 0.0012); slab(f, W, H, 0.0105, 0.0006, T / 2 - 0.0002); } else slab(f, W, H, 0.0105, T, -T / 2);
    slab(blk, W - 0.0022, H - 0.0022, 0.0096, 0.0005, T / 2 + (cs != null ? 0.0004 : 0)); const zf = T / 2 + (cs != null ? 0.0011 : 0.0007);
    if (o.screen !== "off") sheet(g, o.screen || "home", W - 0.0070, H - 0.0070, 0, 0, zf, 0, 0, 0, 0x5a7fb8); const isl = slab(blk, 0.0190, 0.0052, 0.0025, 0.0002, zf); isl.position.y = H / 2 - 0.0095;
    const back = -T / 2 - (cs != null ? 0.0012 : 0), bump = S(cs != null ? dk(cs, 0.72) : 0x5d6167), b = put(g, K.gRRect(0.0350, 0.0360, 0.0085, 0.0018), bump, 0.0155, H / 2 - 0.0215, back - 0.0018); b.rotation.x = LZ;
    for (const [x, y] of [[0.0235, H / 2 - 0.0130], [0.0235, H / 2 - 0.0300], [0.0075, H / 2 - 0.0215]]) { cy(g, ring, 0.0070, 0.0070, 0.0012, x, y, back - 0.0022, LZ, 0, 0, 12); cy(g, lens, 0.0055, 0.0055, 0.0014, x, y, back - 0.0024, LZ, 0, 0, 12); } cy(g, S(0xf2ead2), 0.0022, 0.0022, 0.0010, 0.0075, H / 2 - 0.0095, back - 0.0020, LZ, 0, 0, 7);
    bx(g, f, 0.0014, 0.019, 0.0030, W / 2 + grow + 0.0002, 0.026, 0); for (const y of [0.034, 0.020]) bx(g, f, 0.0014, 0.0115, 0.0030, -W / 2 - grow - 0.0002, y, 0);
    return { W: W + 2 * grow, H: H + 2 * grow, T: T + 0.004 };
  }
  build("phone", function (g, C, name, row, o) {
    o = o || {}; if (o.hand) { const d = phoneParts(g, o); hold(g, { kg: 0.2, how: "phone", box: [d.W, d.H, d.T] }); return; }
    const q = new THREE.Group(); q.rotation.x = -LZ; q.position.y = 0.0070; g.add(q); phoneParts(q, o); hold(g, { kg: 0.2, how: "phone", box: [0.075, 0.012, 0.150], flat: 1 });
  });

  // ================================================================ WHAT A CROWD HOLDS UP, AND A ROD
  /* A BULLHORN: the flared bell with its lip, the body with its strap lug, the mouthpiece behind, the pistol handle under it and
     its trigger. The middle of the grip is the origin; it speaks to +z (city/president_public.js, city/mob.js). */
  build("bullhorn", function (g) {
    const w = S(0xe9e4d6), rd = S(0xc23a2c), bk = S(0x23262b), gr = S(0x8c9299); const h = la(g, w, "horn", [[0.034, 0], [0.040, 0.010], [0.044, 0.060], [0.058, 0.120], [0.082, 0.172], [0.112, 0.205], [0.118, 0.208], [0.112, 0.200], [0.076, 0.160], [0.030, 0.100], [0.0001, 0.092]], 0, 0.083, 0.040, 18); h.rotation.x = LZ;
    const b = cy(g, rd, 0.046, 0.043, 0.075, 0, 0.083, 0.012, LZ, 0, 0, 16); void b; cy(g, bk, 0.026, 0.047, 0.026, 0, 0.083, -0.038, -LZ, 0, 0, 14); cy(g, bk, 0.036, 0.027, 0.022, 0, 0.083, -0.061, -LZ, 0, 0, 14); K.to(g, bk, 0.116, 0.0040, 0, 0.083, 0.247, 0, 0, 0);
    soft(g, bk, 0.031, 0.128, 0.036, 0.0135, 0, -0.008, 0.002, 0.10, 0, 0); soft(g, bk, 0.036, 0.018, 0.060, 0.007, 0, 0.040, 0.010); soft(g, rd, 0.012, 0.030, 0.012, 0.004, 0, 0.020, 0.024); bx(g, gr, 0.004, 0.008, 0.012, 0.036, 0.120, 0.010);
    hold(g, { kg: 1.6, how: "horn", grip: [0, 0, 0], r: 0.0165, box: [0.236, 0.27, 0.32] });
  });
  /* A FISHING ROD along +Y from its butt, the hand at the origin: cork above and below the reel seat, the reel under it, rings
     out to the tip, and the bend of a rod with a line on it. The tip in userData.tip. */
  build("fishrod", function (g) {
    const cork = S(0xc8a06a), blank = S(0x2b3038), foil = S(0xa9b0b8), dark = S(0x17191d), P = []; for (let i = 0; i <= 12; i++) { const t = i / 12; P.push([0, 0.28 + t * 1.95, 0.16 * t * t * t]); }
    cy(g, cork, 0.0135, 0.0155, 0.200, 0, -0.235, 0, 0, 0, 0, 10); cy(g, dark, 0.0165, 0.0165, 0.020, 0, -0.342, 0, 0, 0, 0, 10); cy(g, dark, 0.0110, 0.0110, 0.150, 0, -0.060, 0, 0, 0, 0, 10); cy(g, foil, 0.0135, 0.0135, 0.016, 0, 0.022, 0, 0, 0, 0, 10); cy(g, cork, 0.0095, 0.0145, 0.200, 0, 0.130, 0, 0, 0, 0, 10); cy(g, foil, 0.0098, 0.0098, 0.010, 0, 0.234, 0, 0, 0, 0, 10);
    const taper = G("rodblank", () => { const q = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0.23, 0]].concat(P).map((p) => new THREE.Vector3(...p))), 18, 1, 6, false), A = q.attributes.position, N = q.attributes.normal; for (let i = 0; i < A.count; i++) { const y = A.getY(i) - N.getY(i), r = mix(0.0068, 0.0014, clamp((y - 0.23) / 2.0, 0, 1)); A.setXYZ(i, A.getX(i) - N.getX(i) * (1 - r), A.getY(i) - N.getY(i) * (1 - r), A.getZ(i) - N.getZ(i) * (1 - r)); } return q; }); put(g, taper, blank, 0, 0, 0);
    for (const i of [2, 5, 8, 10, 12]) { const p = P[i], r = mix(0.014, 0.0035, i / 12); K.to(g, foil, r, 0.0011, p[0], p[1], p[2] - r - 0.003, LZ, 0, 0); bx(g, dark, 0.004, 0.018, 0.005, p[0], p[1], p[2] - 0.003); }
    cy(g, dark, 0.004, 0.004, 0.050, 0, -0.052, -0.030, LZ, 0, 0, 6); soft(g, dark, 0.030, 0.050, 0.034, 0.010, 0, -0.050, -0.066); cy(g, foil, 0.0215, 0.0235, 0.030, 0, -0.018, -0.068, 0, 0, 0, 14); cy(g, S(0xd9e4d2), 0.0180, 0.0180, 0.022, 0, 0.004, -0.068, 0, 0, 0, 14); cy(g, foil, 0.0225, 0.0225, 0.004, 0, 0.018, -0.068, 0, 0, 0, 14); tb(g, foil, "bail", [[-0.026, 0.004, -0.068], [-0.020, 0.018, -0.090], [0, 0.024, -0.098], [0.020, 0.018, -0.090], [0.026, 0.004, -0.068]], 0.0013, 8); cy(g, foil, 0.0030, 0.0030, 0.050, 0.030, -0.058, -0.066, 0, 0, LZ, 6); cy(g, dark, 0.0065, 0.0065, 0.026, 0.055, -0.058, -0.052, LZ, 0, 0, 8);
    const l = []; for (const i of [2, 5, 8, 10, 12]) l.push([P[i][0], P[i][1], P[i][2] - mix(0.014, 0.0035, i / 12) - 0.003]); tb(g, S(0xdfe7ea), "rodline", [[0, 0.018, -0.090]].concat(l), 0.00055, 14);
    g.userData.tip = [0, P[12][1], P[12][2]]; hold(g, { kg: 0.5, how: "rod", grip: [0, -0.050, 0], r: 0.0120, box: [0.06, 2.5, 0.2], tip: g.userData.tip });
  });

  /* AN UMBRELLA, up: eight gores drawn tight between their ribs, the edge scalloped, lighter on top than underneath; the
     ribs, the stretchers and the runner on its shaft; a wooden crook, its straight part in the fist. opts.hex the cloth. */
  build("umbrella", function (g, C, name, row, o) {
    const hex = o && o.hex != null ? o.hex : 0x1d2026, N = 8, R = 0.50, D = 0.165, TOP = 0.835, K5 = sg(5, 3), rise = (t) => TOP - D * Math.pow(t, 2.2);
    const cloth = (under) => G("brolly" + under + "," + K5, function () {
      const P = [], I = [];
      for (let i = 0; i < N; i++) {
        const o0 = P.length / 3, a = i / N * TAU, st = TAU / N; P.push(0, TOP - under * 0.0016, 0);
        for (let k = 1; k <= K5; k++) for (let j = 0; j < 3; j++) { const t = k / K5, r = R * t * (j === 1 ? Math.cos(st / 2) * (1 - 0.055 * t * t * t) : 1), b = a + j * st / 2; P.push(r * Math.cos(b), rise(t) - (j === 1 ? 0.007 * t : 0) - under * 0.0016, r * Math.sin(b)); }
        const v = (k, j) => (k ? o0 + 1 + (k - 1) * 3 + j : o0), tri = (x, y, z) => (under ? I.push(x, y, z) : I.push(x, z, y));
        for (let j = 0; j < 2; j++) { tri(v(0), v(1, j), v(1, j + 1)); for (let k = 1; k < K5; k++) { tri(v(k, j), v(k + 1, j), v(k + 1, j + 1)); tri(v(k, j), v(k + 1, j + 1), v(k, j + 1)); } }
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeVertexNormals(); return q;
    });
    put(g, cloth(0), S(hex), 0, 0, 0); put(g, cloth(1), S(dk(hex, 0.62)), 0, 0, 0);
    // thin bars, three sided, from a to b
    put(g, G("brollybars," + K5, function () {
      const P = [], Q = [], n = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
      const bar = (a, b, r) => { A.set(...a); B.set(...b); n.subVectors(B, A).normalize(); u.set(0, 1, 0); if (Math.abs(n.y) > 0.9) u.set(1, 0, 0); w.crossVectors(n, u).normalize(); u.crossVectors(w, n); const at = (o, i) => { const c = Math.cos(i * TAU / 3) * r, d = Math.sin(i * TAU / 3) * r; return [o.x + u.x * c + w.x * d, o.y + u.y * c + w.y * d, o.z + u.z * c + w.z * d]; };
        for (let i = 0; i < 3; i++) { const m = (i + 0.5) * TAU / 3, nx = [0, 1, 2].map((k) => u.getComponent(k) * Math.cos(m) + w.getComponent(k) * Math.sin(m)), p = [at(A, i), at(A, i + 1), at(B, i + 1), at(A, i), at(B, i + 1), at(B, i)]; for (const v of p) { P.push(...v); Q.push(...nx); } } };
      for (let i = 0; i < N; i++) {
        const c = Math.cos(i / N * TAU), s = Math.sin(i / N * TAU), on = (t, e) => [c * R * t, rise(Math.min(1, t)) - e, s * R * t], T = [0.03, 0.48, 0.78, 1.015];
        for (let k = 0; k < 3; k++) bar(on(T[k], 0.0042), on(T[k + 1], 0.0042), 0.0017); bar([c * 0.010, 0.625, s * 0.010], on(0.48, 0.0065), 0.0016);
      }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(Q, 3)); q.setIndex(P.map((_, i) => i).slice(0, P.length / 3)); return q;
    }), S(0x9aa1a8), 0, 0, 0);
    const st = S(0xb3b9bf), bk = S(0x17191d), wood = S(0x6b3f22);
    cy(g, st, 0.0050, 0.0050, 0.680, 0, 0.500, 0, 0, 0, 0, 7); cy(g, bk, 0.0105, 0.0105, 0.046, 0, 0.612, 0, 0, 0, 0, 8); cy(g, bk, 0.0052, 0.0150, 0.012, 0, 0.843, 0, 0, 0, 0, 8); cy(g, st, 0.0032, 0.0050, 0.052, 0, 0.874, 0, 0, 0, 0, 6);
    cy(g, S(0xc2a25a), 0.0098, 0.0112, 0.016, 0, 0.170, 0, 0, 0, 0, 10); tb(g, wood, "crook", [[0, 0.164, 0], [0, 0.120, 0], [0, 0.072, 0], [0, 0.036, 0.004], [0, 0.012, 0.020], [0, 0.011, 0.045], [0, 0.030, 0.062], [0, 0.050, 0.064]], 0.0113, 16); K.sh(g, wood, 0.0113, 0, 0.050, 0.064, 1, 1, 1);
    hold(g, { kg: 0.5, how: "brolly", grip: [0, 0.110, 0], r: 0.0115, top: TOP, box: [2 * R, 0.90, 2 * R] });
  });

  /* A ROD REST let into the ground: a post, and the tube at its top a rod's butt stands in, leaning out by 0.5. The rod's
     own origin there: userData.rod { p, tilt }. */
  build("rodrest", function (g) {
    const st = S(0x59616a), dk1 = S(0x23272c), a = 0.5, c = Math.cos(a), s = Math.sin(a), y = 0.60;
    cy(g, st, 0.017, 0.019, y, 0, y / 2, 0, 0, 0, 0, 8); cy(g, dk1, 0.045, 0.052, 0.014, 0, 0.007, 0, 0, 0, 0, 10); cy(g, st, 0.026, 0.026, 0.26, 0, y + 0.06 * c, 0.030 + 0.06 * s, a, 0, 0, 10); cy(g, dk1, 0.0285, 0.0285, 0.018, 0, y + 0.185 * c, 0.030 + 0.185 * s, a, 0, 0, 10); cy(g, dk1, 0.0285, 0.0285, 0.018, 0, y - 0.065 * c, 0.030 - 0.065 * s, a, 0, 0, 10);
    const d = -0.06 + 0.352; g.userData.rod = { p: [0, y + d * c, 0.030 + d * s], tilt: a };
  });

  /* A GUITAR CASE, lying on its back: black cloth over wood in the outline of the guitar, a steel lip where the lid meets it,
     four latches and a handle at the waist (+X: up when it is carried), what its owner has stuck on it. opts { open: it lies
     open, the lid over beside it, plush and what people have thrown in: true, or how many notes; hex } */
  const GCASE = [[0.485, 0.100], [0.474, 0.137], [0.448, 0.170], [0.408, 0.194], [0.350, 0.210], [0.270, 0.215], [0.200, 0.207], [0.140, 0.188], [0.090, 0.173], [0.040, 0.168], [-0.020, 0.166], [-0.070, 0.155], [-0.110, 0.133], [-0.160, 0.108], [-0.220, 0.092], [-0.320, 0.084], [-0.450, 0.080], [-0.580, 0.080], [-0.650, 0.075], [-0.675, 0.060], [-0.685, 0.036]].map((q) => [q[0] + 0.10, q[1]]);
  const gcaseAt = (z) => { let i = 0; while (i + 2 < GCASE.length && GCASE[i + 1][0] > z) i++; const a = GCASE[i], b = GCASE[i + 1], k = clamp((z - a[0]) / (b[0] - a[0]), 0, 1); return mix(a[1], b[1], k); };
  // the way round it, x and z, and the way out at each point; `inn` further in
  function gcaseRim(inn) {
    const R = GCASE.map((q) => [q[1], q[0]]).concat(GCASE.slice().reverse().map((q) => [-q[1], q[0]])), n = R.length;
    return R.map(function (p, i) { const a = R[(i + n - 1) % n], b = R[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1, nx = -dz / l, nz = dx / l; return [p[0] - nx * inn, p[1] - nz * inn, nx, nz]; });
  }
  // half of it as a tray h deep: its outside (and the lip), or the plush inside
  function gTray(h, inside) {
    return G("gtray" + h + (inside ? "i" : "o"), function () {
      const P = [], N = [], I = [], O = gcaseRim(0), Q = gcaseRim(0.011), n = O.length, quad = (a, b, c, d, u, v) => { const k = P.length / 3; for (const q of [a, b, c, d]) P.push(q[0], q[1], q[2]); for (const m of [u, v, v, u]) N.push(m[0], m[1], m[2]); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
      for (let i = 0; i < n; i++) {
        const a = O[i], b = O[(i + 1) % n], c = Q[i], d = Q[(i + 1) % n], y0 = 0.012;
        if (!inside) { quad([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], [a[0], h, a[1]], [a[2], 0, a[3]], [b[2], 0, b[3]]); quad([a[0], h, a[1]], [b[0], h, b[1]], [d[0], h, d[1]], [c[0], h, c[1]], [0, 1, 0], [0, 1, 0]); }
        else quad([d[0], y0, d[1]], [c[0], y0, c[1]], [c[0], h - 0.002, c[1]], [d[0], h - 0.002, d[1]], [-d[2], 0, -d[3]], [-c[2], 0, -c[3]]);
      }
      if (inside) for (let i = 0, m = GCASE.length; i + 1 < m; i++) { const a = Q[i], b = Q[i + 1], c = Q[n - 1 - i], d = Q[n - 2 - i]; quad([a[0], 0.012, a[1]], [b[0], 0.012, b[1]], [d[0], 0.012, d[1]], [c[0], 0.012, c[1]], [0, 1, 0], [0, 1, 0]); }
      // (every face looks the way its normal says)
      for (let i = 0; i < I.length; i += 3) { const v = (k) => [P[I[i + k] * 3], P[I[i + k] * 3 + 1], P[I[i + k] * 3 + 2]], a = v(0), b = v(1), c = v(2), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], m = I[i] * 3; if ((u[1] * w[2] - u[2] * w[1]) * N[m] + (u[2] * w[0] - u[0] * w[2]) * N[m + 1] + (u[0] * w[1] - u[1] * w[0]) * N[m + 2] < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } }
      const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); q.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); q.setIndex(I); return q;
    });
  }
  build("guitarcase", function (g, C, name, row, o) {
    o = o || {}; const hex = o.hex != null ? o.hex : 0x2c2b30, D = 0.135, SEAM = 0.088, steel = S(0xb4b9be), steelD = S(0x6d7277), dark = S(0x101012), plush = S(0x5e1822), plushD = S(0x49121a), y = D / 2, z0 = 0.150, x0 = gcaseAt(z0);
    const latch = (z, up) => { const x = gcaseAt(z), t = Math.atan2(gcaseAt(z - 0.02) - gcaseAt(z + 0.02), 0.04), q = new THREE.Group(); q.position.set(x, up, z); q.rotation.y = t; g.add(q); bx(q, steelD, 0.004, 0.050, 0.034, 0.0012, 0, 0); bx(q, steel, 0.007, 0.030, 0.022, 0.0035, 0.002, 0); cy(q, steel, 0.0045, 0.0045, 0.026, 0.006, 0.014, 0, LZ, 0, 0, 8); };
    if (o.open) {
      const lid = new THREE.Group(); lid.position.x = -0.434; g.add(lid); put(g, gTray(SEAM), S(hex)); put(g, gTray(SEAM, 1), plush); put(lid, gTray(0.050), S(hex)); put(lid, gTray(0.050, 1), plush);
      soft(g, plushD, 0.150, 0.046, 0.140, 0.008, 0, 0.034, -0.190); bx(g, plush, 0.044, 0.003, 0.142, 0, 0.0565, -0.190); for (const z of [0.42, 0.02, -0.30]) cy(g, steelD, 0.006, 0.006, 0.060, -0.217, SEAM - 0.022, z + 0.0, LZ, 0, 0, 8);
      for (const z of [0.44, 0.05, -0.36]) latch(z, SEAM - 0.024);
      // what the street has given him: a few notes and some silver
      const N = o.open === true ? 5 : +o.open | 0, note = [S(0x7d8f74), S(0x8d9c82), S(0x72856c)], coin = [S(0xb9bdc2), S(0xa9793f), S(0xc8ccd0)], h = (k, m) => { const v = Math.sin(k * 127.1 + m * 311.7) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < N; i++) { const z = 0.03 + h(i, 1) * 0.40, x = (h(i, 2) - 0.5) * 1.3 * (gcaseAt(z) - 0.05); bx(g, note[i % 3], 0.066, 0.0012, 0.156, x, 0.0135 + i * 0.0022, z, (h(i, 4) - 0.5) * 0.07, h(i, 3) * 6.3, (h(i, 5) - 0.5) * 0.10); bx(g, note[(i + 1) % 3], 0.034, 0.0010, 0.050, x, 0.0144 + i * 0.0022, z, (h(i, 4) - 0.5) * 0.07, h(i, 3) * 6.3, (h(i, 5) - 0.5) * 0.10); }
      for (let i = 0; i < N * 3; i++) { const z = 0.00 + h(i, 6) * 0.44; cy(g, coin[i % 3], 0.0125, 0.0125, 0.0022, (h(i, 7) - 0.5) * 1.7 * (gcaseAt(z) - 0.03), 0.0145 + (h(i, 8) > 0.7 ? 0.004 : 0), z, 0, 0, 0, 8); }
      hold(g, { kg: 5.5, how: "arms", box: [0.86, 0.10, 1.17] }); return;
    }
    const R = GCASE.map((q) => ({ c: [0, y, q[0]], a: [q[1], 0, 0], b: [0, y, 0], e: 11 })), base = hex, worn = lt(hex, 0.30), piped = lt(hex, 0.12);
    put(g, gLoft("gcase" + hex, R, 20, { paint: (p, i, a) => (Math.abs(Math.abs(Math.sin(a)) - 0.72) < 0.2 ? (wave(p[0] * 9, p[2] * 7, 3) > 0.35 ? worn : piped) : base) }), vc());
    const rim = gcaseRim(-0.0008).filter((q, i) => i % 21 !== 2 && i % 21 !== 6 && i % 21 !== 10 && i % 21 !== 16), ring = rim.concat([rim[0]]); strap(g, steel, "gcase", ring.map((q) => [q[0], SEAM, q[1]]), 0.0075, 0.0026, ring.map((q) => [q[2], 0, q[3]])); strap(g, dark, "gcase2", ring.map((q) => [q[0], SEAM + 0.0002, q[1]]), 0.0016, 0.0034, ring.map((q) => [q[2], 0, q[3]]));
    for (const z of [0.44, 0.035, -0.08, -0.36]) latch(z, SEAM - 0.004);
    const h = x0 + 0.0440; tb(g, dark, "gcase", [[x0, y, z0 - 0.066], [x0 + 0.022, y, z0 - 0.066], [h - 0.004, y, z0 - 0.048], [h, y, z0 - 0.022], [h, y, z0 + 0.022], [h - 0.004, y, z0 + 0.048], [x0 + 0.022, y, z0 + 0.066], [x0, y, z0 + 0.066]], 0.0110, 14); for (const q of [-1, 1]) { bx(g, steelD, 0.005, 0.030, 0.034, gcaseAt(z0 + q * 0.066) + 0.0015, y, z0 + q * 0.066); cy(g, steel, 0.0125, 0.0125, 0.012, x0 + 0.017, y, z0 + q * 0.066, 0, 0, LZ, 10); }
    for (const z of [0.40, 0.26, -0.22, -0.46]) cy(g, dark, 0.009, 0.011, 0.007, -gcaseAt(z) - 0.0025, y, z, 0, 0, LZ, 8);
    // stuck on by its owner
    const T = D + 0.0004, cream = S(0xe6dec8), red = S(0xa3261f); cy(g, cream, 0.046, 0.046, 0.0010, 0.055, T, 0.335, 0, 0, 0, 20); cy(g, red, 0.038, 0.038, 0.0012, 0.055, T + 0.0002, 0.335, 0, 0, 0, 20); bx(g, cream, 0.012, 0.0014, 0.046, 0.055, T + 0.0004, 0.335, 0, 0.6, 0); bx(g, S(0xd0a02c), 0.062, 0.0010, 0.118, -0.082, T, 0.255, 0, 0.34, 0); bx(g, dark, 0.012, 0.0014, 0.094, -0.082, T + 0.0002, 0.255, 0, 0.34, 0); bx(g, dark, 0.008, 0.0014, 0.060, -0.066, T + 0.0002, 0.250, 0, 0.34, 0);
    bx(g, S(0x2d5f73), 0.070, 0.0010, 0.044, 0.040, T, 0.090, 0, -0.22, 0); bx(g, cream, 0.050, 0.0014, 0.008, 0.040, T + 0.0002, 0.090, 0, -0.22, 0); bx(g, S(0xcfcabd), 0.034, 0.0010, 0.125, -0.012, T, -0.380, 0, 0.05, 0); for (let i = 0; i < 4; i++) bx(g, dark, 0.012, 0.0013, 0.004 + (i % 2) * 0.004, -0.012 + (i % 2 ? 0.002 : -0.002), T + 0.0002, -0.425 + i * 0.026, 0, 0.3 - i * 0.2, 0);
    hold(g, { kg: 5.5, how: "hang", grip: [h, y, z0], r: 0.0110, up: [1, 0, 0], long: [0, 0, -1], box: [0.43, D, 1.17], mid: [0, y, 0] });      // (its lid to the street)
  });

  /* HOW THE REST IS HELD: the kinds modelled in city/itemassets.js, whose models have no word for it themselves. What is not
     here goes by its size: a big thing in the arms, a middling one under the arm, a small one in the fist or the fingertips. */
  const HELD = {
    banksack: { kg: 10, how: "arms", one: 1, round: 1, grip: [0, 0.325, 0], r: 0.040, up: [0, 1, 0], long: [0, 0, 1], box: [0.35, 0.44, 0.35], soft: 1 },
    toolbox: { kg: 9, how: "hang", grip: [0, 0.220, 0], r: 0.0115, up: [0, 1, 0], long: [0, 0, 1], box: [0.194, 0.18, 0.41] },
    ammo: { kg: 6, how: "hang", grip: [0, 0.192, 0], r: 0.0070, up: [0, 1, 0], long: [0, 0, 1], box: [0.10, 0.18, 0.28] },
    medkit: { kg: 2, how: "hang", grip: [-0.094, 0.050, 0], r: 0.0080, up: [-1, 0, 0], long: [0, 0, 1], box: [0.09, 0.17, 0.26] },
    firstaid: { kg: 1, how: "hang", grip: [0, 0.134, 0], r: 0.0070, up: [0, 1, 0], long: [1, 0, 0], box: [0.07, 0.13, 0.20] },
    boombox: { kg: 5, how: "hang", grip: [0, 0.268, -0.020], r: 0.0100, up: [0, 1, 0], long: [1, 0, 0], box: [0.12, 0.24, 0.46] },
    eguitar: { kg: 4, how: "arms", play: { neck: [0, 0.026, -0.300], r: 0.021, rest: [0, 0, 0.170], strings: [0.004, 0.047, 0.200] } }, aguitar: { kg: 2, how: "arms", play: { neck: [0, 0.085, -0.385], r: 0.022, rest: [0, 0, 0.190], strings: [0.004, 0.105, 0.150] } }, flattv: { kg: 14, how: "arms" }, amp: { kg: 12, how: "arms" }, speakers: { kg: 8, how: "arms" }, console: { kg: 3, how: "under" }, laptop: { kg: 2, how: "under" },
    waterbottle: { kg: 0.5, how: "neck", neck: [0, 0.170, 0], nr: 0.020, grip: [0, 0.075, 0], r: 0.033, box: [0.067, 0.211, 0.067], top: 0.211 },
    coffeecup: { kg: 0.4, how: "cup", grip: [0, 0.060, 0], r: 0.040, box: [0.093, 0.131, 0.093], top: 0.131 },
    sodacan: { kg: 0.35, how: "cup", grip: [0, 0.060, 0], r: 0.033, box: [0.066, 0.123, 0.066], top: 0.122 }, energycan: { kg: 0.3, how: "cup", grip: [0, 0.080, 0], r: 0.027, box: [0.054, 0.165, 0.054], top: 0.165 },
    drill: { kg: 1.6, how: "hang", grip: [0, 0.125, -0.020], r: 0.023, up: [0, 0, 1], long: [0, 1, 0], box: [0.08, 0.25, 0.22] },
    flashlight: { kg: 0.4, how: "torch" }, keycard: { kg: 0.01, how: "card", grip: [0, 0.0006, 0.034], box: [0.054, 0.003, 0.086], away: 1 }, key: { kg: 0.05, how: "card" }, newspaper: { kg: 0.2, how: "under" },
  };
  /* A small thing nobody wrote a grip for (entities/carry.js `fist`, `palm`): what a fist closes round stands in it, its
     thin way to the palm; what it does not lies on the open hand. */
  function inOneHand(kind, s, mid) {
    const by = [0, 1, 2].sort((a, b) => s[b] - s[a]), ax = (i, k) => [0, 1, 2].map((j) => (j === i ? k : 0)), half = s.map((v) => v / 2), thin = by[2], fits = s[thin] < 0.062;
    const h = { id: "one:" + kind + s.map((v) => ":" + Math.round(v * 500)).join(""), grip: mid, feel: [{ box: half, at: mid }] };
    if (fits && s[by[1]] < 0.12) return Object.assign(h, { how: "fist", up: ax(by[0], 1), back: ax(thin, 1), thick: half[thin] });
    const u = fits ? thin : 1, rest = by.filter((i) => i !== u); return Object.assign(h, { how: "palm", up: ax(u, 1), back: ax(rest[0], -1), thick: half[u], reach: half[rest[1]] });
  }
  CBZ.itemHold = function (kind, box) {
    const k = HELD[kind]; if (k && k.box) return k; if (!box) return k || null;
    const s = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z], big = Math.max(s[0], s[1], s[2]), kg = (k && k.kg) || Math.min(14, 0.02 + s[0] * s[1] * s[2] * 260), mid = [(box.max.x + box.min.x) / 2, (box.max.y + box.min.y) / 2, (box.max.z + box.min.z) / 2];
    const how = (k && k.how) || (big > 0.42 ? "arms" : big > 0.24 && Math.min(s[0], s[1], s[2]) > 0.02 ? "under" : big > 0.10 ? "" : "card");
    return Object.assign({ kg, how, box: s, mid, r: Math.min(s[0], s[1], s[2]) / 2, play: k && k.play }, how ? null : inOneHand(kind, s, mid));
  };

  CBZ.carryItems = { hardcase, holdall, pack, packRings, gLoft, gStrap, onRing, smooth, wave, print, AREA };
})();
