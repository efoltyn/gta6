/* WHAT THE NIGHT COSTS A FRAME, on the phone profile.

     ba --preset night-cost --before-ref 23a20de6a --no-pdf        (phone)
     read captures[].before/after.metrics in metadata.json

   One dark passage between buildings; the same people in it on both sides.
     dark      nobody's light on
     torch     your torch
     cops      two officers with theirs
     all       your torch and their two
     drive     your own car's lamps, on a country road, and two officers' torches
     rain      the torch in the rain, the ground wet (what the mirror costs)
     walk      out of a lit room: the eye opening for seven seconds (every step
               of it is written into every shader program there is)
   sim = one 1/30 s step of the whole game, gpu = the draw to a finished pixel
   (a one-pixel read waits for it). Medians of 90 frames, and the worst tenth.
   In metadata.json, captures[].after: `systems` = the game step taken apart, every
   system timed on its own for 40 steps [ms a step, worst, which], and `draws` =
   one frame's draw calls by the name of what is drawn. Compare with before. */
import night from "./city-night.mjs";
const S = (id, label, o) => Object.assign({ id, label, focus: label, day: 6, hour: 0, at: "alley" }, o);
async function stage(input) {
  const C = window.CBZ, set = window.__nightStage || (window.__nightStage = (0, eval)("(" + input.subject.stageSrc + ")"));
  const out = await set(input);
  if (!out || !out.ok) return out;
  const gl = C.renderer.getContext(), px = new Uint8Array(4), sim = [], gpu = [];
  if (input.subject.id === "walk" && C.lightRig && C.lightRig.place && C.gfxStats().eye) C.gfxStats().eye.dark = 0;
  for (let i = 0; i < 100; i++) {
    C.dayCount(6); C.dayPhase(0.75); C.player.hp = 100;
    const a = performance.now(); C.stepSim(1 / 30);
    const b = performance.now(); C.renderer.render(C.scene, C.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const c = performance.now(); if (i >= 10) { sim.push(b - a); gpu.push(c - b); }
  }
  const at = (l, q) => { const s = l.slice().sort((x, y) => x - y); return Math.round(s[Math.floor(q * (s.length - 1))] * 100) / 100; };
  // where the step goes
  const back = [], rec = [];
  for (const L of [C.updaters, C.always]) if (Array.isArray(L)) for (const u of L) {
    const f = u && u.fn; if (typeof f !== "function") continue;
    const r = { ms: 0, max: 0, k: (u.order != null ? u.order : u.o != null ? u.o : u.p) + " " + String(f).replace(/\s+/g, " ").slice(0, 110) }; rec.push(r); back.push([u, f]);
    u.fn = function () { const a = performance.now(); try { return f.apply(this, arguments); } finally { const d = performance.now() - a; r.ms += d; if (d > r.max) r.max = d; } };
  }
  for (let i = 0; i < 40; i++) { C.dayCount(6); C.dayPhase(0.75); C.player.hp = 100; C.stepSim(1 / 30); }
  for (const [u, f] of back) u.fn = f;
  const r2 = (v) => Math.round(v * 100) / 100;
  out.systems = rec.sort((a, b) => b.ms - a.ms).slice(0, 45).map((r) => [r2(r.ms / 40), r2(r.max), r.k]);
  // what is drawn
  const n = {}, rd = C.renderer.renderBufferDirect;
  C.renderer.renderBufferDirect = function (cam, scene, geo, mat, o) { let q = o, name = ""; for (let i = 0; q && i < 4 && !name; i++, q = q.parent) name = q.name || ""; const k = (name || (mat && mat.name) || (geo && geo.type) || "?").replace(/[\d.:_-]+/g, "#").slice(0, 48) + (cam && cam.isOrthographicCamera ? " (shadow)" : ""); n[k] = (n[k] || 0) + 1; return rd.apply(this, arguments); };
  try { C.renderFrame(); } finally { C.renderer.renderBufferDirect = rd; }
  out.draws = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 60);
  out.metrics = { simMs: at(sim, 0.5), simWorstMs: at(sim, 0.9), gpuMs: at(gpu, 0.5), gpuWorstMs: at(gpu, 0.9), drawCalls: C.renderer.info.render.calls, programs: C.renderer.info.programs.length };
  return out;
}
export default Object.assign({}, night, {
  id: "night-cost", title: "What the night costs a frame (phone)", urlParams: { seed: 90210, mode: "city", device: "phone" }, viewport: { width: 844, height: 390 },
  metrics: { simMs: { label: "Game step", unit: "ms", better: "lower" }, simWorstMs: { label: "Game step, worst tenth", unit: "ms", better: "lower" }, gpuMs: { label: "Draw", unit: "ms", better: "lower" }, gpuWorstMs: { label: "Draw, worst tenth", unit: "ms", better: "lower" }, drawCalls: { label: "Draw calls", better: "lower" }, programs: { label: "Shader programs", better: "lower" } },
  subjects: [S("dark", "Nobody's light on"), S("torch", "Your torch", { light: "torch", man: 8 }), S("cops", "Two officers' torches", { cops: 2 }), S("all", "Your torch and theirs", { light: "torch", cops: 2 }), S("drive", "Your headlights and two torches", { at: "lane", car: true, cops: 2 }), S("rain", "Your torch in the rain", { light: "torch", rain: true }), S("walk", "The eye opening", { from: "room", wait: 0.2 })].map((s) => Object.assign(s, { stageSrc: night.stage.toString() })),
  stage,
});
