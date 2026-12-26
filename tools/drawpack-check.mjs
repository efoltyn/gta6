#!/usr/bin/env node
/* tools/drawpack-check.mjs: WHAT core/drawpack.js LEAVES OUT IS NEVER IN THE PICTURE.

   three's own renderer over tools/lib/fake-gl.mjs, with the buffers kept: each
   draw is read back off the "GPU" as a driver would read it, and compared with
   the owner's own arrays, one instance and one box at a time.

     every    anything in the lens and thick enough to see is drawn, once, where
              its owner put it and in its owner's colour, from 120 cameras
     few      and not much else (whole cells, and a margin for the next turn of the head)
     back     after the frame every array, count and index is the owner's again
     follow   a pool changed, grown, rewritten every frame, or moved is drawn so
     other    another camera, and a picture taken inside the frame, get it all
     gone     thrown away and drawn again; switched off

   node tools/drawpack-check.mjs     Exit 1 on any fault. No city, a second. */
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const gl = fakeGL({ parallel: false });
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.innerHeight = 844; globalThis.innerWidth = 390;
globalThis.WebGL2RenderingContext = globalThis.WebGL2RenderingContext || function () {};
Object.defineProperty(globalThis.WebGL2RenderingContext, Symbol.hasInstance, { value: (o) => o === gl, configurable: true });
const load = (f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
const CBZ = (globalThis.CBZ = { CONFIG: { DRAW_PACK: true }, deviceClass: "phone", isMobileDevice: true, game: { mode: "city" } });
load("src/vendor/three.r187.js"); const T = globalThis.THREE; load("src/core/instcull.js");

/* ---- a GPU that remembers -------------------------------------------------- */
let AB = null, vao = { el: null, at: {} }; const vao0 = vao, NAMES = ["position", "normal", "color", "instanceMatrix", "instanceColor", "aTile"], draws = [];
const LOC = { position: 0, normal: 1, color: 2, instanceMatrix: 3, instanceColor: 7, aTile: 8 }, TYPE = { position: gl.FLOAT_VEC3, normal: gl.FLOAT_VEC3, color: gl.FLOAT_VEC3, instanceMatrix: gl.FLOAT_MAT4, instanceColor: gl.FLOAT_VEC3, aTile: gl.FLOAT_VEC2 };
const par0 = gl.getProgramParameter; gl.getProgramParameter = (p, e) => (e === gl.ACTIVE_ATTRIBUTES ? NAMES.length : par0(p, e));
gl.getActiveAttrib = (p, i) => ({ name: NAMES[i], type: TYPE[NAMES[i]], size: 1 }); gl.getAttribLocation = (p, n) => (n in LOC ? LOC[n] : -1);
gl.bindVertexArray = (v) => { vao = v ? v._vao || (v._vao = { el: null, at: {} }) : vao0; };
gl.bindBuffer = (t, b) => { if (t === gl.ARRAY_BUFFER) AB = b; else if (t === gl.ELEMENT_ARRAY_BUFFER) vao.el = b; };
gl.vertexAttribPointer = (l) => { vao.at[l] = AB; }; gl.deleteBuffer = (b) => { b._dead = true; b.data = null; };
const bound = (t) => (t === gl.ARRAY_BUFFER ? AB : vao.el);
gl.bufferData = (t, d) => { const b = bound(t); b.data = typeof d === "number" ? new Uint8Array(d) : new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)); b.K = d.constructor; };
let subs = 0; gl.bufferSubData = (t, off, d, so, n) => { const b = bound(t), k = d.BYTES_PER_ELEMENT, s = new Uint8Array(d.buffer, d.byteOffset + (so || 0) * k, (n || d.length - (so || 0)) * k); if (off + s.length > b.data.length) throw new Error("written past the end of a buffer"); b.data.set(s, off); subs += s.length; };
const see = (b, K) => { if (!b || b._dead || !b.data) throw new Error("drawn from a buffer that is not there"); return new K(b.data.buffer, 0, b.data.length / K.BYTES_PER_ELEMENT); };
gl.drawElementsInstanced = (m, n, ty, off, k) => draws.push({ n, off, k, el: see(vao.el, Uint16Array), im: see(vao.at[3], Float32Array), ic: vao.at[7] && vao.at[7].data ? see(vao.at[7], Float32Array) : null, tl: see(vao.at[8], Float32Array) });
gl.drawElements = (m, n, ty, off) => draws.push({ n, off, k: 0, el: vao.el.K === Uint32Array ? see(vao.el, Uint32Array) : see(vao.el, Uint16Array) });

const canvas = fakeCanvas(gl), R = new T.WebGLRenderer({ canvas, context: gl }); R.setSize(390, 844, false);
const scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 390 / 844, 0.2, 3000); scene.add(new T.AmbientLight(0xffffff, 1));
Object.assign(CBZ, { renderer: R, scene, camera: cam }); load("src/core/drawpack.js");

let fails = 0, passes = 0; const ok = (c, n, i) => { c ? passes++ : fails++; if (!c || process.env.V) console.log((c ? "  ok   " : "  FAIL ") + n + (i ? "  (" + i + ")" : "")); };
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/* ---- a pool of boxes thick and thin, and a merged mesh of the same ----------- */
const N = 3000, geo = new T.BoxGeometry(1, 1, 1), pool = new T.InstancedMesh(geo, new T.MeshLambertMaterial(), N), M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(), col = new T.Color(), balls = [];
const lay = (im, i, o) => { v.set((rnd() - 0.5) * 420, rnd() * 40, (rnd() - 0.5) * 420); s.set(0.03 + rnd() * rnd() * 3, 0.03 + rnd() * 3, 0.03 + rnd() * rnd() * 3); if (o) v.add(o); q.setFromEuler(e.set(0, rnd() * 6, rnd() * 0.4)); im.setMatrixAt(i, M.compose(v, q, s)); const d = [s.x, s.y, s.z].sort((a, b) => a - b); return { x: v.x, y: v.y, z: v.z, r: Math.hypot(...d) / 2, t: d[1] }; };
for (let i = 0; i < N; i++) { balls[i] = lay(pool, i); pool.setColorAt(i, col.setRGB(i / N, (i % 97) / 97, (i % 31) / 31)); }
{ const a = new Float32Array(N * 2); for (let i = 0; i < N; i++) { a[i * 2] = i; a[i * 2 + 1] = -i; } geo.setAttribute("aTile", new T.InstancedBufferAttribute(a, 2)); }      // (and a third thing per instance)
scene.add(pool); const tile0 = geo.attributes.aTile;
const B = 2600, mp = new Float32Array(B * 72), mi = new Uint16Array(B * 36), boxes = [];
{ const b = new T.BoxGeometry(1, 1, 1), P = b.attributes.position.array, X = b.index.array; for (let i = 0; i < B; i++) { const c = [(rnd() - 0.5) * 110, rnd() * 30, (rnd() - 0.5) * 110], d = [0.05 + rnd() * rnd() * 6, 0.05 + rnd() * 2, 0.05 + rnd() * rnd() * 6]; for (let k = 0; k < 24; k++) for (let a = 0; a < 3; a++) mp[i * 72 + k * 3 + a] = c[a] + P[k * 3 + a] * d[a]; for (let k = 0; k < 36; k++) mi[i * 36 + k] = X[k] + i * 24; const z = d.slice().sort((p, r) => p - r); boxes[i] = { x: c[0] + 30, y: c[1], z: c[2] - 20, r: Math.hypot(...d) / 2, t: z[1] }; } }
const mg = new T.BufferGeometry(); mg.setAttribute("position", new T.BufferAttribute(mp, 3)); mg.setAttribute("normal", new T.BufferAttribute(new Float32Array(B * 72), 3)); mg.setIndex(new T.BufferAttribute(mi, 1));
const merged = new T.Mesh(mg, new T.MeshLambertMaterial()); merged.position.set(30, 0, -20); scene.add(merged); const mi0 = mi.slice();

const PH = 844 / 2 / Math.tan(Math.PI / 6), MIN = 0.5;
const must = (b, fr) => { const S = new T.Sphere(new T.Vector3(b.x, b.y, b.z), b.r); return fr.intersectsSphere(S) && b.t * PH > MIN * 1.001 * Math.max(0.5, S.center.distanceTo(cam.position) - b.r); };
const near = (b, fr) => { const S = new T.Sphere(new T.Vector3(b.x, b.y, b.z), b.r); return fr.intersectsSphere(S); };
const frustum = () => new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
const poolDraw = () => draws.find((d) => d.k > 0), meshDraw = () => draws.find((d) => !d.k);
function drawnOf(d, im, n) {      // which of the owner's instances were drawn: each must be one of them, whole
  const a = im.instanceMatrix.array, at = new Map(); for (let i = 0; i < n; i++) at.set(a[i * 16 + 12] + "," + a[i * 16 + 14], i); const out = new Set(); let odd = 0, hue = 0;
  for (let i = 0; i < d.k; i++) { const j = at.get(d.im[i * 16 + 12] + "," + d.im[i * 16 + 14]); if (j == null || out.has(j)) { odd++; continue; } for (let k = 0; k < 16; k++) if (d.im[i * 16 + k] !== a[j * 16 + k]) { odd++; break; } if (im.instanceColor) for (let k = 0; k < 3; k++) if (d.ic[i * 3 + k] !== im.instanceColor.array[j * 3 + k]) { hue++; break; } if (d.tl[i * 2] !== j || d.tl[i * 2 + 1] !== -j) hue++; out.add(j); }
  return { out, odd, hue };
}
const look = (x, y, z, yaw, pitch) => { cam.position.set(x, y, z); cam.rotation.set(pitch, yaw, 0, "YXZ"); cam.updateMatrixWorld(true); };
const shoot = () => { draws.length = 0; R.render(scene, cam); };
// (dividing has a little time a frame, and this machine may be busy: until nothing waits)
const settle = () => { for (let i = 0; i < 2000; i++) { shoot(); const st = CBZ.drawPack.stats(); if (i && !st.waiting && !st.waited) break; } };

look(0, 2, 0, 0, 0); settle();
let miss = 0, odd = 0, hue = 0, sent = 0, inside = 0, mMiss = 0, mOdd = 0, mSent = 0, mIn = 0, wrong = 0; const im0 = pool.instanceMatrix, ic0 = pool.instanceColor;
let yaw = 0, px = 0, pz = 0;
for (let f = 0; f < 120; f++) {
  if (f % 12 === 0) { yaw = rnd() * 6.28; px = (rnd() - 0.5) * 240; pz = (rnd() - 0.5) * 240; } else { yaw += (f % 24 < 12 ? 0.02 : 0.11); px += 0.4; }
  look(px, 1.6 + (f % 5) * 6, pz, yaw, -0.25 + (f % 7) * 0.08); shoot(); const fr = frustum(), d = poolDraw(), m = meshDraw();
  const D = d ? drawnOf(d, pool, N) : { out: new Set(), odd: 0, hue: 0 }; odd += D.odd; hue += D.hue; sent += D.out.size;
  for (let i = 0; i < N; i++) { if (near(balls[i], fr)) inside++; if (must(balls[i], fr) && !D.out.has(i)) miss++; }
  const got = new Uint16Array(B); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 3) { const b = (m.el[i] / 24) | 0; if (((m.el[i + 1] / 24) | 0) !== b || ((m.el[i + 2] / 24) | 0) !== b) mOdd++; got[b]++; }
  for (let i = 0; i < B; i++) { if (got[i] && got[i] !== 12) mOdd++; if (got[i]) mSent++; if (near(boxes[i], fr)) mIn++; if (must(boxes[i], fr) && !got[i]) mMiss++; }
  if (pool.instanceMatrix !== im0 || pool.instanceColor !== ic0 || pool.count !== N || geo.attributes.aTile !== tile0 || mg.index.array.length !== B * 36 || mg.drawRange.count !== Infinity) wrong++;
}
ok(!miss && inside > 4000, "every: each instance in the lens and thick enough is drawn", miss + " missing of " + inside + " in the lens over 120 cameras");
ok(!odd && !hue, "every: once, where its owner put it, with its owner's colour and tile", odd + " odd, " + hue + " in another's colour");
ok(!mMiss && !mOdd && mIn > 2000, "every: each box of the merged mesh, whole", mMiss + " missing, " + mOdd + " odd, of " + mIn);
ok(sent < inside * 3.5 && mSent < mIn * 2.7, "few: not much else is sent", (sent / inside).toFixed(2) + " and " + (mSent / mIn).toFixed(2) + " times what the lens holds, of " + ((N * 120) / inside).toFixed(1) + " and " + ((B * 120) / mIn).toFixed(1));
ok(!wrong, "back: the owner's arrays, count, index and range are his after every frame", wrong + " times not");
ok(mi.every((x, i) => x === mi0[i]), "back: the merged mesh's own index is untouched");
// a still camera sends nothing twice
{ look(10, 2, 10, 1, -0.1); shoot(); shoot(); const s0 = subs; for (let i = 0; i < 10; i++) shoot(); ok(subs === s0, "few: ten frames standing still send nothing", (subs - s0) + " bytes"); }
// rays start with the whole pool's bounds
{ pool.boundingSphere = null; shoot(); const S = pool.boundingSphere; let out = 0; for (const b of balls) if (S.center.distanceTo(v.set(b.x, b.y, b.z)) > S.radius + 0.01) out++; ok(!out, "back: a ray's bounds are measured on the whole pool", out + " outside"); }
/* ---- follow ---- */
const has = (i) => { const d = poolDraw(); return !!d && drawnOf(d, pool, pool.count).out.has(i); };
{ look(0, 2, 0, 0, 0); shoot(); balls[5] = { x: 0, y: 2, z: -20, r: 1, t: 1 }; pool.setMatrixAt(5, M.makeTranslation(0, 2, -20)); pool.instanceMatrix.needsUpdate = true; shoot(); ok(has(5), "follow: one moved into the lens is drawn there the same frame");
  pool.setMatrixAt(5, M.makeScale(0, 0, 0)); pool.instanceMatrix.needsUpdate = true; shoot(); ok(!has(5) && drawnOf(poolDraw(), pool, N).odd === 0, "follow: one shrunk to nothing is not"); balls[5].r = 0; balls[5].t = 0;
  pool.setMatrixAt(5, M.makeTranslation(0, 2, -20)); pool.instanceMatrix.needsUpdate = true; pool.setColorAt(5, col.setRGB(0.25, 0.5, 0.75)); pool.instanceColor.needsUpdate = true; shoot(); { const d = drawnOf(poolDraw(), pool, N); ok(d.out.has(5) && !d.hue, "follow: and its new colour"); }
  pool.count = 4; shoot(); { const d = poolDraw(); ok(!d || drawnOf(d, pool, 4).odd === 0, "follow: a shorter count draws no more than it has"); } pool.count = N; shoot(); ok(has(5), "follow: and grown again"); }
{ let bad = 0; for (let f = 0; f < 12; f++) { pool.setMatrixAt(5, M.makeTranslation(f - 6, 2, -20 - f)); pool.instanceMatrix.needsUpdate = true; shoot(); const d = poolDraw(), D = drawnOf(d, pool, N), fr = frustum(); if (!D.out.has(5) || D.odd || D.hue) bad++; for (let i = 6; i < N; i++) if (must(balls[i], fr) && !D.out.has(i)) { bad++; break; } } ok(!bad, "follow: rewritten every frame, it is right every frame", bad + " bad"); ok(CBZ.drawPack.stats().hot === 1, "follow: ... gathered one by one"); for (let f = 0; f < 100; f++) shoot(); ok(CBZ.drawPack.stats().hot === 0 && CBZ.drawPack.stats().pools === 1 && has(5), "follow: ... and in clusters again once it is left alone"); }
{ look(0, 2, 60, 0, 0); pool.position.set(0, 0, 500); pool.updateMatrixWorld(true); shoot(); const fr = frustum(); let lost = 0; const D = poolDraw() ? drawnOf(poolDraw(), pool, N) : { out: new Set() }; for (let i = 6; i < N; i++) if (must({ ...balls[i], z: balls[i].z + 500 }, fr) && !D.out.has(i)) lost++; ok(!lost, "follow: a pool that is moved takes its clusters with it", lost + " lost"); pool.position.set(0, 0, 0); pool.updateMatrixWorld(true);
  look(30, 2, 60, 0, 0); merged.position.x = 45; merged.updateMatrixWorld(true); shoot(); const f2 = frustum(), got = new Set(), m = meshDraw(); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 36) got.add((m.el[i] / 24) | 0); let l2 = 0; for (let i = 0; i < B; i++) if (must({ ...boxes[i], x: boxes[i].x + 15 }, f2) && !got.has(i)) l2++; ok(!l2 && got.size > 20, "follow: and so does a merged mesh", l2 + " lost of " + got.size); merged.position.x = 30; merged.updateMatrixWorld(true); }
{ look(30, 2, 60, 0, 0); shoot(); const n = meshDraw().n; mg.drawRange.count = 720; shoot(); ok(meshDraw().n === 720 && mg.drawRange.count === 720, "follow: an owner who draws part of his mesh draws that part", meshDraw().n + ""); mg.drawRange.count = Infinity; shoot(); ok(meshDraw().n === n, "follow: ... and then it is divided again");
  const P = mg.attributes.position, i7 = boxes.findIndex((b) => b.t > 1 && b.r < 4), was = boxes[i7]; for (let k = 0; k < 24; k++) P.array[(i7 * 24 + k) * 3 + 2] += 400; P.needsUpdate = true; look(was.x, was.y + 1, was.z + 420, 0, 0); shoot(); const m = meshDraw(); let got = 0; if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i++) if (((m.el[i] / 24) | 0) === i7) got++; ok(got === 36, "follow: a box its owner moved inside the mesh is drawn where it went", got / 3 + " of 12 triangles"); for (let k = 0; k < 24; k++) P.array[(i7 * 24 + k) * 3 + 2] -= 400; P.needsUpdate = true; shoot(); }
/* a small pool: no clusters, one by one, and nothing sent while it and the lens are still */
{ const g2 = new T.CylinderGeometry(0.5, 0.5, 1, 9), few = new T.InstancedMesh(g2, new T.MeshLambertMaterial(), 60), at = []; for (let i = 0; i < 60; i++) at[i] = lay(few, i); g2.setAttribute("aTile", new T.InstancedBufferAttribute(new Float32Array(120), 2)); scene.add(few); let bad = 0, sent2 = 0; const fd = () => draws.find((d) => d.k > 0 && d.n === g2.index.count);
  for (let f = 0; f < 60; f++) { look((f % 7) * 9, 2 + f % 3, 30 - f, f * 0.11, -0.1); if (f % 9 === 4) { few.setMatrixAt(3, M.makeTranslation(f, 2, -f)); few.instanceMatrix.needsUpdate = true; at[3] = { x: f, y: 2, z: -f, r: 0.87, t: 1 }; } shoot(); const fr = frustum(), d = fd(), got = new Set(); if (d) for (let i = 0; i < d.k; i++) for (let j = 0; j < 60; j++) if (d.im[i * 16 + 12] === Math.fround(few.instanceMatrix.array[j * 16 + 12]) && d.im[i * 16 + 14] === few.instanceMatrix.array[j * 16 + 14] && d.im[i * 16] === few.instanceMatrix.array[j * 16]) got.add(j); for (let j = 0; j < 60; j++) if (must({ ...at[j], r: at[j].r * 0.9 }, fr) && !got.has(j)) bad++; sent2 += got.size; }
  ok(!bad && sent2 > 60 && sent2 < 3000, "every: and in a small pool", bad + " missing, " + sent2 + " of 3600 sent"); shoot(); const s0 = subs; for (let i = 0; i < 5; i++) shoot(); ok(subs === s0, "few: which sends nothing standing still"); scene.remove(few); }
/* a flat sign, seen from its front, its back, and mirrored */
{ const sign = new T.Mesh(new T.PlaneGeometry(3, 1), new T.MeshBasicMaterial()), is = () => { scene.updateMatrixWorld(true); shoot(); return draws.some((d) => !d.k && d.n === 6); }; sign.position.set(0, 2, -15); scene.add(sign); look(0, 2, 0, 0, 0);
  const front = is(); sign.scale.x = -1; const mirrored = is(); sign.rotation.y = Math.PI; const backMirrored = is(); sign.scale.x = 1; const back = is(); sign.material.side = T.DoubleSide; const both = is(); sign.material.side = T.FrontSide; sign.rotation.y = 1.4; const slant = is();
  ok(front && mirrored && both && slant && !back && !backMirrored, "few: a sign seen from behind is not drawn; from its front, mirrored, two-sided or aslant it is", [front, mirrored, back, backMirrored, both, slant].join()); scene.remove(sign); }
/* ---- other ---- */
{ const feed = new T.PerspectiveCamera(60, 1, 0.2, 3000); feed.position.set(0, 2, 0); feed.updateMatrixWorld(true); draws.length = 0; R.render(scene, feed); ok(poolDraw().k === N && meshDraw().n === B * 36, "other: another camera is given all of it", poolDraw().k + " and " + meshDraw().n / 36); }
{ look(0, 2, 0, 0, 0); shoot(); const alone = poolDraw().k, mirror = new T.Mesh(new T.PlaneGeometry(4, 4), new T.MeshBasicMaterial()), feed = new T.PerspectiveCamera(60, 1, 0.2, 3000), rt = new T.WebGLRenderTarget(64, 64); mirror.position.set(0, 2, -4); mirror.renderOrder = -1; feed.position.set(0, 2, 0); feed.updateMatrixWorld(true); let inner = null, busy = false;
  mirror.onBeforeRender = function () { if (busy) return; busy = true; const keep = draws.splice(0); R.setRenderTarget(rt); R.render(scene, feed); R.setRenderTarget(null); inner = draws.splice(0); draws.push(...keep); busy = false; };
  scene.add(mirror); scene.updateMatrixWorld(true); shoot(); const outer = draws.filter((d) => d.k > 0); ok(inner && inner.find((d) => d.k > 0).k === N, "other: a mirror drawn inside the frame gets all of it"); ok(outer.length === 1 && outer[0].k === alone, "other: and the frame round it goes on with its own", outer.length && outer[0].k + " of " + alone); ok(pool.instanceMatrix === im0 && pool.count === N && mg.drawRange.count === Infinity, "back: after that too"); scene.remove(mirror); }
/* ---- late: a mesh that lets go of its arrays when the GPU has them, first drawn by somebody else ---- */
{ const g3 = mg.clone(); g3.setIndex(new T.BufferAttribute(mi0.slice(), 1)); g3._evictable = true; const drop3 = function () { this.array = null; }; g3.index.onUpload(drop3); g3.attributes.position.onUpload(drop3); g3.computeBoundingSphere(); const m3 = new T.Mesh(g3, merged.material); m3.position.copy(merged.position); merged.visible = false; scene.add(m3); scene.updateMatrixWorld(true);
  const feed = new T.PerspectiveCamera(60, 1, 0.2, 3000); feed.position.set(30, 5, 60); feed.updateMatrixWorld(true); R.render(scene, feed); const lost = g3.index.array === null && g3.attributes.position.array === null;
  look(30, 2, 60, 0, 0); settle(); const f3 = frustum(), got = new Map(), m = meshDraw(); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 3) { const b = (m.el[i] / 24) | 0; got.set(b, (got.get(b) || 0) + 1); } let miss3 = 0; for (let i = 0; i < B; i++) if (must(boxes[i], f3) && got.get(i) !== 12) miss3++;
  ok(lost && m && m.n < B * 36 && !miss3, "late: one whose arrays are gone after its first draw is divided all the same", (m && m.n / 36) + " of " + B + " boxes, " + miss3 + " missing");
  // a piece taken out of it by its place in the index (core/batch.js idxWrite, a building coming down), and put back
  const seen3 = () => { const m = meshDraw(), n = new Map(); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 3) if (m.el[i] !== m.el[i + 1]) { const b = (m.el[i] / 24) | 0; n.set(b, (n.get(b) || 0) + 1); } return n; };
  const ix3 = g3.index, i9 = [...got.keys()][5], was9 = ix3._cbzPkArr.slice(i9 * 36, i9 * 36 + 36); ok(ix3.array === null, "late: from outside it looks as it did: no corners, no index"); ix3._cbzPkArr.fill(i9 * 24, i9 * 36, i9 * 36 + 36); ix3.needsUpdate = true; shoot(); const n9 = seen3(); let lost9 = 0; for (const b of got.keys()) if (b !== i9 && n9.get(b) !== 12) lost9++;
  ok(!n9.has(i9) && !lost9, "late: a piece taken out by its place in the index is gone, that one and no other", lost9 + " others touched"); ix3._cbzPkArr.set(was9, i9 * 36); ix3.needsUpdate = true; shoot(); ok(seen3().get(i9) === 12, "late: and put back");
  draws.length = 0; R.render(scene, feed); ok(meshDraw().n === B * 36, "late: and another camera still gets it whole", meshDraw().n / 36 + ""); scene.remove(m3); merged.visible = true; }
/* ---- a new street: many at once, a little time a frame ---- */
{ const T0 = CBZ.drawPack.tune, was = [T0.poolMs, T0.meshMs], G = [], P = []; T0.poolMs = T0.meshMs = 0; const g5 = new T.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 6; i++) { const g = mg.clone(); g.setIndex(new T.BufferAttribute(mi0.slice(), 1)); const m = new T.Mesh(g, merged.material); m.position.set(i * 9, 0, -30 - i * 25); scene.add(m); G.push(m); const gi = g5.clone(); gi.setAttribute("aTile", new T.InstancedBufferAttribute(new Float32Array(1000), 2)); const im = new T.InstancedMesh(gi, merged.material, 500); im.at = []; for (let j = 0; j < 500; j++) im.at.push(lay(im, j)); scene.add(im); P.push(im); }
  merged.visible = pool.visible = false; scene.updateMatrixWorld(true); look(20, 2, 40, 0.1, -0.05);
  const whole = () => draws.reduce((a, d) => a + (d.k ? d.k * 36 : d.n), 0), all = 6 * B * 36 + 6 * 500 * 36;
  for (let f = 0; f < 5; f++) shoot(); ok(whole() === all && CBZ.drawPack.stats().waited === 12, "new street: with no time to divide them, all of them are drawn whole", whole() / 36 + " of " + all / 36);
  T0.poolMs = T0.meshMs = 0.05; let frames = 0, lost5 = 0; const fr = frustum(), bx = boxes.map((b) => ({ x: b.x - 45, y: b.y, z: b.z, r: b.r, t: b.t }));      // (boxes stand where merged stands: at x 45 now)
  for (; frames < 4000; frames++) { shoot();
    for (const im of P) { const need = im.at.filter((b) => must(b, fr)).length, got = draws.filter((d) => d.k > 0).reduce((a, d) => a + d.k, 0); if (got < need) lost5++; }
    const st = CBZ.drawPack.stats(); if (!st.waited && !st.waiting) break; }
  const got = draws.filter((d) => !d.k); let n5 = 0, m5 = 0; got.forEach((d) => { n5 += d.n / 36; });
  for (const m of G) for (const b of bx) if (must({ x: b.x + m.position.x, y: b.y, z: b.z + m.position.z - merged.position.z, r: b.r, t: b.t }, fr)) m5++;
  ok(frames > 2 && frames < 4000 && !lost5 && n5 >= m5 && n5 < m5 * 1.6 && whole() < all, "new street: a twentieth of a millisecond a frame gets through them, and nothing in the lens is missing meanwhile", frames + " frames, " + Math.round(whole() / 36) + " of " + all / 36 + " left, " + n5 + " boxes sent for " + m5 + " in the lens");
  ok(P.every((im) => im._cbzPk.C), "new street: a pool that waited is not taken for one that is rewritten"); [T0.poolMs, T0.meshMs] = was; for (const o of G.concat(P)) { scene.remove(o); o.geometry.dispose(); } merged.visible = pool.visible = true; }
/* ---- a piece that is out while the mesh is divided (a building entered, a wall carved: core/batch.js), and comes back ---- */
{ const g6 = mg.clone(), ix = new T.BufferAttribute(mi0.slice(), 1), P = g6.attributes.position; g6.setIndex(ix); g6._evictable = true; const at = (b) => ({ x: b.x - merged.position.x + 30, y: b.y, z: b.z, r: b.r, t: b.t });
  look(30, 2, 60, 0, 0); const fr = frustum(), vis = boxes.map((b, i) => i).filter((i) => must(at(boxes[i]), fr) && boxes[i].r < 3), A = vis[3], C = vis[9], keep = P.array.slice(A * 72, A * 72 + 72);
  P.array.fill(0, A * 72, A * 72 + 72); ix.array.fill(C * 24, C * 36, C * 36 + 36);
  const m6 = new T.Mesh(g6, merged.material); m6.position.set(30, 0, merged.position.z); scene.add(m6); merged.visible = false; scene.updateMatrixWorld(true); settle();
  const got = () => { const n = new Map(), m = meshDraw(); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 3) if (m.el[i] !== m.el[i + 1]) { const b = (m.el[i] / 24) | 0; n.set(b, (n.get(b) || 0) + 1); } return n; };
  const divided = !!g6._cbzPk && got().size < B; P.array.set(keep, A * 72); P.needsUpdate = true; ix.array.set(mi0.subarray(C * 36, C * 36 + 36), C * 36); ix.needsUpdate = true; shoot(); shoot(); const n = got();
  ok(divided && n.get(A) === 12 && n.get(C) === 12, "back: a piece that was out when its mesh was divided is drawn when it comes back", [divided, n.get(A), n.get(C)].join()); scene.remove(m6); merged.visible = true; }
/* ---- one that lets go of its corners without being marked as a merged tile: index and corners are gone together ---- */
{ const g7 = mg.clone(), drop = function () { this.array = null; }; g7.setIndex(new T.BufferAttribute(mi0.slice(), 1)); g7.index.onUpload(drop); g7.attributes.position.onUpload(drop); g7.computeBoundingBox(); g7.computeBoundingSphere(); const m7 = new T.Mesh(g7, merged.material); scene.add(m7); merged.visible = false; scene.updateMatrixWorld(true);
  look(0, 2, 60, 0, 0); settle(); ok(g7._cbzPk && g7.attributes.position.array === null && g7.index.array === null, "late: whoever asks for its triangles is told the same by the index as by the corners", [!!g7._cbzPk, g7.attributes.position.array === null, g7.index.array === null].join()); scene.remove(m7); merged.visible = true; }
/* ---- an ordinary mesh whose owner writes other triangles into its index (not pieces out and in, as a merged tile's) ---- */
{ const g8 = mg.clone(), ix = new T.BufferAttribute(mi0.slice(), 1); g8.setIndex(ix); g8.computeBoundingBox(); g8.computeBoundingSphere(); const m8 = new T.Mesh(g8, merged.material); m8.position.set(30, 0, merged.position.z); scene.add(m8); merged.visible = false; scene.updateMatrixWorld(true); look(30, 2, 60, 0, 0); settle();
  const fr = frustum(), at = (b) => ({ x: b.x - merged.position.x + 30, y: b.y, z: b.z, r: b.r, t: b.t }); let lost8 = 0; const divided = !!g8._cbzPk;
  for (let r = 1; r < 5; r++) { for (let i = 0; i < B; i++) ix.array.set(mi0.subarray(((i + r * 700) % B) * 36, ((i + r * 700) % B) * 36 + 36), i * 36); ix.needsUpdate = true; settle(); const n = new Set(), m = meshDraw(); if (m) for (let i = m.off / 2; i < m.off / 2 + m.n; i += 36) n.add((m.el[i] / 24) | 0); boxes.forEach((b, i) => { if (must(at(b), fr) && !n.has(i)) lost8++; }); }
  ok(divided && !lost8, "follow: an owner who writes other triangles into an ordinary mesh gets those", [divided, lost8].join()); scene.remove(m8); merged.visible = true; }
/* ---- gone ---- */
{ settle(); const n = poolDraw().k, m = meshDraw().n; mg.dispose(); pool.dispose(); settle(); ok(poolDraw() && poolDraw().k === n && meshDraw().n === m, "gone: given back to the GPU and drawn again", poolDraw() && poolDraw().k + " of " + n); }
{ CBZ.CONFIG.DRAW_PACK = false; shoot(); ok(poolDraw().k === N && meshDraw().n === B * 36, "gone: switched off, everything is as it was"); CBZ.CONFIG.DRAW_PACK = true; CBZ.deviceClass = "desktop"; shoot(); ok(poolDraw().k < N && meshDraw().n < B * 36, "gone: a desktop WebGL2 renderer is packed"); CBZ.CONFIG.DRAW_PACK = false; shoot(); ok(poolDraw().k === N && meshDraw().n === B * 36, "gone: a desktop switched off is not asked"); CBZ.CONFIG.DRAW_PACK = true; const wgl2 = R.capabilities.isWebGL2; R.capabilities.isWebGL2 = false; shoot(); ok(poolDraw().k === N, "gone: a desktop non-WebGL2 renderer is not asked"); R.capabilities.isWebGL2 = wgl2; CBZ.deviceClass = "phone"; }
console.log("  " + passes + " passed, " + fails + " failed"); process.exit(fails ? 1 : 0);
