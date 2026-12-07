import { layout3dPreset } from "./lib/layout3d-stage.mjs";
// Buildings that should not advertise: the trap house, the chop shop (a front), a hideout.
export default layout3dPreset({
  id: "layout3d3-signs", title: "Unsigned buildings", description: "The trap house and the hideouts put no name over the door; the chop shop hides behind a cover trade.",
  subjects: [
    { id: "trap-house-front", kind: "layout", label: "The Trap House from across the street",
      focus: "BEFORE: a lit sign over the door read THE TRAP HOUSE. AFTER: a plain front with no name, no fascia and no trade colours.",
      view: `const l = H.lot((l) => l.kind === "drugs"); if (!l) throw new Error("no trap house"); return Object.assign(H.street(l.building, 13, 0, { fov: 58 }), { steps: 120, settleMs: 2500 });` },
    { id: "chop-front", kind: "layout", label: "The chop shop from across the street",
      focus: "BEFORE: its sign read CUT-RATE CHOP SHOP. AFTER: it hides behind an ordinary trade: AUTO REPAIR.",
      view: `const l = H.lot((l) => l.kind === "chop"); if (!l) throw new Error("no chop shop"); return Object.assign(H.street(l.building, 15, 0, { fov: 60 }), { steps: 120, settleMs: 2500 });` },
    { id: "hideout-front", kind: "layout", label: "A gang hideout from across the street",
      focus: "BEFORE and AFTER: no shop sign over a crew's door; only the crew's own paint.",
      view: `const l = H.lot((l) => l.kind === "hideout"); if (!l) throw new Error("no hideout"); return Object.assign(H.street(l.building, 13, 0, { fov: 58 }), { steps: 120, settleMs: 2500 });` },
  ],
});
