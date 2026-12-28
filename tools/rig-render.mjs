#!/usr/bin/env node
/* tools/rig-render.mjs — LOOK AT A PERSON WITHOUT A BROWSER.

   The real rig (tools/lib/rig-vm.mjs's file list plus the wardrobe) built in
   plain node and drawn by a software renderer: perspective camera, z-buffer,
   per-pixel normals, textures (tools/lib/fake-canvas.mjs, with strokes and
   radial gradients added here), morph targets, a shadow map, the body
   material's look curve and its surface detail (world/materials.js), and the
   display curve the game's tone map amounts to. A page is a row of people:

     node tools/rig-render.mjs --who m:average,f:athletic --view front --frame chest --out a.png
       --who    build:physique[:hairStyle[:skin[:hair]]], comma separated;
                build m | f | <age> (a boy) | <age>f (a girl); the skins and
                hairs of tools/visual-presets/people-anatomy.mjs when unsaid
       --view   front threeq side threeqback back threeql (comma list = rows)
       --frame  body | figure | chest | face | hips | arm | play
       --fit    gym | swim | tee | long | <a wardrobe id: suit, police, ...>[+<worn kit>]
       --pose   rest | aim | gun | up | run | arms | flex | walk | stride | sit | squat | idle | gait:<m/s>:<s>
       --lod 2  the far tier;  --lod 3  the middle one (light body, real face on fewer lines);  --clay  one grey material (shape only);  --clay parts  a colour for every mesh
       --size WxH (per page row, default 1280x800);  --ss 2 supersampling

   Judge shape and shading here, then ask for the real engine once. */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { writePNG } from "./lib/soft-render.mjs";
import { fakeDocument, FakeCanvas } from "./lib/fake-canvas.mjs";

const ROOT = process.env.RIG_SRC ? new URL("file://" + process.env.RIG_SRC.replace(/\/?$/, "/")) : new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");

// ---- the canvas: strokes and radial gradients, for this process only -------
{
  const C = Object.getPrototypeOf(new FakeCanvas().getContext("2d"));
  C.stroke = function () {
    const hw = Math.max(0.5, this.lineWidth * Math.abs(this._tx[0]) / 2), save = this.fillStyle, W = this.canvas.width, H = this.canvas.height;
    this.fillStyle = this.strokeStyle;
    const hit = new Set();
    for (const p of this._path) for (let k = 0; k + 1 < p.length; k++) {
      const a = p[k], b = p[k + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
      for (let j = Math.max(0, Math.floor(Math.min(a[1], b[1]) - hw)); j <= Math.min(H - 1, Math.ceil(Math.max(a[1], b[1]) + hw)); j++)
        for (let i = Math.max(0, Math.floor(Math.min(a[0], b[0]) - hw)); i <= Math.min(W - 1, Math.ceil(Math.max(a[0], b[0]) + hw)); i++) {
          const t = Math.max(0, Math.min(1, ((i + 0.5 - a[0]) * dx + (j + 0.5 - a[1]) * dy) / L2));
          if (Math.hypot(i + 0.5 - a[0] - dx * t, j + 0.5 - a[1] - dy * t) <= hw) hit.add(j * W + i);
        }
    }
    for (const q of hit) this._plot(q % W, (q / W) | 0);
    this.fillStyle = save;
  };
  C.rotate = C.rotate || function () {};      // (a print's turned motifs are drawn unturned)
  const lin = C.createLinearGradient;
  C.createRadialGradient = function (x0, y0, r0, x1, y1, r1) {
    const c = this._p(x1, y1), s = Math.abs(this._tx[0]), g = lin.call(this, 0, 0, 1, 0), at = g.at.bind(g);
    g.x0 = 0; g.y0 = 0; g.x1 = 1; g.y1 = 0;
    g.at = (x, y) => at((Math.hypot(x - c[0], y - c[1]) - r0 * s) / Math.max(1e-6, (r1 - r0) * s), 0);
    return g;
  };
}

// ---- the world: the rig, and the wardrobe on it ----------------------------
const FILES = ["src/vendor/three.r187.js", "src/config.js", "src/world/materials.js", "src/systems/fphands.js",
  "src/entities/tattoo.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/gait.js", "src/entities/headwear.js", "src/entities/heritage.js",
  "src/city/clothes.js", "src/city/outfits.js", "src/entities/dutykit.js", "src/entities/wornkit.js", "src/city/armor.js", "src/systems/prisonoutfits.js"];
export function loadPeople(extra) {
  const ctx = vm.createContext({ console, Math, setTimeout, clearTimeout, performance });
  ctx.window = ctx; ctx.self = ctx;
  ctx.document = fakeDocument();
  ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  ctx.CBZ = { CONFIG: {}, game: { mode: "city" }, npcs: [], onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {} };
  ctx.CBZ.tattoo = { lazy: false };
  for (const f of FILES.concat(extra || [])) { let src; try { src = read(f); } catch (e) { if (process.env.RIG_SRC && e.code === "ENOENT") continue; throw e; } vm.runInContext(src, ctx, { filename: f }); }      // (an older tree has not every file)
  return ctx;
}

const MEN = [[0xd9a47a, 0x2a2018, "short"], [0xf0c39a, 0x7a4a2e, "crop"], [0x8a5a3a, 0x14100c, "buzz"], [0xc08a5a, 0x1a1410, "short"]];
const WOMEN = [[0xe6b48c, 0x3a2416, "long"], [0xf2cbb0, 0xb98a4a, "pony"], [0x8a5a3a, 0x14100c, "curly"], [0xc08a5a, 0x241810, "bun"]];
export function lookFor(spec, i, fit) {
  const p = spec.split(":"), [sx, yrs] = p[0].split("@"), kid = /^\d/.test(sx), f = /f$/.test(sx);      // (m@68:heavy : a heavy man of 68)
  const t = (f ? WOMEN : MEN)[i % 4], hex = (s, d) => (s ? parseInt(s, 16) : d);
  const c = { build: f ? "f" : "m", skin: hex(p[3], t[0]), hair: hex(p[4], t[1]), hairStyle: p[2] || t[2], shoes: 0x2b2b2b, stature: 1, eyeShape: p[5] ? +p[5] : undefined, nose: p[6] ? +p[6] : undefined };
  if (c.hairStyle === "bald") { c.bald = true; delete c.hairStyle; }
  if (kid) c.age = parseFloat(sx); else { c.physique = p[1] || "average"; if (yrs) c.age = +yrs; }
  const S = c.skin;
  if (kid && /^(swim|gym)$/.test(fit)) fit = "tee";      // (children are drawn in everyday clothes)
  if (fit === "swim") {
    Object.assign(c, { torso: S, collar: S, arms: S, waist: S, pelvis: S, legs: S, shins: S });
    if (f) Object.assign(c, { torso: 0x2a3a8a, pelvis: 0x2a3a8a }); else Object.assign(c, { pelvis: 0x1f3d4d, legs: 0x1f3d4d });
  } else if (fit === "gym") {
    if (f) Object.assign(c, { torso: 0x8a2f4a, collar: S, arms: S, waist: S, pelvis: 0x20242c, legs: 0x20242c, shins: S });
    else Object.assign(c, { torso: 0x34404c, collar: S, arms: S, pelvis: 0x1d2530, legs: 0x1d2530, shins: S });
  } else if (fit === "tank") Object.assign(c, { torso: f ? 0x8a4a3d : 0x34506a, collar: S, arms: S, legs: 0x39414f });
  else if (fit === "long") Object.assign(c, { torso: 0xd8dade, collar: 0xd8dade, arms: 0xd8dade, legs: 0x39414f });
  else Object.assign(c, { torso: 0xf2f2f2, collar: 0xf2f2f2, arms: 0xf2f2f2, legs: 0x39414f, shortSleeve: true });
  return c;
}
export function dress(CBZ, ch, fit) {
  const [id, kit] = fit.split("+");
  if (kit) { dress(CBZ, ch, id); if (CBZ.ARMOR_KITS && CBZ.ARMOR_KITS[kit]) CBZ.cityArmorDressPed({ char: ch }, [kit]); else CBZ.wornKit.wear(ch, kit); return; }      // (or armour: swat+swatVest)
  if (/^(gym|swim|tee|tank|long|flat)$/.test(fit)) return;
  if (fit === "teejeans") return dress(CBZ, ch, "trade:tee:84888e:3a4a66:denim.short");
  // (anything a shop's keeper may wear: trade:<cut>:<top>:<trousers>:<what else, by dots: denim.short.collar=f0ebe0>)
  if (fit.startsWith("trade:")) {
    const [, cut, top, leg, more] = fit.split(":"), t = parseInt(top, 16), c = { cut, tr: 1, torso: t, collar: t, arms: t, legs: parseInt(leg, 16), shoes: 0x2b2b2b };
    for (const k of (more || "").split(".")) { const [n, v] = k.split("="); if (n) c[n] = v == null ? 1 : /^[0-9a-f]{6}$/i.test(v) ? parseInt(v, 16) : isNaN(+v) ? v : +v; }
    const worn = c.worn; delete c.worn; CBZ.cityRecolorRig(ch, c, { id: "trade", colors: c, worn }); return;
  }
  if (fit === "street") { const c = { legs: 0x39414f, torso: 0xf2f2f2, collar: 0xf2f2f2, arms: 0xf2f2f2, shoes: 0x2b2b2b }; CBZ.cityRecolorRig(ch, c, { id: "civvies", colors: c, composite: { shirt: 0xf2f2f2, legs: 0x39414f, items: [] } }); return; }
  const suit = /^suit:(\d+)$/.exec(fit), rec = suit ? Object.assign({}, CBZ.cityOutfitCatalog().suit, { style: +suit[1] }) : CBZ.cityOutfitCatalog()[fit];      // (suit:3, one of its own cloths)
  if (!rec) throw new Error("no outfit " + fit);
  CBZ.cityRecolorRig(ch, rec.colors, rec);
}
export function pose(ch, name, CBZ) { posed(ch, name, CBZ); if (CBZ && CBZ.humanFlesh) CBZ.humanFlesh(ch); if (CBZ && CBZ.skirtFollow) for (let i = 0; i < 40; i++) CBZ.skirtFollow(ch, 1 / 60); }
function posed(ch, name, CBZ) {
  // the game's own standing, walking and running: idle | gait:<m/s>:<how long he has been at it, s>
  if (name === "idle" || /^gait:/.test(name)) { const [, v, t] = name.split(":"); for (let i = 0, n = Math.round((+t || 2) * 60); i < n; i++) CBZ.animChar(ch, +v || 0, 1 / 60); return; }
  const p = ch.parts, L = p.la, R = p.ra, lo = (q, x) => { q.userData.low.rotation.x = x; };
  if (name === "aim") { L.rotation.set(-1.45, 0, -0.35); lo(L, -0.25); R.rotation.set(-1.35, 0, 0.18); lo(R, -0.35); }
  // (a long gun at the shoulder: both arms forward and their pivots with them, as actorweapons.js holds one)
  else if (name === "gun") { L.rotation.set(-1.30, 0, -0.52); L.position.z = 0.24; lo(L, -0.30); R.rotation.set(-0.85, 0, 0.10); R.position.z = 0.14; lo(R, -1.05); }
  else if (name === "push") { for (const [a, s] of [[L, -1], [R, 1]]) { a.rotation.set(-1.30, 0, s * 0.10); lo(a, -0.55); } p.ll.rotation.x = -0.35; lo(p.ll, 0.30); p.rl.rotation.x = 0.28; lo(p.rl, 0.10); }
  // (one arm at an angle: f45 forward, s90 to the side, x across him)
  else if (/^[fs]\d+$/.test(name)) { const k = +name.slice(1) * Math.PI / 180; if (name[0] === "f") L.rotation.set(-k, 0, 0); else L.rotation.set(0, 0, k); lo(L, -0.12); }
  else if (name === "x") { L.rotation.set(-1.25, 0, -0.85); lo(L, -0.9); }
  else if (name === "up") { L.rotation.set(-2.9, 0, 0.25); R.rotation.set(-2.9, 0, -0.25); lo(L, -0.2); lo(R, -0.2); }
  else if (name === "run") { L.rotation.x = 0.85; lo(L, -1.5); R.rotation.x = -0.75; lo(R, -1.6); p.ll.rotation.x = -0.9; lo(p.ll, 1.1); p.rl.rotation.x = 0.45; lo(p.rl, 0.5); }
  else if (name === "walk") { L.rotation.x = 0.34; lo(L, -0.25); R.rotation.x = -0.38; lo(R, -0.35); p.ll.rotation.x = -0.45; lo(p.ll, 0.15); p.rl.rotation.x = 0.36; lo(p.rl, 0.2); }
  else if (name === "arms") { L.rotation.z = 1.25; R.rotation.x = -1.35; R.rotation.z = -0.12; }
  else if (name === "sit") { for (const s of [1, -1]) { const l = s > 0 ? p.rl : p.ll, a = s > 0 ? R : L; l.rotation.x = -1.5; l.rotation.z -= s * 0.02; lo(l, 1.5); a.rotation.x = -0.55; lo(a, -0.75); } }
  else if (name === "squat") { for (const s of [1, -1]) { const l = s > 0 ? p.rl : p.ll, a = s > 0 ? R : L; l.rotation.x = -1.75; l.rotation.z += s * 0.22; lo(l, 2.05); if (l.userData.foot) l.userData.foot.rotation.x = -0.30; a.rotation.x = -1.35; lo(a, -0.3); }
    const P = ch.profile, hy = p.ll.position.y; ch.body.rotation.x = 0.42; ch.body.position.y += hy * (1 - Math.cos(0.42)); ch.body.position.z -= hy * Math.sin(0.42);      // (about the hips)
    ch.model.position.y -= P.legUp * (1 - Math.cos(1.75)) + P.legLo * (1 - Math.cos(0.30)); }
  else if (name === "stride") { p.ll.rotation.x = -0.62; lo(p.ll, 0.35); p.rl.rotation.x = 0.42; lo(p.rl, 0.35); L.rotation.x = 0.5; lo(L, -0.35); R.rotation.x = -0.5; lo(R, -0.45); }
  else if (name === "flex") { L.rotation.z = 1.45; lo(L, -1.9); R.rotation.x = -0.5; lo(R, -1.5); }
}

// ---- the picture ------------------------------------------------------------
const LK = [0.1091, 2.0307, -6.4759, 9.4101, -4.0739];
const look = (c) => { c = Math.max(0, Math.min(1, c)); return c * (LK[0] + c * (LK[1] + c * (LK[2] + c * (LK[3] + LK[4] * c)))); };
const INV = new Float32Array(1025);              // look^-1: the display curve at the reference light (0.7)
{ let j = 0; for (let i = 0; i <= 1024; i++) { const v = i / 1024; while (j < 4096 && look(j / 4096) < v) j++; INV[i] = j / 4096; } }
const show = (v) => { v /= 0.7; if (v > 0.8) v = 0.8 + 0.2 * (1 - Math.exp(-(v - 0.8) / 0.2)); return INV[Math.max(0, Math.min(1024, Math.round(v * 1024)))]; };

function gather(THREE, root, clay) {
  const out = [], v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p; p = p.parent) if (p.visible === false) return;
    const g = o.geometry, A = g.attributes, pos = A.position, m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!pos || !m || (m.transparent && m.opacity < 0.05)) return;
    if (o.onBeforeRender) try { o.onBeforeRender(); } catch (_) {}
    const cnt = pos.count, W = new Float32Array(cnt * 3), N = new Float32Array(cnt * 3), O = new Float32Array(cnt * 3);
    const inf = o.morphTargetInfluences, mp = g.morphAttributes && g.morphAttributes.position, mn = g.morphAttributes && g.morphAttributes.normal;
    nm.getNormalMatrix(o.matrixWorld);
    const e = o.matrixWorld.elements, sc = [0, 4, 8].map((k) => Math.hypot(e[k], e[k + 1], e[k + 2])), axes = [0, 4, 8].map((k, j) => [e[k] / sc[j], e[k + 1] / sc[j], e[k + 2] / sc[j]]);
    for (let i = 0; i < cnt; i++) {
      v.fromBufferAttribute(pos, i); O[i * 3] = v.x * sc[0]; O[i * 3 + 1] = v.y * sc[1]; O[i * 3 + 2] = v.z * sc[2];
      if (A.normal) n.fromBufferAttribute(A.normal, i); else n.set(0, 0, 1);
      if (inf && mp) for (let k = 0; k < mp.length; k++) if (inf[k]) {
        v.x += mp[k].getX(i) * inf[k]; v.y += mp[k].getY(i) * inf[k]; v.z += mp[k].getZ(i) * inf[k];
        if (mn && mn[k]) { n.x += mn[k].getX(i) * inf[k]; n.y += mn[k].getY(i) * inf[k]; n.z += mn[k].getZ(i) * inf[k]; }
      }
      v.applyMatrix4(o.matrixWorld); n.applyMatrix3(nm).normalize();
      W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; N[i * 3] = n.x; N[i * 3 + 1] = n.y; N[i * 3 + 2] = n.z;
    }
    const idx = g.index ? g.index.array : null, nI = idx ? idx.length : cnt;
    const I = new Uint32Array(nI); for (let i = 0; i < nI; i++) I[i] = idx ? idx[i] : i;
    const img = m.map && m.map.image && typeof m.map.image._data === "function" ? m.map.image : null;
    // (--clay parts: every mesh a colour of its own)
    const grey = clay === "parts" ? [0.35 + 0.6 * ((out.length * 0.618) % 1), 0.35 + 0.6 * ((out.length * 0.381 + 0.3) % 1), 0.35 + 0.6 * ((out.length * 0.236 + 0.6) % 1)] : [0.72, 0.70, 0.68];
    out.push({ W, N, O, I, axes, name: o.name, col: clay ? grey : m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1], img: clay && !(m.alphaTest > 0) ? null : img, clay,
      uv: A.uv, fx: A.bodyFx || null, vc: m.vertexColors ? A.color : null, at: m.alphaTest || 0, ds: m.side === 2, look: !!m._cbzLook, mat: m,
      spec: m.isMeshPhongMaterial ? [m.specular.r, m.shininess] : null, flip: !(m.map && m.map.flipY === false), cast: o.castShadow });
  });
  return out;
}

// (the vm's globals sit behind an interceptor, and this runs a million times a
// picture: rebuild the function out here, from its own source)
let _det = null, _detSrc = null;
function localDetail(fn) {
  if (_detSrc === fn) return _det;
  const src = read("src/world/materials.js"), a = src.indexOf("  (function () {                                      // the same arithmetic"), b = src.indexOf("  })();", a);
  const CBZ = {};
  try { new Function("CBZ", src.slice(a, b + 7))(CBZ); } catch (_) {}
  _detSrc = fn;
  return (_det = CBZ.bodyDetailJS || fn);
}

/* draw(THREE, scene, cam, {w, h, ss, clay, shadow}) -> Buffer (rgb).
   cam: {pos, at, fov (vertical, degrees)}. Lights are the anatomy studio's. */
export function draw(THREE, scene, cam, o) {
  const ss = o.ss || 2, w = o.w * ss, h = o.h * ss;
  const M = gather(THREE, scene, o.clay);
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const DET = o.detail && localDetail(o.detail), cutHair = DET && DET.cut;                          // world/materials.js CBZ.bodyDetailJS: the shader's surface detail, in js
  const amb = o.amb != null ? o.amb : 0.36;
  const LTS = o.lights || [[nrm([1.8, 4, 5]), 0.50, [1, 1, 1]], [nrm([-2.5, 2.5, -2]), 0.20, [0.75, 0.83, 1]]];
  const raster = (view, W, H, z, id, b1, b2) => {
    for (let mi = 0; mi < M.length; mi++) {
      const m = M[mi]; if (!id && !m.cast) continue;
      const n = m.W.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
      for (let i = 0; i < n; i++) { const q = view(m.W[i * 3], m.W[i * 3 + 1], m.W[i * 3 + 2]); X[i] = q[0]; Y[i] = q[1]; Z[i] = q[2]; }
      const I = m.I;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2];
        if (Z[a] <= 0 || Z[b] <= 0 || Z[c] <= 0) continue;
        const ax = X[a], ay = Y[a], bx = X[b], by = Y[b], cx = X[c], cy = Y[c], ar = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (ar >= 0 && !m.ds && id) continue;                     // screen y is down: front faces wind negative
        if (Math.abs(ar) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const qx = px + 0.5, qy = py + 0.5;
          const u = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / ar, v = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / ar, s = 1 - u - v;
          if (u < 0 || v < 0 || s < 0) continue;
          const iz = u * Z[a] + v * Z[b] + s * Z[c], k = py * W + px;   // Z holds 1/depth (or a linear key for the shadow map)
          if (iz <= z[k]) continue;
          if (id) {
            const pu = u * Z[a] / iz, pv = v * Z[b] / iz;
            if (m.img && m.at > 0) {
              const s2 = 1 - pu - pv, uu = pu * m.uv.getX(a) + pv * m.uv.getX(b) + s2 * m.uv.getX(c), vv = pu * m.uv.getY(a) + pv * m.uv.getY(b) + s2 * m.uv.getY(c);
              if (tex(m, uu, vv)[3] < m.at) continue;
            }
            if (cutHair && m.mat._cbzHair && m.fx) {
              const s2 = 1 - pu - pv, A = m.fx.array, at = (j) => (pu * A[a * 4 + j] + pv * A[b * 4 + j] + s2 * A[c * 4 + j]) / 255, e = at(1);
              if (e > 0.02 && cutHair(e, [pu * m.uv.getX(a) + pv * m.uv.getX(b) + s2 * m.uv.getX(c), pu * m.uv.getY(a) + pv * m.uv.getY(b) + s2 * m.uv.getY(c)], Math.hypot(at(2) * 2 - 1, (at(3) * 255 - 128) / 63))) continue;
            }
            id[k] = mi * 2097152 + t / 3 + 1; b1[k] = pu; b2[k] = pv;
          }
          z[k] = iz;
        }
      }
    }
  };
  const tex = (m, u, v) => {
    const I = m.img, d = I._data(), W = I.width, H = I.height, r = m.mat.map.wrapS === 1000;
    if (r) u -= Math.floor(u); if (m.mat.map.wrapT === 1000) v -= Math.floor(v);
    let x = u * W - 0.5, y = (m.flip ? 1 - v : v) * H - 0.5; const x0 = Math.floor(x), y0 = Math.floor(y); x -= x0; y -= y0;
    const g = (i, j, k) => d[(Math.max(0, Math.min(H - 1, j)) * W + (r ? (i + W) % W : Math.max(0, Math.min(W - 1, i)))) * 4 + k] / 255;
    const q = []; for (let k = 0; k < 4; k++) q.push((g(x0, y0, k) * (1 - x) + g(x0 + 1, y0, k) * x) * (1 - y) + (g(x0, y0 + 1, k) * (1 - x) + g(x0 + 1, y0 + 1, k) * x) * y);
    return q;
  };
  // the camera
  const F = nrm(sub(cam.at, cam.pos)), Rt = nrm(crs(F, [0, 1, 0])), Up = crs(Rt, F), foc = h / 2 / Math.tan((cam.fov || 30) * Math.PI / 360);
  const view = (x, y, z) => { const p = [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]], d = dot(p, F); return d < 0.05 ? [0, 0, 0] : [w / 2 + dot(p, Rt) / d * foc, h / 2 - dot(p, Up) / d * foc, 1 / d]; };
  const zb = new Float32Array(w * h), id = new Float64Array(w * h), b1 = new Float32Array(w * h), b2 = new Float32Array(w * h);
  raster(view, w, h, zb, id, b1, b2);
  // the key light's shadow map
  const SM = 1400, sz = new Float32Array(SM * SM), K = LTS[0][0], sX = nrm(crs(K, [0, 1, 0])), sY = crs(sX, K);
  let sc = 1, so = [0, 0, 0];
  if (o.shadow !== false) {
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const m of M) for (let i = 0; i < m.W.length; i += 9) { const p = [m.W[i], m.W[i + 1], m.W[i + 2]], q = [dot(p, sX), dot(p, sY), dot(p, K)]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
    sc = (SM - 8) / Math.max(hi[0] - lo[0], hi[1] - lo[1]); so = [lo[0], lo[1], lo[2] - 1];
    raster((x, y, z) => { const p = [x, y, z]; return [4 + (dot(p, sX) - so[0]) * sc, 4 + (dot(p, sY) - so[1]) * sc, dot(p, K) - so[2]]; }, SM, SM, sz, null);
  }
  const lit = (p, nn) => {
    if (o.shadow === false) return 1;
    const q = [p[0] + nn[0] * 0.008, p[1] + nn[1] * 0.008, p[2] + nn[2] * 0.008], x = 4 + (dot(q, sX) - so[0]) * sc, y = 4 + (dot(q, sY) - so[1]) * sc, d = dot(q, K) - so[2] + 0.004;
    let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = Math.round(x + i * 2), b = Math.round(y + j * 2); s += a < 0 || b < 0 || a >= SM || b >= SM || sz[b * SM + a] <= d ? 1 : 0; }
    return s / 9;
  };
  const acc = new Float32Array(o.w * o.h * 3), bg = o.bg || [0.73, 0.735, 0.75];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const k = py * w + px, q = id[k]; let c;
    if (!q) { const g = 1 - 0.10 * Math.abs(py / h - 0.4); c = [bg[0] * g, bg[1] * g, bg[2] * g]; }
    else {
      const mi = Math.floor((q - 1) / 2097152), t = ((q - 1) % 2097152) * 3, m = M[mi], a = m.I[t], b = m.I[t + 1], cc = m.I[t + 2], u = b1[k], v = b2[k], s = 1 - u - v;
      const ip = (A, j) => u * A[a * 3 + j] + v * A[b * 3 + j] + s * A[cc * 3 + j];
      let N = nrm([ip(m.N, 0), ip(m.N, 1), ip(m.N, 2)]); const P = [ip(m.W, 0), ip(m.W, 1), ip(m.W, 2)], V = nrm(sub(cam.pos, P));
      if (m.ds && dot(N, V) < 0 && !m.mat._cbzHair) N = N.map((x) => -x);
      let col = m.col.slice();
      if (m.img) { const T = tex(m, u * m.uv.getX(a) + v * m.uv.getX(b) + s * m.uv.getX(cc), u * m.uv.getY(a) + v * m.uv.getY(b) + s * m.uv.getY(cc)); for (let j = 0; j < 3; j++) col[j] *= T[j]; }
      if (m.vc) { const g = (i, j) => (j === 0 ? m.vc.getX(i) : j === 1 ? m.vc.getY(i) : m.vc.getZ(i)); for (let j = 0; j < 3; j++) col[j] *= u * g(a, j) + v * g(b, j) + s * g(cc, j); }
      let sheen = 1;
      if (DET && (m.look || m.clay)) {
        const fx = m.fx ? [0, 1, 2, 3].map((j) => { const g = (i) => m.fx.array[i * m.fx.itemSize + j] / (m.fx.normalized ? 255 : 1); return u * g(a) + v * g(b) + s * g(cc); }) : [0, 0, 0, 0];
        const O = [ip(m.O, 0), ip(m.O, 1), ip(m.O, 2)], r = DET({ col, fx, O, N, V, axes: m.axes, hair: !!m.mat._cbzHair, uv: m.uv ? [u * m.uv.getX(a) + v * m.uv.getX(b) + s * m.uv.getX(cc), u * m.uv.getY(a) + v * m.uv.getY(b) + s * m.uv.getY(cc)] : null, up: Up, toCam: F.map((x) => -x) });
        col = r.col; if (r.N) N = r.N; sheen = r.rim || 1;
      }
      if (m.look || m.clay) col = col.map(look);
      const L = [amb, amb, amb]; let sp = 0;
      LTS.forEach((lt, li) => { const d = Math.max(0, dot(N, lt[0])) * lt[1] * (li === 0 ? lit(P, N) : 1); for (let j = 0; j < 3; j++) L[j] += d * lt[2][j];
        if (m.spec && d > 0) { const H = nrm([V[0] + lt[0][0], V[1] + lt[0][1], V[2] + lt[0][2]]); sp += m.spec[0] * Math.pow(Math.max(0, dot(N, H)), m.spec[1]) * (m.spec[1] + 2) / 8 * d; } });
      c = [0, 1, 2].map((j) => show(col[j] * L[j] * sheen + sp));
    }
    const ok = ((py / ss | 0) * o.w + (px / ss | 0)) * 3, f = 1 / (ss * ss);
    acc[ok] += c[0] * f; acc[ok + 1] += c[1] * f; acc[ok + 2] += c[2] * f;
  }
  const buf = Buffer.alloc(acc.length); for (let i = 0; i < acc.length; i++) buf[i] = Math.max(0, Math.min(255, Math.round(acc[i] * 255)));
  return buf;
}

export const YAW = { front: 0, threeq: -0.70, threeql: 0.70, side: -Math.PI / 2, threeqback: Math.PI - 0.75, back: Math.PI };
// --light side: one strong lamp from his left and a little above him, so that a shape shows (the default is a soft one from the front)
const from = (...a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
export const LIGHT = { side: { amb: 0.27, lights: [[from(4.2, 3.0, 1.9), 0.66, [1, 0.98, 0.95]], [from(-3.5, 1.6, 2.2), 0.13, [0.80, 0.87, 1]], [from(-1.5, 2.5, -4), 0.16, [0.80, 0.87, 1]]] } };
const FRAME = {        // [gap between people, camera y, look y, distance, fov, head-height alignment or null]
  body: [0.86, 1.02, 0.92, 4.4, 30, null], tall: [0.80, 0.98, 0.915, 3.55, 30, null], figure: [0.82, 1.20, 1.15, 3.2, 30, null], chest: [0.86, 1.46, 1.36, 2.3, 30, 1.62], arm: [0.7, 1.30, 1.22, 1.5, 30, 1.62],
  elbow: [0.62, 1.25, 1.14, 1.15, 30, 1.62], collar: [0.44, 1.50, 1.43, 0.95, 30, 1.60], throat: [0.30, 1.47, 1.405, 0.55, 30, 1.60], face: [0.42, 1.60, 1.585, 1.25, 30, 1.60], head: [0.40, 1.60, 1.60, 0.85, 30, 1.60], hips: [0.78, 0.98, 0.86, 2.4, 30, null], legs: [0.62, 0.62, 0.42, 1.75, 30, null], play: [0.95, 1.95, 1.05, 3.6, 42, null],
};
/* page(P, {who, views, frame, fit, pose, w, h, ...}) -> rgb of the stacked views */
export function page(P, o) {
  const { CBZ, THREE } = P, f = FRAME[o.frame] || FRAME.body, rows = [], fit = o.fit || "gym";
  const people = o.who.map((s, i) => {
    const ch = CBZ.makeCharacter(typeof s === "string" ? lookFor(s, i, fit) : s);
    dress(CBZ, ch, fit);
    if (o.pose) pose(ch, o.pose, P.CBZ);
    if (o.lod === 2) { ch.setHandLod(2); CBZ.human.faceLod(ch, false); }
    if (o.lod === 3) { ch.setHandLod(2); CBZ.human.faceMid(ch, true); }
    if (o.each) o.each(ch, i);
    return ch;
  });
  for (const vw of o.views) {
    const root = new THREE.Group();
    people.forEach((ch, i) => {
      ch.group.position.set((i - (people.length - 1) / 2) * f[0], 0, 0); ch.group.rotation.y = YAW[vw]; root.add(ch.group);
      root.updateMatrixWorld(true);
      if (f[5]) { const v = new THREE.Vector3(); ch.head.getWorldPosition(v); ch.group.position.y += f[5] - v.y; }
    });
    rows.push(draw(THREE, root, { pos: [0, f[1], f[3]], at: [0, f[2], 0], fov: f[4] }, { w: o.w, h: o.h, ss: o.ss, clay: o.clay, shadow: o.shadow, detail: CBZ.bodyDetailJS, amb: o.amb, lights: o.lights }));
  }
  return { rgb: Buffer.concat(rows), w: o.w, h: o.h * o.views.length, people };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = {}; for (let i = 2; i < process.argv.length; i++) if (process.argv[i].startsWith("--")) { const k = process.argv[i].slice(2); A[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[++i] : true; }
  const sz = String(A.size || "1280x800").split("x").map(Number);
  const r = page(loadPeople(), { who: String(A.who || "m:average,f:average").split(","), views: String(A.view || "front").split(","), frame: A.frame || "body", fit: A.fit || "gym", pose: A.pose, lod: +A.lod || 1, ...LIGHT[A.light], clay: A.clay === "parts" ? "parts" : !!A.clay, w: sz[0], h: sz[1], ss: +A.ss || 2 });
  writePNG(String(A.out || "rig.png"), r.w, r.h, r.rgb);
  console.log((A.out || "rig.png") + " " + r.w + "x" + r.h);
}
