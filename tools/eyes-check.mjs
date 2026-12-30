/* tools/eyes-check.mjs — EVERYBODY NEAR YOU HAS EYES, in plain Node.
   Eli, 2026-12-22, a robber two metres off on a phone: two black holes and no
   eyebrows (wave3/looks/rel7-frontier/face.jpg). The eyeballs were there; their
   picture was not. On a phone a painted canvas is emptied once it is on the GPU
   (core/texfree.js), and the crowd's sets (entities/pedinstance.js) copied the
   empty one for whoever came next with those eyes.

   The real rig, the real sets, the real sweep, on a GPU made of arrays: textures,
   framebuffers and blits that move real pixels. For every person it finds the
   picture his eyes would really sample (his place in a page, or his own texture),
   paints its whites green and its iris and pupil red, blacks out the rest of him,
   and draws his face: green and red must both be on the screen, in every mood that
   has its eyes open.
     node tools/eyes-check.mjs [--png dir]     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { draw, lookFor } from "./rig-render.mjs";            // (and with it the canvas' strokes and radial gradients)
import { writePNG } from "./lib/soft-render.mjs";
import { fakeDocument, FakeCanvas } from "./lib/fake-canvas.mjs";
// (every browser says how a canvas was asked for, and the sets copy one that is not read often ON the GPU: without this the check never went that way)
Object.getPrototypeOf(new FakeCanvas().getContext("2d")).getContextAttributes = function () { return { alpha: true, willReadFrequently: false }; };
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"), DIR = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null;
let clock = 0;
function world(device) {
  const ctx = vm.createContext({ console, Math, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {}, performance: { now: () => clock }, URLSearchParams, WeakRef });
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument(); ctx.navigator = { userAgent: "node" }; ctx.location = { search: "?device=" + device, href: "" };
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  ctx.CBZ = { CONFIG: {}, game: { mode: "city", state: "playing" }, npcs: [], onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {} };
  const run = (f) => vm.runInContext(read(f), ctx, { filename: f });
  ctx.CBZ.tattoo = { lazy: false };
  for (const f of ["src/vendor/three.r187.js", "src/config.js", "src/core/texfree.js", "src/world/materials.js", "src/systems/fphands.js", "src/entities/tattoo.js", "src/entities/footwear.js",
    "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js", "src/entities/headwear.js", "src/entities/heritage.js"]) run(f);
  const { CBZ, THREE } = ctx;
  CBZ.scene = new THREE.Scene(); CBZ.camera = new THREE.PerspectiveCamera(60, 0.5, 0.1, 300); CBZ.camera.position.set(0, 1.6, 6); CBZ.camera.updateMatrixWorld(true); CBZ.camera.updateProjectionMatrix();
  // ---- a GPU of arrays. A texture is { w, h, d }, bottom row first
  const K = {}; ["TEXTURE_2D", "RGBA", "UNSIGNED_BYTE", "FRAMEBUFFER", "READ_FRAMEBUFFER", "DRAW_FRAMEBUFFER", "COLOR_ATTACHMENT0", "FRAMEBUFFER_COMPLETE", "NEAREST", "LINEAR", "COLOR_BUFFER_BIT", "TEXTURE0", "SCISSOR_TEST",
    "UNPACK_FLIP_Y_WEBGL", "UNPACK_PREMULTIPLY_ALPHA_WEBGL", "UNPACK_ALIGNMENT", "TEXTURE_MIN_FILTER", "TEXTURE_MAG_FILTER", "TEXTURE_WRAP_S", "TEXTURE_WRAP_T", "CLAMP_TO_EDGE", "FRAMEBUFFER_BINDING", "READ_FRAMEBUFFER_BINDING", "DRAW_FRAMEBUFFER_BINDING"].forEach((k, i) => { K[k] = i + 1; });
  let bound = null, rfb = null, dfb = null; const copied = { n: 0, empty: 0 };
  const rows = (im) => { const w = im.width, h = im.height, d = new Uint8Array(w * h * 4); if (im.data) d.set(im.data.subarray ? im.data.subarray(0, d.length) : im.data); else if (im.getContext) { const c2 = im.getContext("2d"), s = Object.getPrototypeOf(c2).getImageData.call(c2, 0, 0, w, h).data; for (let y = 0; y < h; y++) d.set(s.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); } return { w, h, d }; };
  const gl = Object.assign({}, K, { createTexture: () => ({}), createFramebuffer: () => ({}), deleteFramebuffer() {}, pixelStorei() {}, texParameteri() {}, generateMipmap() {}, getParameter: () => null, checkFramebufferStatus: () => K.FRAMEBUFFER_COMPLETE,
    bindFramebuffer(t, f) { if (t === K.FRAMEBUFFER) rfb = dfb = f; else if (t === K.READ_FRAMEBUFFER) rfb = f; else dfb = f; },
    framebufferTexture2D(t, a, k, x) { const f = t === K.DRAW_FRAMEBUFFER ? dfb : rfb; if (f) f.t = x; },
    texImage2D(...a) { if (a.length === 6) { copied.n++; if (a[5].width * a[5].height <= 1) copied.empty++; } Object.assign(bound, a.length === 6 ? rows(a[5]) : { w: a[3], h: a[4], d: new Uint8Array(a[3] * a[4] * 4) }); },
    copyTexSubImage2D(k, l, xo, yo, x, y, w, h) { const s = rfb.t; for (let j = 0; j < h; j++) bound.d.set(s.d.subarray(((y + j) * s.w + x) * 4, ((y + j) * s.w + x + w) * 4), ((yo + j) * bound.w + xo) * 4); },
    blitFramebuffer(x0, y0, x1, y1, X0, Y0, X1, Y1) { const s = rfb.t, t = dfb.t; for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = Math.min(s.w - 1, x0 + Math.floor((x - X0 + 0.5) * (x1 - x0) / (X1 - X0))), j = Math.min(s.h - 1, y0 + Math.floor((y - Y0 + 0.5) * (y1 - y0) / (Y1 - Y0))); for (let c = 0; c < 4; c++) t.d[(y * t.w + x) * 4 + c] = s.d[(j * s.w + i) * 4 + c]; } } });
  const props = new WeakMap(), P = { get(t) { let p = props.get(t); if (!p) props.set(t, p = {}); return p; } };
  const upload = (t) => { const p = P.get(t); if (p.__webglInit && p.__version === t.version) return p; const im = t.image; if (!im) return p; if (!p.__webglTexture) { p.__webglTexture = {}; t.addEventListener("dispose", () => { props.delete(t); }); } Object.assign(p.__webglTexture, rows(im)); p.__webglInit = true; p.__version = t.version; if (t.onUpdate) t.onUpdate(t); return p; };
  CBZ.renderer = { domElement: { width: 780, height: 1688, clientHeight: 844 }, capabilities: { isWebGL2: true, maxTextureSize: 4096 }, properties: P, getContext: () => gl, initTexture: upload,
    state: { activeTexture() {}, bindTexture(k, x) { bound = x; }, unbindTexture() { bound = null; }, enable() {}, disable() {}, pixelStorei() {}, bindFramebuffer(t, f) { gl.bindFramebuffer(t, f); } },
    copyTextureToTexture(s, T, r, at) { const t = P.get(T).__webglTexture, im = s.image; for (let j = 0; j < im.height; j++) t.d.set(im.data.subarray(j * im.width * 4, (j + 1) * im.width * 4), ((at.y + j) * t.w + at.x) * 4); } };
  for (const f of ["src/core/matrixskip.js", "src/entities/moves.js", "src/entities/gait.js", "src/systems/facial.js", "src/entities/pedinstance.js"]) run(f);
  // (config.js keeps the game's own list of what runs always: these three files are what is on it here)
  const always = (CBZ.always || []).slice().sort((a, b) => a.order - b.order);
  if (!always.some((u) => u.order === 96) || !always.some((u) => u.order === 88)) { console.log("FAIL the faces and the sets do not run in this check"); process.exit(1); }
  const HIDE = 1 << CBZ.PED_INST_LAYER; CBZ.cityPeds = [];
  /* one frame: everything that runs always, then the picture. Whoever is not in a
     set is drawn by himself, which is when his textures go up */
  const frame = (n) => { for (let k = 0; k < (n || 1); k++) { clock += 33; CBZ.now = clock; CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1; for (const u of always) u.fn(0.033);
    CBZ.scene.updateMatrixWorld(); if (CBZ.scene.onBeforeRender) CBZ.scene.onBeforeRender(CBZ.renderer, CBZ.scene, CBZ.camera, null); CBZ.scene.traverseVisible((o) => { if (o.isMesh && o.layers.mask !== HIDE && o.material && o.material.map && !(o.isInstancedMesh && !o.count)) upload(o.material.map); }); if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender(CBZ.renderer, CBZ.scene, CBZ.camera); } };
  // the picture this part of him samples, top row first, as big as his piece of it
  const sampled = (m) => { const r = m._pinst, map = m.material.map; if (!map) return null; let T, u;
    if (m.layers.mask === HIDE && r && r.ps) { T = P.get(r.ps.page.tex).__webglTexture; const q = r.slot * 4, a = r.pool.uv.array; u = [a[q], a[q + 1], a[q + 2], a[q + 3]]; } else { T = upload(map).__webglTexture; u = [0, 0, 1, 1]; }
    const w = 64, d = new Uint8ClampedArray(w * w * 4); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = Math.min(T.w - 1, Math.floor((u[0] + (x + 0.5) / w * u[2]) * T.w)), j = Math.min(T.h - 1, Math.floor((u[1] + (1 - (y + 0.5) / w) * u[3]) * T.h)); for (let c = 0; c < 4; c++) d[(y * w + x) * 4 + c] = T.d[(j * T.w + i) * 4 + c]; } return { w, d }; };
  return { ctx, CBZ, THREE, frame, sampled, HIDE, copied };
}
const W = 220, H = 260, SEEN = 20;          // (the pixels of an eye that must be white, and iris, on a face this size)
function face(w, a, file) {
  const { THREE, CBZ } = w, ch = a.char, f = ch.face, swaps = [], black = new THREE.MeshBasicMaterial({ color: 0 });
  const put = (m, mat) => { const d = Object.getOwnPropertyDescriptor(m, "material"); if (d && d.get) { m.material = mat; return; } swaps.push([m, m.material]); m.material = mat; };
  const eyes = [f.eyeL, f.eyeR].map((m) => { const s = w.sampled(m); if (!s) return null; const d = new Uint8ClampedArray(s.d.length); let empty = 0;
    for (let i = 0; i < d.length; i += 4) { const l = (s.d[i] * 0.3 + s.d[i + 1] * 0.59 + s.d[i + 2] * 0.11) / 255; d[i + 3] = 255; if (s.d[i + 3] < 8) { d[i + 2] = 255; empty++; } else if (l > 0.52) d[i + 1] = 255; else d[i] = 255; }
    return { empty: empty / (s.w * s.w), mat: new THREE.MeshBasicMaterial({ color: 0xffffff, map: { image: { width: s.w, height: s.w, _data: () => d }, flipY: true, isTexture: true } }) }; });
  const head = new THREE.Vector3(); ch.group.updateMatrixWorld(true); ch.head.getWorldPosition(head); const yaw = ch.group.rotation.y, at = [head.x, head.y, head.z], pos = [head.x + Math.sin(yaw) * 0.62, head.y, head.z + Math.cos(yaw) * 0.62];
  if (file) {
    // (the picture shows what the GPU would sample too, never the canvas: that one is empty by design)
    const was = swaps.length;
    ch.group.traverse((o) => { if (!o.isMesh || !o.material || !o.material.map) return; const q = w.sampled(o); if (!q) return; const m = o.material.clone(); m.map = { image: { width: q.w, height: q.w, _data: () => q.d }, flipY: true, isTexture: true }; put(o, m); });
    writePNG(file, W, H, draw(THREE, ch.group, { pos, at, fov: 30 }, { w: W, h: H, ss: 2 }));
    while (swaps.length > was) { const [m, q] = swaps.pop(); m.material = q; }
  }
  ch.group.traverse((o) => { if (o.isMesh && o !== f.eyeL && o !== f.eyeR) put(o, black); }); eyes.forEach((e, i) => { if (e) put(i ? f.eyeR : f.eyeL, e.mat); });
  let px; try { px = draw(THREE, ch.group, { pos, at, fov: 30 }, { w: W, h: H, ss: 1, amb: 1, lights: [[[0, 0.6, 0.8], 0.001, [1, 1, 1]]] }); } finally { for (const [m, q] of swaps) m.material = q; }
  let white = 0, iris = 0, hole = 0; for (let i = 0; i < px.length; i += 3) { const r = px[i], g = px[i + 1], b = px[i + 2]; if (g > 70 && g > r * 1.5 && g > b * 1.5) white++; else if (r > 70 && r > g * 1.5 && r > b * 1.5) iris++; else if (b > 70 && b > r * 1.5 && b > g * 1.5) hole++; }
  // the brow: is there a stroke of it that the alpha test lets through?
  const bs = w.sampled(f.brow); let brow = 0; if (bs) for (let i = 3; i < bs.d.length; i += 4) if (bs.d[i] > 127) brow++;
  return { white, iris, hole, brow: bs ? brow / (bs.w * bs.w) : 1, noMap: eyes.some((e) => !e), paged: !!(f.eyeL._pinst && f.eyeL._pinst.ps && f.eyeL.layers.mask === w.HIDE) };
}
let bad = 0; const EYES = [0x4a2f1a, 0x3a5f7a, 0x4f6b3a, 0x2a1a10, 0x7a8a96, 0x6a4a22];
for (const device of ["phone", "desktop"]) {
  const w = world(device), { CBZ, THREE } = w; let n = 0;
  const arrive = (k) => { const L = []; for (let i = 0; i < k; i++) { const f = n % 2, ch = CBZ.makeCharacter(Object.assign({}, lookFor(f ? "f:average" : "m:average", n, "gym"), { eye: EYES[n % EYES.length], beard: n % 2 ? null : ["full", "goatee", "stubble", null][(n >> 1) % 4] })); ch.group.position.set((n % 6) - 2.5, 0, (n / 6 | 0) * -0.8); CBZ.scene.add(ch.group); const a = { char: ch, group: ch.group, pos: ch.group.position, state: "idle", hp: 100 }; CBZ.cityPeds.push(a); L.push(a); n++; } return L; };
  const judge = (name, L, moods) => {
    const all = [];
    for (const m of moods) {
      for (const a of L) CBZ.faceMood(a.char, m, 1, 9000);
      w.frame(25);
      // (anybody may be in a blink: up to four looks, a sixth of a second apart, and the best of them)
      const seen = L.map((a) => face(w, a)), shut = (e) => e.white < 5 || e.iris < SEEN || e.white + e.iris < 2 * SEEN;
      for (let k = 0; k < 3 && seen.some(shut); k++) { w.frame(5); L.forEach((a, i) => { if (shut(seen[i])) { const e = face(w, a); if (e.white + e.iris > seen[i].white + seen[i].iris) seen[i] = e; } }); }
      seen.forEach((e, i) => all.push(Object.assign(e, { who: i, mood: m })));
      if (DIR) face(w, L[0], `${DIR}/eyes-${device}-${name.replace(/\W+/g, "-")}-${m}.png`);
    }
    const no = all.filter((e) => e.white < 5 || e.iris < SEEN || e.white + e.iris < 2 * SEEN || e.hole > 4 || e.brow < 0.1 || e.noMap), lo = (k) => Math.min(...all.map((e) => e[k]));
    const through = all.filter((e) => e.paged).length;
    if (no.length || !through) bad++;
    console.log((no.length || !through ? "FAIL " : "ok   ") + device.padEnd(8) + name.padEnd(48), `${all.length} faces, ${through} out of a page${through ? "" : " (this proves nothing)"}; least white ${lo("white")} px, iris ${lo("iris")} px; ${no.length} without eyes${no.length ? ": " + JSON.stringify(no[0]) : ""}`);
  };
  const sweep = () => { for (let k = 0; k < 2; k++) { clock += 60000; w.frame(1); CBZ.texFreeSweepNow(); } w.frame(2); };
  // he is drawn by himself when he comes (he fades in; his parts have no set yet), and then joins the rest
  const comes = (k) => { const L = arrive(k); for (const a of L) a._pedFade = true; w.frame(2); for (const a of L) a._pedFade = null; w.frame(2); return L; };
  const first = comes(6); judge("the first six", first, ["n", "fear"]);
  sweep(); judge("the same six, their canvases given back", first, ["n"]);
  const more = comes(6); judge("six more, with the same eyes", more, ["n", "fear", "angry", "smile"]);
  for (const a of CBZ.cityPeds) a.char.setHandLod(2); w.frame(3); for (const a of CBZ.cityPeds) a.char.setHandLod(1); w.frame(3);
  judge("everybody after a change of body and back", CBZ.cityPeds, ["n"]);
  { // SIXTY COME AND GO, six at a time, a sweep between: every eye, brow and beard has a picture in it, wherever that picture is
    let seen = 0, paged = 0; const blank = [];
    for (let wave = 0; wave < 10; wave++) {
      for (const a of CBZ.cityPeds.splice(0, 6)) CBZ.scene.remove(a.group);
      comes(6); sweep();
      for (const a of CBZ.cityPeds) a.char.group.traverse((m) => { if (!m.isMesh || !(m.name === "eye" || m.name === "beard" || m === a.char.face.brow) || !m.material.map) return; const p = w.sampled(m); let full = 0; for (let i = 0; i < p.d.length; i += 4) if (p.d[i + 3] > 8 && p.d[i] + p.d[i + 1] + p.d[i + 2] > 40) full++; seen++; if (m._pinst && m._pinst.ps) paged++; if (full < 0.05 * p.w * p.w) blank.push((m.name || "brow") + " of wave " + wave); });
    }
    const good = !blank.length && !w.copied.empty && w.copied.n > 0 && paged > 0; if (!good) bad++;
    console.log((good ? "ok   " : "FAIL ") + device.padEnd(8) + "sixty more come and go".padEnd(48), `${seen} eyes, brows and beards looked at, ${paged} out of a page, ${blank.length} blank${blank.length ? " (" + blank[0] + ")" : ""}; ${w.copied.n} pictures copied on the GPU, ${w.copied.empty} of them empty${w.copied.n ? "" : " (no copy made on the GPU: the way it went wrong was not taken)"}`);
  }
}
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok"); process.exit(bad ? 1 : 0);
