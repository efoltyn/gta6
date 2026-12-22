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
   (a one-pixel read waits for it). Medians of 90 frames, and the worst tenth. */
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
  out.metrics = { simMs: at(sim, 0.5), simWorstMs: at(sim, 0.9), gpuMs: at(gpu, 0.5), gpuWorstMs: at(gpu, 0.9), drawCalls: C.renderer.info.render.calls, programs: C.renderer.info.programs.length };
  return out;
}
export default Object.assign({}, night, {
  id: "night-cost", title: "What the night costs a frame (phone)", urlParams: { seed: 90210, mode: "city", device: "phone" }, viewport: { width: 844, height: 390 },
  metrics: { simMs: { label: "Game step", unit: "ms", better: "lower" }, simWorstMs: { label: "Game step, worst tenth", unit: "ms", better: "lower" }, gpuMs: { label: "Draw", unit: "ms", better: "lower" }, gpuWorstMs: { label: "Draw, worst tenth", unit: "ms", better: "lower" }, drawCalls: { label: "Draw calls", better: "lower" }, programs: { label: "Shader programs", better: "lower" } },
  subjects: [S("dark", "Nobody's light on"), S("torch", "Your torch", { light: "torch", man: 8 }), S("cops", "Two officers' torches", { cops: 2 }), S("all", "Your torch and theirs", { light: "torch", cops: 2 }), S("drive", "Your headlights and two torches", { at: "lane", car: true, cops: 2 }), S("rain", "Your torch in the rain", { light: "torch", rain: true }), S("walk", "The eye opening", { from: "room", wait: 0.2 })].map((s) => Object.assign(s, { stageSrc: night.stage.toString() })),
  stage,
});
