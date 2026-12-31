#!/usr/bin/env node
/* tools/match.mjs — HOW FAR A MODEL IS FROM THE REAL THING, in metres.

   Lays a model's outline over the same view of a drawing (a three-view) or a
   photo cut out on a plain ground, and says how much of the two is common (IoU)
   and where the edges part, station by station. No browser, no GPU: ~2 s.
   The idea is SceneAnything's fit test (NVIDIA, arXiv 2611.25340: a part is only
   believed once its silhouette covers the footage's), with the segmentation
   networks left out: on a line drawing the outline is a flood fill.

   USAGE
     node tools/match.mjs <unit> <ref.png> --box x0,y0,x1,y1 [--view side|top|front]
          [--nose left|right|up|down] [--out overlay.png] [--rows 14] [--hide a,b]
     node tools/match.mjs --set          every pair in REFS below, one line each
     node tools/match.mjs --set animals [--only lion,war:lion]   the animals, against tools/refs/animals

     <unit>   an id of src/units/vehicles (b52, a400m, m1_abrams ...) or an animal: lion
              (as the city and Frontier have it), war:lion (NPC War's own body)
     --sex    female: the cow, the doe, the lioness (else the male with everything on)
     --box    the part of the picture with that one view and nothing else in it
              (left out: the whole picture)
     --nose   which way it points there (side and top)
     --mid    the picture row of the centre line: only what lies BELOW it is compared
              (a top view with one wing cut short)
     --ground the picture row of a drawn ground line, rubbed out first
     --hide   parts of the model by node name that the drawing leaves out
     --slab   only what lies within so many metres of the centre line (a side view
              without its wing)
     --tilt   degrees the model is turned nose-down first (a drawing in flight, a model
              parked on its tail wheel)
     --poly   "x,y x,y ..." the outline read off by eye, where the picture is no clean
              drawing (a photo, a blueprint on a grid); --mirror x for half of one

   OVERLAY  grey: both   red: only the model   blue: only the drawing
   IoU      above 0.90 the outline is the thing; under 0.80 somebody will notice
   TRUST    a drawing can be of another variant, or just badly drawn: its length to
            height (or span) is held against the unit's published figures first, and
            the line says so when they part by more than 5 %. Then only what both
            variants share can be learned from it.
   ANIMALS  no two stand alike, so the model is first made to stand as the picture's does
            (tools/lib/pose-fit.mjs turns its bones), then measured. "head 0.90" says the
            pictured one's head is a tenth smaller against the body. Believe what two or
            three pictures of the species say together. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { sandbox, ROOT } from "./lib/units-sandbox.mjs";
import { animals } from "./lib/animals-sandbox.mjs";
import { rig, fit, place as posed, paint, cover } from "./lib/pose-fit.mjs";

const REFS = [
  /* the B-52H itself: Minot AFB, public domain, dvidshub.net/graphic/13840 (1000 px wide). White lines on a blue grid, so
     its outline is read off point by point (side: body and fin; top: the starboard half, mirrored). 11.1 / 5.5 px a metre. */
  { unit: "b52", view: "side", nose: "left", slab: 1.6, hide: ["truck", "gdoor"], poly: [[64.5, 375], [68.3, 372.8], [73.3, 370.7], [80, 367.9], [85, 365.8], [88.3, 362.5], [94.2, 356.7], [100.8, 355.5], [108.3, 355.2], [182, 354.6], [475, 354.5], [489, 338], [542, 276], [575.5, 276], [559, 354.5], [603, 354.5], [603, 378], [403, 398], [245, 397.5], [182, 396.3], [108.3, 393.7], [98.3, 393], [88.3, 391.2], [80, 388], [73.3, 384.7], [68.3, 380.8]] },
  { unit: "b52", view: "top", nose: "up", mirror: 811.4, poly: [[811.4, 130.4], [815.7, 140], [818.1, 145], [819.1, 150], [819.4, 191.6], [869.4, 228.9], [869.4, 204], [885.2, 204], [885.2, 240.6], [915.4, 263.1], [915.4, 239.4], [931.4, 239.4], [931.4, 275.1], [938.6, 280.4], [941.3, 264.6], [944, 284.4], [967.4, 301.8], [966.6, 322], [819.4, 241.2], [819.4, 300], [817.4, 340.4], [823, 345], [852.6, 369.4], [853, 386], [815, 378], [813.9, 397.6], [811.4, 397.6]] },
  // public domain, commons.wikimedia.org File:Boeing_B-52_Stratofortress_3-view.svg (at 1920 px)
  { unit: "b52", ref: "tools/refs/b52.png", view: "side", nose: "left", box: [436, 1330, 1890, 1822], ground: 1815 },
  { unit: "b52", ref: "tools/refs/b52.png", view: "top", nose: "left", box: [462, 40, 1916, 1332], mid: 449 },
  /* the M1025 HMMWV's dimensioned drawing in TM 55-2320-280-14 (1988, approved for public release), read off a metre grid laid
     over it by its printed 130 in. wheelbase; 200 px a metre, the turret and its gun left out on both sides */
  { unit: "hmmwv", view: "side", nose: "left", hide: ["turret", "hull:black", "fx-smoke", "fx-glow"], poly: [[128, 320], [108, 320], [108, 308], [128, 308], [128, 290], [172, 288], [172, 224], [196, 218], [240, 202], [290, 190], [360, 185], [454, 184], [462, 70], [808, 68], [814, 88], [1060, 156], [1074, 168], [1078, 196], [1080, 284], [1086, 292], [1086, 312], [1094, 312], [1094, 320], [1086, 320], [1020, 320], [1022, 350], [1016, 384], [996, 414], [966, 434], [930, 440], [894, 434], [864, 414], [844, 384], [838, 350], [810, 340], [750, 350], [396, 350], [362, 348], [356, 384], [336, 414], [306, 434], [270, 440], [234, 434], [204, 414], [184, 384], [178, 350], [172, 320]] },
  /* the others: solid outlines (rotor blades rubbed out) of the three-views in two US Army recognition manuals, both
     "approved for public release; distribution is unlimited": fm- FM 44-80 (1996), tc- TC 3-01.80 (2017). */
  ...[["harrier", "noseGear|-gear|-main|-store", "fm-harrier-top up", "tc-harrier-top right", "fm-harrier-side", "tc-harrier-side", "fm-harrier-front"],
    ["f16", "noseGear|-gear|-main|-store", "fm-f16-top up", "fm-f16-side", "tc-f16-side", "fm-f16-front"],
    ["f15", "noseGear|-gear|-main|-store", "fm-f15-top up", "fm-f15-side", "fm-f15-front"],
    ["rafale", "-store", "tc-rafale-side right"],
    ["f35", "f35a-gear", "tc-f35-top right", "tc-f35-side", "tc-f35-front"],
    ["b2_spirit", "gear", "fm-b2-top up", "tc-b2-top up", "fm-b2-side", "fm-b2-front"],
    ["ah64_apache", "-rotor|-tail", "fm-ah64-top up", "fm-ah64-side left 5", "fm-ah64-front"],
    // ds- Desert Shield Armored Vehicle Recognition (US Army, 1990): the first M1 and M2, so what the later ones here carry on
    // top (weapon station, bustle rack, crew, aerials) counts against the model
    ["m1_abrams", "fx-", "ds-m1-side", "ds-m1-front"], ["bradley_ifv", "fx-", "ds-bradley-side", "ds-bradley-front"],
    ["uh60_black_hawk", "-rotor|-tailSpin", "fm-uh60-top up", "fm-uh60-side left 1.4", "fm-uh60-front"],
  ].flatMap(([unit, hide, ...views]) => views.map((q) => { const [f, nose = "left", tilt = 0] = q.split(" "); return { unit, ref: "tools/refs/vehicles/" + f + ".png", view: f.split("-").pop(), nose, tilt: +tilt, hide: hide.split("|") }; })),
];

// ---- the picture ---------------------------------------------------------------
function png(file) {
  const b = readFileSync(file); let i = 8, w = 0, h = 0, bits = 8, type = 0, pal = null; const parts = [];
  while (i < b.length) {
    const n = b.readUInt32BE(i), t = b.toString("latin1", i + 4, i + 8), d = b.subarray(i + 8, i + 8 + n); i += 12 + n;
    if (t === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bits = d[8]; type = d[9]; if (d[12]) throw new Error(file + ": interlaced PNG, save it plain"); }
    else if (t === "PLTE") pal = d; else if (t === "IDAT") parts.push(d);
  }
  if (bits !== 8) throw new Error(file + ": " + bits + " bits a channel, need 8");
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], raw = zlib.inflateSync(Buffer.concat(parts)), row = w * ch, px = new Uint8Array(row * h);
  for (let y = 0, p = 0; y < h; y++) {
    const f = raw[p++];
    for (let x = 0; x < row; x++, p++) {
      const a = x >= ch ? px[y * row + x - ch] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= ch && y ? px[(y - 1) * row + x - ch] : 0;
      let q = 0;
      if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1;
      else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[y * row + x] = raw[p] + q;
    }
  }
  // how dark each pixel is on white paper, 0..255
  const ink = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    let l, a = 255; const o = k * ch;
    if (type === 3) l = (pal[px[o] * 3] + pal[px[o] * 3 + 1] + pal[px[o] * 3 + 2]) / 3;
    else if (ch < 3) { l = px[o]; if (ch === 2) a = px[o + 1]; } else { l = (px[o] + px[o + 1] + px[o + 2]) / 3; if (ch === 4) a = px[o + 3]; }
    ink[k] = (255 - l) * a / 255;
  }
  return { w, h, ink };
}
// a mask is { w, h, m:Uint8Array }; +u to the right, +v DOWN
function cutOut(img, box, ground) {
  if (ground) for (let y = ground - 3; y <= ground + 3; y++) img.ink.fill(0, y * img.w, (y + 1) * img.w);
  const [x0, y0, x1, y1] = box, w = x1 - x0 + 2, h = y1 - y0 + 2, out = new Uint8Array(w * h), st = [0];
  const dark = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && img.ink[(y + y0 - 1) * img.w + x + x0 - 1] > 70;
  out[0] = 1;
  while (st.length) {
    const k = st.pop(), x = k % w, y = (k / w) | 0;
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (a >= 0 && b >= 0 && a < w && b < h && !out[b * w + a] && !dark(a, b)) { out[b * w + a] = 1; st.push(b * w + a); }
  }
  let m = new Uint8Array(w * h); for (let k = 0; k < m.length; k++) m[k] = out[k] ? 0 : 1;
  // a ground line, an aerial, a leader line: thinner than 5 px goes (open), then only the largest piece stays
  const step = (s, want) => { const d = new Uint8Array(s.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let hit = 0; for (let b = -2; b <= 2 && !hit; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b, v = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : s[Y * w + X]; if (v === want) { hit = 1; break; } } d[y * w + x] = hit ? want : 1 - want; } return d; };
  m = step(step(m, 0), 1);
  const id = new Int32Array(w * h); let best = 0, bn = 0, n = 0;
  for (let s = 0; s < m.length; s++) if (m[s] && !id[s]) {
    n++; let c = 0; id[s] = n; st.push(s);
    while (st.length) { const k = st.pop(); c++; for (const q of [k + 1, k - 1, k + w, k - w]) if (q >= 0 && q < m.length && m[q] && !id[q]) { id[q] = n; st.push(q); } }
    if (c > bn) { bn = c; best = n; }
  }
  for (let k = 0; k < m.length; k++) m[k] = id[k] === best ? 1 : 0;
  return { w, h, m };
}

// an outline given as points: filled at a size where a pixel of the drawing is four of ours
function drawn(P, mirror) {
  if (mirror) P = P.concat(P.map(([x, y]) => [2 * mirror - x, y]).reverse());
  const k = 4, xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), a = Math.min(...xs), b = Math.min(...ys), w = Math.ceil((Math.max(...xs) - a) * k) + 3, h = Math.ceil((Math.max(...ys) - b) * k) + 3, m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const Y = (y - 0.5) / k + b, c = [];
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; if ((p[1] <= Y) !== (q[1] <= Y)) c.push(p[0] + (Y - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); }
    c.sort((u, v) => u - v); for (let i = 0; i + 1 < c.length; i += 2) for (let x = Math.round((c[i] - a) * k) + 1; x <= Math.round((c[i + 1] - a) * k) + 1; x++) m[y * w + x] = 1;
  }
  return { w, h, m };
}

// ---- the model -----------------------------------------------------------------
const beastOf = (id, sex) => { const g = id.startsWith("war:") ? ZOO.war(id.slice(4), sex) : ZOO.wild(id, sex); if (!g) throw new Error("no such animal: " + id); g.updateMatrixWorld(true); g.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.update(); }); return g; };
const isUnit = (id) => ["harrier", "f16", "f15", "rafale"].includes(id) || existsSync(path.join(ROOT, "src/units/vehicles", id + ".js"));   // (the four share fighters.js)
let SB = null, ZOO = null;
function model(id, hide, slab, sex, tilt) {
  let root, THREE; const beast = !isUnit(id);
  if (beast) { THREE = ZOO.THREE; root = beastOf(id, sex); }
  else { SB = SB || sandbox({}); THREE = SB.THREE; const g = SB.CBZ.milModels.build(id); root = g && (g.group || g.root || g.mesh || g); }
  if (!root || !root.traverse) throw new Error("no such unit: " + id);
  if (tilt) root.rotation.x += tilt * Math.PI / 180;
  root.updateMatrixWorld(true); root.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.update(); });
  const tri = []; tri.dims = root.userData.aircraftDims || null;
  const v = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    for (let p = o; p; p = p.parent) if (p.visible === false || hide.some((h) => p.name && p.name.includes(h))) return;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (mt && mt.transparent && mt.opacity < 0.3) return;
    const pos = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pos.count;
    for (let c = 0; c < (o.isInstancedMesh ? o.count : 1); c++) {
      M.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(c, I); M.multiply(I); }
      const P = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) { if (o.getVertexPosition) o.getVertexPosition(k, v); else v.fromBufferAttribute(pos, k); v.applyMatrix4(M); P[k * 3] = beast ? -v.z : v.x; P[k * 3 + 1] = v.y; P[k * 3 + 2] = beast ? v.x : v.z; }   // (an animal's nose is +X)
      for (let k = 0; k < n; k++) { const j = (ix ? ix.getX(k) : k) * 3; tri.push(P[j], P[j + 1], P[j + 2]); if (slab && k % 3 === 2 && Math.max(Math.abs(P[j]), Math.abs(tri[tri.length - 6]), Math.abs(tri[tri.length - 9])) > slab) tri.length -= 9; }
    }
  });
  return tri;
}
// nose +Z, port +X, up +Y -> the drawing's right and down, in metres
const FRAME = {
  side: { left: (x, y, z) => [-z, -y], right: (x, y, z) => [z, -y] },
  top: { left: (x, y, z) => [-z, x], right: (x, y, z) => [z, -x], up: (x, y, z) => [-x, -z], down: (x, y, z) => [x, z] },
  front: { left: (x, y) => [x, -y], right: (x, y) => [x, -y] },
};
function outline(tri, f, ppm) {
  const P = []; let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let i = 0; i < tri.length; i += 3) { const [u, v] = f(tri[i], tri[i + 1], tri[i + 2]); P.push(u, v); a = Math.min(a, u); c = Math.max(c, u); b = Math.min(b, v); d = Math.max(d, v); }
  const w = Math.ceil((c - a) * ppm) + 3, h = Math.ceil((d - b) * ppm) + 3, m = new Uint8Array(w * h);
  for (let i = 0; i < P.length; i += 6) {
    const X = [0, 2, 4].map((k) => (P[i + k] - a) * ppm + 1), Y = [1, 3, 5].map((k) => (P[i + k] - b) * ppm + 1);
    const y0 = Math.max(0, Math.floor(Math.min(...Y))), y1 = Math.min(h - 1, Math.ceil(Math.max(...Y)));
    for (let y = y0; y <= y1; y++) {
      let l = 1e9, r = -1e9;
      for (let k = 0; k < 3; k++) { const q = (k + 1) % 3, s = Math.min(Y[k], Y[q]), t = Math.max(Y[k], Y[q]); if (y < s - 0.5 || y > t + 0.5) continue; const e = t - s < 1e-6 ? null : Math.max(0, Math.min(1, (y - Y[k]) / (Y[q] - Y[k]))); for (const x of e === null ? [X[k], X[q]] : [X[k] + (X[q] - X[k]) * e]) { l = Math.min(l, x); r = Math.max(r, x); } }
      for (let x = Math.max(0, Math.round(l)); x <= Math.min(w - 1, Math.round(r)); x++) m[y * w + x] = 1;
    }
  }
  return { w, h, m };
}

// ---- one over the other ----------------------------------------------------------
function bounds(s) { let a = s.w, b = s.h, c = -1, d = -1; for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.m[y * s.w + x]) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; }
function iou(A, B, dx, dy) { let i = 0, u = 0; const x0 = Math.min(0, dx), y0 = Math.min(0, dy), x1 = Math.max(A.w, B.w + dx), y1 = Math.max(A.h, B.h + dy); for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const a = at(A, x, y), b = at(B, x - dx, y - dy); if (a && b) i++; if (a || b) u++; } return i / u; }
const at = (s, x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h ? s.m[y * s.w + x] : 0;
const small = (s, n) => { const w = Math.ceil(s.w / n), h = Math.ceil(s.h / n), m = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = at(s, x * n + (n >> 1), y * n + (n >> 1)); return { w, h, m }; };
const pic = (o) => { const p = png(path.resolve(ROOT, o.ref)); if (!o.box || o.box.length !== 4) o.box = [0, 0, p.w - 1, p.h - 1]; return p; };
function compare(o) {
  const ref = o.poly ? drawn(o.poly, o.mirror) : cutOut(pic(o), o.box, o.ground), full = bounds(ref), tri = model(o.unit, o.hide || [], o.slab, o.sex, o.tilt), f = FRAME[o.view][o.nose || "left"];
  let U0 = 1e9, V0 = 1e9, U1 = -1e9; for (let i = 0; i < tri.length; i += 3) { const [u, v] = f(tri[i], tri[i + 1], tri[i + 2]); U0 = Math.min(U0, u); U1 = Math.max(U1, u); V0 = Math.min(V0, v); }
  const len = U1 - U0, px = full[2] - full[0], mid = o.mid ? o.mid - o.box[1] + 1 : 0;
  // is it a drawing of this thing at all? its proportions against the published ones
  const D = tri.dims, tall = o.view === "side" ? "height" : "span", real = D && D[tall] && D.length ? D.length / D[tall] : 0;
  const ratio = o.view === "front" ? 0 : /up|down/.test(o.nose) ? (full[3] - full[1] + 1) / (px + 1) : (px + 1) / (mid ? 2 * (full[3] - mid) : full[3] - full[1] + 1), trust = real && ratio && !o.slab ? { drawn: ratio, real, off: real / ratio - 1, tall } : null;
  if (mid) ref.m.fill(0, 0, mid * ref.w);
  const rb = bounds(ref);
  // same length first, then a few per cent either way and a nudge: the best cover there is (looked for at a quarter of the size)
  const N = Math.max(1, Math.round(px / 420)), rs = N > 1 ? small(ref, N) : ref, shapes = new Map();
  const shape = (k, n) => { const id = k.toFixed(5) + "/" + n; if (!shapes.has(id)) { const A = outline(tri, f, px / len * k / n); A.c = Math.round(-V0 * px / len * k / n + 1); if (mid) A.m.fill(0, 0, Math.min(A.h, A.c) * A.w); A.b = bounds(A); shapes.set(id, A); } return shapes.get(id); };
  const place = (k, dx, dy, n) => { const A = shape(k, n); return { A, X: Math.round((rb[0] + dx) / n - A.b[0]), Y: Math.round(mid ? mid / n - A.c : (rb[3] + dy) / n - A.b[3]) }; };
  let best = null;
  const tryAt = (k, dx, dy) => { const p = place(k, dx, dy, N), q = iou(rs, p.A, p.X, p.Y); if (!best || q > best.q) best = { q, k, dx, dy }; };
  // (an aerial or a wheel moves the corner it is set down by: a few rough places first, or the climb ends on a wrong hill)
  for (const k of [0.97, 1, 1.03]) for (let b = mid ? 0 : -9; b <= (mid ? 0 : 9); b++) tryAt(k, 0, b * 2 * N);
  for (let step = 32; step >= 2; step /= 2) for (let go = true, n = 0; go && n < 12; n++) { const q = best.q; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [1, 0, 1], [0, 0, 1], [-1, 0, 1], [1, 0, -1], [0, 0, -1], [-1, 0, -1]]) if (!(mid && b)) tryAt(best.k * (1 + c * step * 0.001), best.dx + a * step, best.dy + b * step); go = best.q > q + 1e-5; }
  const p = place(best.k, best.dx, best.dy, 1);
  return { ref, ppm: px / len * best.k, len, k: best.k, s: iou(ref, p.A, p.X, p.Y), trust, ...p };
}
// an animal: its bones turned first
function stand(o) {
  const ref = cutOut(pic(o), o.box, o.ground), g = beastOf(o.unit, o.sex), R = rig(g, ZOO.THREE, o.view); if (!R) return compare(o);
  const f = o.view === "top" ? "up" : o.nose === "right" ? 1 : -1, P = fit(R, ref, f), uv = posed(R, P, f, R.top); let a = 0, b = 0, c = ref.w, d = ref.h;
  for (let k = 0; k < uv.length; k += 2) { a = Math.min(a, uv[k]); c = Math.max(c, uv[k]); b = Math.min(b, uv[k + 1]); d = Math.max(d, uv[k + 1]); }
  const X = Math.floor(a) - 1, Y = Math.floor(b) - 1, A = { w: Math.ceil(c) - X + 2, h: Math.ceil(d) - Y + 2 }; A.m = new Uint8Array(A.w * A.h); for (let k = 0; k < uv.length; k += 2) { uv[k] -= X; uv[k + 1] -= Y; } paint(uv, R.tris, A.m, A.w, A.h, 1);
  return { ref, A, X, Y, ppm: P.k, len: R.L, k: 1, s: iou(ref, A, X, Y), pose: P, R, f };
}
function edges(s, x, y0, y1, oy) { let a = null, b = null; for (let y = y0; y < y1; y++) if (at(s, x, y - oy)) { if (a === null) a = y; b = y; } return [a, b]; }
function table(r, rows) {
  const { ref, A, X, Y, ppm } = r, y0 = Math.min(0, Y), y1 = Math.max(ref.h, A.h + Y), L = []; const x0 = Math.min(bounds(ref)[0], X), x1 = Math.max(bounds(ref)[2], X + A.w);
  const fine = r.len < 8 ? 3 : 2, m = (p) => p === null ? "   --" : (p >= 0 ? "+" : "") + p.toFixed(fine);
  for (let i = 0; i < rows; i++) { const x = Math.round(x0 + (i + 0.5) / rows * (x1 - x0)), a = edges(ref, x, y0, y1, 0), b = edges(A, x - X, y0, y1, Y); L.push("  " + ((x - x0) / ppm).toFixed(fine - 1).padStart(5) + " m   upper edge " + m(a[0] === null || b[0] === null ? null : (a[0] - b[0]) / ppm).padStart(6) + "   lower edge " + m(a[1] === null || b[1] === null ? null : (b[1] - a[1]) / ppm).padStart(6)); }
  return L.join("\n");
}
function overlay(r, file) {
  const { ref, A, X, Y } = r, x0 = Math.min(0, X) - 8, y0 = Math.min(0, Y) - 8, w = Math.max(ref.w, A.w + X) + 8 - x0, h = Math.max(ref.h, A.h + Y) + 8 - y0, raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = at(ref, x + x0, y + y0), b = at(A, x + x0 - X, y + y0 - Y), c = a && b ? [178, 182, 188] : b ? [222, 62, 48] : a ? [38, 104, 214] : [250, 250, 250]; raw.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const crc = (b) => { let c = -1; for (const q of b) { c ^= q; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ -1) >>> 0; };
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const H = Buffer.alloc(13); H.writeUInt32BE(w, 0); H.writeUInt32BE(h, 4); H[8] = 8; H[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", H), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

export { cutOut, png, compare, at, overlay, iou };
if (process.argv[1] && process.argv[1].endsWith("match.mjs")) await main();
async function main() {
const av = process.argv.slice(2), opt = (k, d) => { const i = av.indexOf("--" + k); return i < 0 ? d : av[i + 1]; };
const from = opt("set") === "animals" ? path.join(ROOT, "tools/refs/animals/index.json") : opt("set");
const list = av.includes("--set") && from && existsSync(from) ? JSON.parse(readFileSync(from, "utf8")) : REFS;
const jobs = av.includes("--set") ? list.filter((j) => !opt("only") || opt("only").split(",").includes(j.unit)) : [{ unit: av[0], ref: av[1] && !av[1].startsWith("--") && path.resolve(av[1]), slab: +opt("slab", 0), tilt: +opt("tilt", 0), sex: opt("sex"), mirror: +opt("mirror", 0), poly: av.includes("--poly") ? opt("poly").trim().split(/\s+/).map((p) => p.split(",").map(Number)) : null, view: opt("view", "side"), nose: opt("nose", "left"), box: (opt("box", "") || "").split(",").map(Number), mid: +opt("mid", 0), ground: +opt("ground", 0), hide: (opt("hide", "") || "").split(",").filter(Boolean) }];
if (!jobs.length || !jobs[0].unit || !jobs[0].poly && !jobs[0].ref) { console.log("node tools/match.mjs <unit> <ref.png> [--box x0,y0,x1,y1] [--view side|top|front] [--nose left|right|up|down] [--out o.png]   |   --set [list.json] [--only a,b]"); process.exit(2); }
if (jobs.some((j) => !isUnit(j.unit))) ZOO = await animals();
for (const [n, j] of jobs.entries()) {
  let r; try { r = isUnit(j.unit) || j.stiff ? compare(j) : stand(j); } catch (e) { console.log(j.unit + " " + j.view + "   " + e.message); continue; }
  const cm = r.len < 8, big = cm ? (r.ppm / 100).toFixed(2) + " px a cm" : r.ppm.toFixed(1) + " px a metre";
  console.log((j.unit + (j.sex ? " " + j.sex : "") + " " + j.view).padEnd(26) + " IoU " + r.s.toFixed(3) + "   (" + big + ", model " + r.len.toFixed(cm ? 2 : 1) + " m" + (r.pose ? ")   " + r.R.size.map((z) => z.key + " " + (r.pose.sz[z.key] || 1).toFixed(2)).join(", ") : ", scaled " + r.k.toFixed(3) + ")") + (j.ref && ZOO ? "  " + path.basename(j.ref) : "") + (r.trust && Math.abs(r.trust.off) > 0.05 ? "\n  CAREFUL: drawn " + r.trust.drawn.toFixed(2) + " times as long as its " + r.trust.tall + ", the real one is " + r.trust.real.toFixed(2) + ": another variant or a poor drawing" : ""));
  if (!av.includes("--set") || av.includes("-v")) console.log("  + the model reaches further out than the drawing, - it falls short\n" + table(r, +opt("rows", 14)));
  const out = opt("out", ""); if (out) overlay(r, jobs.length > 1 ? out.replace(/(\.png)?$/, "-" + (n + 1) + "-" + j.unit.replace(":", "_") + "-" + j.view + ".png") : out);
}
}
