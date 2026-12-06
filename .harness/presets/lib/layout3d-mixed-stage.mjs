/* layout3d-mixed-stage.mjs — one book chapter that visits Gang City AND The
   Isles in a single run.

   The shared stage (layout3d-stage.mjs) boots Gang City; the islands' stage
   (layout3d-isles-stage.mjs) boots an island mode. A lane whose list covers
   both (the homes lane: town houses and the islands' hotels) gives each
   subject a `mode`: none (or "city") for Gang City, "archipelago" or
   "survival" for an island. Put every Gang City subject FIRST: the page boots
   into the city, and the first island subject leaves it once for good
   (CBZ.setMode + CBZ.startRun, the game's own way into another mode).

   `ba` and tools/look.mjs inject preset.stage into the page by its source
   text, so the stage must be one self-contained function: the two stages'
   own source is pasted into it here (nothing is imported in the page). */
import { stage as cityStage } from "./layout3d-stage.mjs";
import { stage as islesStage } from "./layout3d-isles-stage.mjs";

const SRC = `async function stage(input) {
  const cityStage = ${cityStage.toString()};
  const islesStage = ${islesStage.toString()};
  const CBZ = window.CBZ;
  const m = input && input.subject && input.subject.mode;
  let res;
  if (m === "archipelago" || m === "survival") {
    // leaving the city: the island run starts once (the isles stage then
    // steps the sim until the island stands)
    if (CBZ && CBZ.game && CBZ.game.mode === "city" && window.__l3d) {
      const S = window.__l3d;
      if (S.realRender) CBZ.renderer.render = S.realRender;
      try { CBZ.setMode(m); CBZ.startRun(); } catch (e) { return { ok: false, err: "mode switch threw: " + (e && e.message || e) }; }
    }
    res = await islesStage(input);
  } else res = await cityStage(input);
  // what a page's view checked in play (window.__l3dChecks) rides along in
  // the run's metadata.json (not as metrics: no metrics page in the book)
  if (res && window.__l3dChecks) res.checks = window.__l3dChecks;
  return res;
}`;
// (indirect eval: a function whose toString() is the whole of SRC)
const stage = (0, eval)("(" + SRC + ")");
export { stage };

export function layout3dMixedPreset(o) {
  return {
    id: o.id,
    title: "Gang City layout + fake-3D sweep: " + o.title,
    description: o.description || "",
    beforeLabel: "BEFORE",
    afterLabel: "AFTER",
    viewport: { width: 1180, height: 700 },
    readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
    urlParams: Object.assign({ seed: 90210 }, o.urlParams || {}),
    stageTimeoutMs: 900000,
    // its own boot in a batched capture: ba --batch shares one booted page
    // among presets of the same config (visual-compare.mjs webBootKey), and
    // this stage leaves the city for The Isles for good, which would break
    // every preset shot after it on that page
    isolateBatch: true,
    subjects: o.subjects,
    stage,
  };
}
