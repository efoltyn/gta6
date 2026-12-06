/* ============================================================
   src/integrations/index.js — module-world integrations registry.

   bootstrap.js imports this ONCE (side-effect import); each line below is
   one vendored/OSS component wired through the O1 shim's registerModule()
   convention (bootstrap.js's header documents the registerModule contract).

   MODULE WORLD ONLY (see bootstrap.js's own file header for the full
   contract): a dumb static file server (`python3 -m http.server`) never
   loads bootstrap.js, so it never loads this file or anything it imports
   either — no integrations run there, by design. That's the intended
   direction of travel for the O wave (BUILD-PLAN.md Stage O), not a gap.
============================================================ */
// (empty) The first adapter, grass.js (the vendored three-grass-demo: two
// 3 m unlit patches at the two parks nearest the spawn, Vite build only) was
// deleted 2026-09-29, and its successor world/grassfield.js went 2026-12 with
// every loose grass blade in the game (the owner: "I don't think we need any
// of those blades of grass"). Nothing is registered here now.
export {};
