import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Gang City — Performance, Houses (1st-floor grass & far driveways),
// Ghost Overlapping Buildings, and Grade-Separated Highway Interchanges.

const PIN_DAY = `
  if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(12.5); } catch (_) {} }
`;

export default layout3dPreset({
  id: "gang-city-perf-houses-highways",
  title: "Gang City — Performance, Houses, Ghost Building Cleanup & Highway Bridges",
  description: "Before (origin/main) vs After: house 1st-floor interiors (grass bleed-through -> real hardwood/tile), suburban driveways visible from afar without pop-in, ghost facade-trim overlapping buildings removed, grade-separated highway bridges & stack flyovers, and downtown street performance parity.",
  subjects: [
    {
      id: "house-1st-floor-interior",
      kind: "fake3d",
      label: "House 1st-Floor Interior (Citynorth — real floor vs grass)",
      focus: "BEFORE: Metro lawn/lot ground sits at Y = 0.16 above the house ground slab (0.14) and finished floor (0.148), so green grass bleeds across the entire 1st floor. AFTER: Lot/lawn lowered to Y = 0.12 with non-pulling polygonOffset, exposing the real hardwood planks, ceramic tile, and baseboards with zero grass.",
      view: `
        ${PIN_DAY}
        const cn = (CBZ.metroCities || []).find(m => m.id === "citynorth");
        const h = cn && cn.plan && cn.plan.bldgs.find(b => b.type === "house" && b.w > 10 && b.d > 10);
        if (!h) return null;
        return {
          stand: [h.x, 0.5, h.z],
          pos: [h.x - 1.4, 1.85, h.z - 1.4],
          look: [h.x + 2.4, 0.15, h.z + 2.4],
          fov: 68, near: 0.15, far: 1500,
          steps: 50, settleMs: 350, again: true,
        };
      `,
    },
    {
      id: "house-driveways-aerial",
      kind: "fake3d",
      label: "Suburban Driveways & Yard Slabs From Afar (Citynorth Aerial)",
      focus: "BEFORE: Distant houses show pure green grass yards with no driveways (and close-up driveways stop 1 m short of the kerb), popping in only when approaching up close. AFTER: Every house near and far renders its concrete driveway, front walk, and rear patio cleanly all the way across the verge to the street kerb.",
      view: `
        ${PIN_DAY}
        const cn = (CBZ.metroCities || []).find(m => m.id === "citynorth");
        const h = cn && cn.plan && cn.plan.bldgs.find(b => b.type === "house");
        if (!h) return null;
        return {
          stand: [h.x - 55, 45, h.z - 55],
          pos: [h.x - 55, 45, h.z - 55],
          look: [h.x + 15, 0.5, h.z + 15],
          fov: 58, far: 2500,
          steps: 45, settleMs: 350, again: true,
        };
      `,
    },
    {
      id: "ghost-building-cleanup",
      kind: "fake3d",
      label: "Ghost Overlapping Building Cleanup (Eastside / Commerce Annex)",
      focus: "BEFORE: Bogus sector boundingBoxes on facade-trim meshes inflated farcull radii to 2-5 km, leaving floating translucent white window-grid skeleton buildings overlapping neighborhood houses. AFTER: All ghost overlapping skeletons cleaned out; only crisp solid neighborhood houses and skyline remain.",
      view: `
        ${PIN_DAY}
        let trimVis = 0;
        CBZ.scene.traverse(o => { if (o.visible && o.name && o.name.indexOf("facade-trim") >= 0) trimVis++; });
        return {
          stand: [350, 25, -680],
          pos: [350, 25, -680],
          look: [260, 12, -590],
          fov: 60, far: 2500,
          steps: 40, settleMs: 300, again: true,
          metrics: { visFacadeTrim: trimVis },
          note: "visible facade-trim pools: " + trimVis,
        };
      `,
    },
    {
      id: "highway-overpass-0-420",
      kind: "fake3d",
      label: "Downtown Causeway × West Shore / Goldspire Overpass (0, -420)",
      focus: "BEFORE: Divided 6-lane highways collide flat at-grade with white soundwalls jutting right to the intersection corners. AFTER: Grade-separated 4-lane box-girder overpass bridge with hammerhead piers outside the under-highway lanes and clean open approaches.",
      view: `
        ${PIN_DAY}
        const ics = CBZ.cityInterchanges ? CBZ.cityInterchanges().length : 0;
        return {
          stand: [-65, 24, -355],
          pos: [-65, 24, -355],
          look: [0, 3, -420],
          fov: 56, far: 2500,
          steps: 35, settleMs: 300, again: true,
          metrics: { interchanges: ics },
          note: "built grade-separated interchanges/overpasses: " + ics,
        };
      `,
    },
    {
      id: "highway-stack-470-1180",
      kind: "fake3d",
      label: "Mercy Valley Hwy × Crosstown 3-Level Stack Flyover (470, -1180)",
      focus: "BEFORE: Crosstown Freeway dead-ends flat into Mercy Valley Highway with corner soundwalls blocking sightlines. AFTER: 3-level curved box-girder flyover bridge sailing cleanly over both the Citynorth arterial overpass and Mercy Valley Highway, paired with two at-grade slip ramps.",
      view: `
        ${PIN_DAY}
        return {
          stand: [365, 52, -1085],
          pos: [365, 52, -1085],
          look: [465, 8, -1180],
          fov: 56, far: 2800,
          steps: 35, settleMs: 300, again: true,
        };
      `,
    },
    {
      id: "highway-flyover-r6-r8",
      kind: "fake3d",
      label: "South Beltway × Foundry Interchange Flyover (-280, 2650)",
      focus: "BEFORE: Divided 6-lane freeways intersect flat at-grade, blocking through traffic. AFTER: Grade-separated curved flyover bridge on hammerhead piers with dual at-grade slip ramps.",
      view: `
        ${PIN_DAY}
        return {
          stand: [-370, 42, 2560],
          pos: [-370, 42, 2560],
          look: [-280, 4, 2650],
          fov: 56, far: 2800,
          steps: 35, settleMs: 300, again: true,
        };
      `,
    },
    {
      id: "downtown-street-perf",
      kind: "fake3d",
      label: "Downtown Street-Level Visual Parity & Render Cost",
      focus: "BEFORE: 16 point + 8 spot unrolled lights per fragment, eager background atlas/tri-grid/CCTV/storage spikes, 1,232 ms downtown frame. AFTER: Identical crisp street-level look at 5x+ faster frame time (232 ms downtown, 118 ms spawn) with 8+4 light budget and zero driving hitch spikes.",
      view: `
        ${PIN_DAY}
        const R = CBZ.renderer;
        let activeLights = 0;
        CBZ.scene.traverse(o => { if (o.isLight && o.visible) activeLights++; });
        return {
          stand: [180, 2.2, -760],
          pos: [180, 2.2, -760],
          look: [215, 5.5, -690],
          fov: 62, far: 2000,
          steps: 30, settleMs: 300, again: true,
          metrics: {
            calls: R && R.info ? R.info.render.calls : 0,
            tris: R && R.info ? R.info.render.triangles : 0,
            activeLights,
          },
          note: "calls=" + (R && R.info ? R.info.render.calls : 0) + ", tris=" + (R && R.info ? R.info.render.triangles : 0) + ", lights=" + activeLights,
        };
      `,
    },
  ],
});
