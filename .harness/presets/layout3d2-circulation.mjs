import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// The flagship tower, looking down the hall at the lift on one floor of flats:
// both builds have the lift's ground pad (same column on every storey).
const APEX_LIFT = `const l = H.byName(/Apex/); const b = l.building; const L = b.lift; if (!L) return null;
  const k = 12, y = b.floorTops[k], F = H.frame(b), g = L.ground;
  const sg = ((b.ox - g.x) * F.tx + (b.oz - g.z) * F.tz) >= 0 ? 1 : -1;
  const e = [g.x + F.tx * sg * 7.5, y + 1.65, g.z + F.tz * sg * 7.5];
  return { pos: e, look: [g.x, y + 1.25, g.z], fov: 64, stand: [e[0], y + 0.1, e[2]] };`;

export default layout3dPreset({
  id: "layout3d2-circulation",
  title: "Stairs, lifts and the way up",
  description: "How you get from the street to every storey and back: stair cores, lifts and their landings, stadium walk-ups, ring steps.",
  subjects: [
    {
      id: "apex-stair", kind: "layout",
      label: "The Apex tower, a floor of flats from above (storey 30)",
      focus: "BEFORE: 52 storeys and not one stair. The flats were reached by the lift alone, and when it stopped nothing reached them. AFTER: a fire stair runs ground to top in an enclosed core in the back corner, with a landing and a door on every floor off the hall.",
      view: `const l = H.byName(/Apex/); return H.plan(l.building, 30);`,
    },
    {
      id: "apex-lift", kind: "layout",
      label: "The Apex tower, the hall on floor 12 looking at the lift",
      focus: "BEFORE: the lift stopped at the ground, the pool, the office floor, the penthouse and the roof. On the 46 floors of flats its shaft was a shut steel box at the end of the hall. AFTER: the car stops on every floor; each has its doors, frame, call button and lantern facing the hall.",
      view: APEX_LIFT,
    },
    {
      id: "studio-lift", kind: "layout",
      label: "The Studio tower, floor 4, down the hall to the lift",
      focus: "BEFORE: the hall ends at the lift, but the lift only stopped at the ground, the listed flat and the roof, so here it was a blank steel wall. AFTER: every lift in the city stops at every storey it passes; here its doors, frame and call button face the end of the hall.",
      view: `const l = H.byName(/^The Studio$/); const b = l.building; const L = b.lift; const F = H.frame(b);
        const y = F.floorY(4); const g = L ? L.ground : F.at(F.halfIn * 2 - 1, 0, 0);
        const e = F.at(F.halfIn * 2 - 9, 0, y + 1.65), lk = [g.x, y + 1.3, g.z];
        return { pos: [e.x, e.y, e.z], look: lk, fov: 62, stand: [e.x, y + 0.1, e.z] };`,
    },
    {
      id: "shop-flats-lift", kind: "layout",
      label: "Threads & Drip, the flats on floor 2",
      focus: "BEFORE: the lift was placed after the flats were planned, so its shaft stood inside a flat. AFTER: the lift's place is fixed before the flats are planned, and a hall leads to its doors.",
      view: `const l = H.byName(/Threads/); return H.plan(l.building, 2);`,
    },
    {
      id: "town-tower-lift", kind: "layout",
      label: "Neon Noodle, a 36-storey tower on Neon Row: the flats on floor 3",
      focus: "BEFORE: the towers of the town skylines were built after the lift list was made, so a 36-storey block had a stair and nothing else. AFTER: every lot of five storeys or more gets a lift, its place fixed before the flats are planned; here the hall ends at its doors, and it lands on all 36 floors.",
      view: `const l = H.byName(/Neon Noodle/); return Object.assign(H.plan(l.building, 3), { steps: 60, settleMs: 2500 });`,
    },
    {
      id: "ironjaw-concourse", kind: "layout",
      label: "Ironjaw Arena, walking the east concourse under the stand",
      focus: "BEFORE: each walk-up into the stands started 1 m from the outer wall, so its covered run and two side walls ran right across the concourse; you squeezed past each one through a 1 m gap. AFTER: the walk-ups start at the back of the stand; the concourse runs clear all the way round.",
      view: `return { pos: [711.6, 2.85, -933], look: [711.4, 2.4, -966], fov: 68, stand: [711.6, 1.2, -933] };`,
    },
    {
      id: "ring-steps", kind: "fake3d",
      label: "The Coliseum Fight Club, the steps up to the ring",
      focus: "BEFORE: three stacked black blocks; the ring is 0.9 m up and the blocks were only drawn, so you could stand in the ring but never get into it. AFTER: a steel ring stair with stringers, treads and rails, and each tread is a step you can climb.",
      view: `return H.orbit([79.4, 0.7, -777.2], 5.5, 70, 28, { clipY: 2.8, stand: [76, 0.3, -772] });`,
    },
  ],
});
