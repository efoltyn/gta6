import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// find a place both builds have: the trade, by name or kind
const DINER = `const l = H.byName(/Greasy Spoon/); if (!l) throw new Error("no Greasy Spoon"); const b = l.building, F = H.frame(b);`;
const TOWN_DINER = `const l = H.lot((l, b) => b.shop && b.shop.kind === "food" && !/Greasy Spoon/.test(b.name || "") && b.w > 12); if (!l) throw new Error("no town diner"); const b = l.building, F = H.frame(b);`;
const GYM = `const l = H.byName(/Iron Temple/); if (!l) throw new Error("no gym"); const b = l.building, F = H.frame(b);`;
const TOWN_BAR = `const l = H.lot((l, b) => b.shop && b.shop.kind === "bar" && !b.club && b.w > 10); if (!l) throw new Error("no town bar"); const b = l.building, F = H.frame(b);`;
const TOWN_HW = `const l = H.lot((l, b) => b.shop && b.shop.kind === "hardware" && !b.fitted && b.owner !== undefined && b.w > 10); if (!l) throw new Error("no town hardware"); const b = l.building, F = H.frame(b);`;
const SETTLE = `v.steps = 150; v.settleMs = 1500; return v;`;

export default layout3dPreset({
  id: "layout3d-stores-daily",
  title: "Everyday shops",
  description: "Diners, gyms, bars and the small shops in the towns: kitchens, dining rooms, restrooms, gym machines, counters and safes.",
  subjects: [
    { id: "diner-kitchen", kind: "fake3d", label: "The Greasy Spoon: behind the counter",
      focus: "BEFORE: a counter and three menu boards, and nothing behind it: no stove, no fryer, no fridge. AFTER: a cook line on the back wall (fridge, prep table, griddle, fryers, range, sink) under a hood, and a pass shelf with a heat lamp on the counter.",
      view: DINER + ` const v = H.eye(b, F.D - 5.4, -3.2, F.D - 0.7, 0.6, { eye: 2.75, aim: 0.9, fov: 64 }); ` + SETTLE },
    { id: "diner-plan", kind: "layout", label: "The Greasy Spoon from above",
      focus: "BEFORE: a 23 m hall with grocery shelves down the middle and four small tables by the windows; no kitchen, no toilet. AFTER: booths down both walls, tables in the middle, the kitchen line behind the counter, two restrooms, one drinks cooler.",
      view: DINER + ` const v = H.plan(b, 0); ` + SETTLE },
    { id: "town-diner-plan", kind: "layout", label: "A town diner from above",
      focus: "BEFORE: a brown box counter on a bare slab, four small tables, and the safe standing behind the clerk in full view. AFTER: finished floor, booths and tables, a kitchen line behind a clad counter, restrooms, the safe inside the counter.",
      view: TOWN_DINER + ` const v = H.plan(b, 0); ` + SETTLE },
    { id: "gym-floor", kind: "fake3d", label: "Iron Temple Gym: the training floor",
      focus: "BEFORE: four benches and three floor mats in a 23 m hall, nothing else to train on. AFTER: a row of treadmills at the front glass, power racks with loaded bars and plate storage, a cable tower with weight stacks.",
      view: GYM + ` const v = H.eye(b, F.D * 0.62, 6.5, 2.0, -3.5, { eye: 2.2, fov: 72, aim: 0.9 }); ` + SETTLE },
    { id: "gym-plan", kind: "layout", label: "Iron Temple Gym from above",
      focus: "BEFORE: a hall with a counter, four benches and three mats, and no toilet or changing room. AFTER: a cardio row at the glass, racks and a cable tower on the floor, and a pair of restrooms on the side wall.",
      view: GYM + ` const v = H.plan(b, 0); ` + SETTLE },
    { id: "town-bar", kind: "fake3d", label: "A town bar: the bar itself",
      focus: "BEFORE: a plain brown box in an empty room, a man standing behind it. AFTER: a real bar: back bar with lit fridges, mirror and bottle shelves, beer taps, foot rail and stools.",
      view: TOWN_BAR + ` const v = H.eye(b, F.D - 6.0, -2.4, F.D - 0.6, 0.4, { eye: 2.2, aim: 1.2, fov: 66 }); ` + SETTLE },
    { id: "town-bar-plan", kind: "layout", label: "A town bar from above",
      focus: "BEFORE: one brown counter in an empty hall. AFTER: the back bar and stools, a pool table, tables and chairs, a pair of restrooms in the back corner.",
      view: TOWN_BAR + ` const v = H.plan(b, 0); ` + SETTLE },
    { id: "town-shop-counter", kind: "layout", label: "A town hardware store: the counter and the safe",
      focus: "BEFORE: the counter is a brown box on a bare slab, and the safe stands behind the clerk against the back window, in view of the shop. AFTER: a finished counter with a till and card reader, finished floor and ceiling, and the safe built into the back of the counter, out of sight.",
      view: TOWN_HW + ` const v = H.eye(b, F.D - 5, 2, F.D - 0.5, -2, { aim: 1.0, fov: 72 }); ` + SETTLE },
  ],
});
