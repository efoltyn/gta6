/* roof-elevators-isles.mjs — Before/After visual verification of rooftop
   elevator rooms and on-roof helipads across Disaster Survival & The Isles
   (also shared by Gun Game & Shark Sim).

   BEFORE (073f2629):
     - Helipad Hotel: elevator stops under a dark 3 m steel stilt ceiling
       covering the entire roof, with no elevator room or doors.
     - Downtown towers (sunburst / postmodern / ziggurat / intl): massive
       facade crowns bury the roof; bare elevator shaft pokes into a hollow
       with no rooftop elevator penthouse room or doors.

   AFTER:
     - Every island tower & helipad hotel has an open walkable roof at realH
       with perimeter parapets and a real enclosed masonry elevator penthouse
       room with sliding landing doors, canopy, call button & louvers.
     - Helipad Hotel places the helideck directly on the actual sunlit roof
       in front of the elevator room with a wide 3-step steel stair directly
       facing the elevator doors (zero dark stilt ceiling!). */

import { layout3dIslesPreset } from "./lib/layout3d-isles-stage.mjs";

const PARK_ROOF_JS = `
  function parkLiftAtRoof(CBZ, b) {
    const A = CBZ.surv && CBZ.surv.arena;
    const elevs = (A && A.elevators) || [];
    const e = elevs.find((q) => q && q.b === b);
    if (!e || !e.stops || !e.stops.length) return null;
    const roofIdx = e.stops.indexOf(b.h);
    const k = roofIdx >= 0 ? roofIdx : e.stops.length - 1;
    e.y = e.stops[k];
    e.v = 0;
    if (e.mesh) e.mesh.position.y = e.y;
    if (e.m) { e.m.at = k; e.m.dest = -1; e.m.st = "open"; e.m.t = 0; }
    if (e.doors && k < e.doors.n) {
      e.doors.target[k] = 1;
    }
    const scx = e.scx || 0, scz = e.scz || 0;
    const roofY = e.gy + e.stops[k] + (e.slabTop || 0.1);
    return { e, k, scx, scz, roofY, cx: e.ox + scx, cz: e.oz + scz, so: e.so || (e.s + 0.15) };
  }
  function pickHelipadHotel(H) {
    const pad = CBZ.islandVehicles && CBZ.islandVehicles.pad && CBZ.islandVehicles.pad();
    if (pad && pad.b) return pad.b;
    return H.bld((b) => b.helipadCandidate || b.kind === "hotel") || H.bld((b) => b.liftTop != null);
  }
  function pickCrownedTower(H, prefer) {
    const list = H.blds((b) => b.liftTop != null && !b.helipadCandidate && b.kind === "tower");
    if (!list.length) return null;
    if (prefer) {
      const hit = list.find((b) => prefer.includes(b.facadeStyle));
      if (hit) return hit;
    }
    return list[0];
  }
`;

export default layout3dIslesPreset({
  id: "roof-elevators-isles",
  title: "Disaster Survival & The Isles — rooftop elevator rooms & on-roof helipads",
  description: "Verifies open rooftops, enclosed rooftop elevator penthouse rooms with sliding doors, and on-roof helidecks across Disaster Survival and The Isles (shared by Gun Game & Shark Sim).",
  subjects: [
    {
      id: "survival-helipad-door",
      mode: "survival",
      kind: "layout",
      label: "Disaster Survival — Helipad Hotel elevator door exit",
      focus: "Looking straight out of the rooftop elevator doors onto the roof: AFTER opens from a real elevator penthouse directly onto the sunlit terrace, 3-step stair & helipad (no dark 3 m stilt ceiling overhead).",
      view: `
        ${PARK_ROOF_JS}
        const b = pickHelipadHotel(H);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        return {
          pos: [L.cx, L.roofY + 1.65, L.cz + 0.45],
          look: [L.cx, L.roofY + 1.25, b.oz - b.d * 0.45],
          fov: 74,
          stand: [L.cx, L.roofY + 0.1, L.cz],
          steps: 28,
        };
      `,
    },
    {
      id: "survival-helipad-overview",
      mode: "survival",
      kind: "layout",
      label: "Disaster Survival — Helipad Hotel rooftop overview",
      focus: "Elevated 3/4 view of the Helipad Hotel roof: AFTER has a real masonry elevator penthouse room with sliding doors tucked at the back, sunlit walkway, low-profile on-roof helideck & parked helicopter.",
      view: `
        ${PARK_ROOF_JS}
        const b = pickHelipadHotel(H);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        const target = [b.ox, b.gy + b.h + 1.2, b.oz + 0.5];
        return Object.assign(H.orbit(target, 24, -142, 34, {
          fov: 54,
          stand: [L.cx, L.roofY + 0.1, L.cz],
        }), { steps: 28 });
      `,
    },
    {
      id: "survival-tower-door",
      mode: "survival",
      kind: "layout",
      label: "Disaster Survival — Downtown Tower elevator door exit",
      focus: "Stepping out of a downtown skyscraper's rooftop elevator (ziggurat/postmodern/sunburst): AFTER exits a real rooftop elevator penthouse through open sliding doors onto an unblocked open roof.",
      view: `
        ${PARK_ROOF_JS}
        const b = pickCrownedTower(H, ["ziggurat", "postmodern", "sunburst", "intl"]);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        return {
          pos: [L.cx, L.roofY + 1.65, L.cz + 0.5],
          look: [L.cx, L.roofY + 1.35, L.cz - 8.5],
          fov: 74,
          stand: [L.cx, L.roofY + 0.1, L.cz],
          steps: 28,
        };
      `,
    },
    {
      id: "survival-tower-overview",
      mode: "survival",
      kind: "layout",
      label: "Disaster Survival — Downtown Tower rooftop overview",
      focus: "Elevated 3/4 view of the downtown tower roof: AFTER removes the blocking facade crown, leaving clean perimeter parapets, a real masonry rooftop elevator room with sliding doors & canopy, and clear rooftop walkway.",
      view: `
        ${PARK_ROOF_JS}
        const b = pickCrownedTower(H, ["ziggurat", "postmodern", "sunburst", "intl"]);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        const target = [b.ox, b.gy + b.h + 1.4, b.oz];
        return Object.assign(H.orbit(target, 21, -145, 36, {
          fov: 54,
          stand: [L.cx, L.roofY + 0.1, L.cz],
        }), { steps: 28 });
      `,
    },
    {
      id: "isles-helipad-overview",
      mode: "archipelago",
      kind: "layout",
      label: "The Isles — Port Royal Helipad Hotel rooftop",
      focus: "Elevated 3/4 view of Port Royal's Helipad Hotel in The Isles: AFTER shows the real rooftop elevator room, open sunlit concrete roof terrace, 3-step access stair, on-roof helideck & Island Air helicopter.",
      view: `
        ${PARK_ROOF_JS}
        const b = pickHelipadHotel(H);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        const target = [b.ox, b.gy + b.h + 1.2, b.oz + 0.5];
        return Object.assign(H.orbit(target, 24, -142, 34, {
          fov: 54,
          stand: [L.cx, L.roofY + 0.1, L.cz],
        }), { steps: 28 });
      `,
    },
    {
      id: "isles-tower-overview",
      mode: "archipelago",
      kind: "layout",
      label: "The Isles — Port Royal downtown tower rooftop",
      focus: "Elevated 3/4 view of a Port Royal office tower in The Isles: AFTER replaces the blocking facade crown with an open walkable roof, perimeter parapets, and a real rooftop elevator penthouse room with sliding doors.",
      view: `
        ${PARK_ROOF_JS}
        const b = pickCrownedTower(H, ["postmodern", "ziggurat", "sunburst", "intl"]);
        if (!b) return null;
        const L = parkLiftAtRoof(CBZ, b);
        if (!L) return null;
        const target = [b.ox, b.gy + b.h + 1.4, b.oz];
        return Object.assign(H.orbit(target, 21, -145, 36, {
          fov: 54,
          stand: [L.cx, L.roofY + 0.1, L.cz],
        }), { steps: 28 });
      `,
    },
  ],
});
