/* Before/after verification of Gang City rooftop elevators & helipad.
   Shows the exact player POV from inside the open rooftop elevator cab looking
   out onto the roof, plus elevated 3/4 overviews of the rooftops (Apex Tower
   helipad, Midtown Art Deco towers, and Southside Brutalist tower). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const OPEN_ROOF_POV = `
  const el = (CBZ.cityElevators && CBZ.cityElevators() || []).find((e) => e.b === b);
  if (!el || !el.stops || !el.stops.length) return null;
  const st = el.stops[el.stops.length - 1];
  const r = st.rig;
  if (r && r.leaves) {
    r.open = 1; r.target = 1;
    const tv = r.trav || 0.62;
    for (const L of r.leaves) {
      L.m.position.x = L.baseX + L.sx * tv; L.m.position.z = L.baseZ + L.sz * tv;
      // a lift's doors are drawn by one instanced pool (city/elevators.js
      // liveInstances; the leaf mesh is only its record): move the instance too
      if (L.im) {
        L.im.setMatrixAt(L.ii, new THREE.Matrix4().compose(L.m.position, new THREE.Quaternion().setFromEuler(L.m.rotation), L.m.scale));
        L.im.instanceMatrix.needsUpdate = true;
      }
    }
  }
  const inside = st.pt(0, st.door - 0.55);
  const out = st.pt(0, st.door + 6.5);
  const eyeY = st.floor + 1.55;
  return { pos: [inside.x, eyeY, inside.z], look: [out.x, eyeY - 0.15, out.z], fov: 74, stand: [st.pad.x, b.h + 0.1, st.pad.z] };
`;

export default layout3dPreset({
  id: "roof-elevators-city",
  title: "Gang City rooftop elevators & helipad",
  description: "Taking the elevator to the roof in Gang City: open elevator rooms on the actual roof (including the Apex Tower helipad), zero blocking facade crowns.",
  subjects: [
    {
      id: "apex-roof-door", kind: "layout",
      label: "Apex Tower (helipad): exiting the rooftop elevator doors",
      focus: "BEFORE: the elevator opens directly into a 7.1 m mechanical crown wall 0.6 m away, 8.4 m below the helideck. AFTER: the doors open onto the actual sunlit roof with the helideck, steps, windsock and chopper pad straight ahead.",
      view: `const l = H.byName(/Apex/); if (!l) return null; const b = l.building;` + OPEN_ROOF_POV,
    },
    {
      id: "apex-roof-overview", kind: "layout",
      label: "Apex Tower: full rooftop with elevator room & helideck",
      focus: "BEFORE: a 7.1 m mechanical block covers 78% of the roof with the helideck perched on top and the elevator room jammed against its wall. AFTER: open braced-tube roof with the elevator room on one edge and the helideck beside it on the actual roof.",
      view: `const l = H.byName(/Apex/); if (!l) return null; const b = l.building;
        return H.orbit([b.ox, b.h + 2.0, b.oz], 42, -52, 34, { stand: [b.ox, b.h + 0.2, b.oz] });`,
    },
    {
      id: "spire-roof-door", kind: "layout",
      label: "The Spire (Midtown Art Deco, 11 st): exiting the rooftop elevator",
      focus: "BEFORE: the Art Deco setback crown starts at H + 1.02 m right in front of the open elevator doorway. AFTER: wide-open rooftop and skyline directly outside the elevator penthouse doors.",
      view: `const l = H.byName(/Spire/); if (!l) return null; const b = l.building;` + OPEN_ROOF_POV,
    },
    {
      id: "spire-roof-overview", kind: "layout",
      label: "The Spire (Midtown Art Deco, 11 st): rooftop overview",
      focus: "BEFORE: hollow decorative setback crown boxes cover 62% of the roof slab right next to the elevator penthouse. AFTER: real walkable roof with the elevator room on it and Art Deco parapet crests along the outer walls.",
      view: `const l = H.byName(/Spire/); if (!l) return null; const b = l.building;
        return H.orbit([b.ox, b.h + 1.5, b.oz], 36, 40, 36, { stand: [b.ox, b.h + 0.2, b.oz] });`,
    },
    {
      id: "midtown-office-door", kind: "layout",
      label: "Midtown Office (Art Deco, 8 st): exiting the rooftop elevator",
      focus: "BEFORE: Art Deco setback crown blocks the roof directly outside the elevator doorway. AFTER: wide-open rooftop with real elevator penthouse room and unobstructed view.",
      view: `const l = H.lot((l, b) => l.plan && l.plan.use === "office" && b.storeys >= 8); if (!l) return null; const b = l.building;` + OPEN_ROOF_POV,
    },
    {
      id: "southside-roof-overview", kind: "layout",
      label: "Southside Tower (Brutalist, 5 st): rooftop with elevator room",
      focus: "BEFORE: uncollided Brutalist concrete service box sits blindly on the roof beside the elevator penthouse. AFTER: clean open rooftop with the real rendered elevator penthouse room and properly cleared HVAC.",
      view: `const l = H.lot((l, b) => l.plan && l.plan.use === "apts" && l.district === 6 && b.storeys >= 5); if (!l) return null; const b = l.building;
        return H.orbit([b.ox, b.h + 1.5, b.oz], 32, -40, 36, { stand: [b.ox, b.h + 0.2, b.oz] });`,
    },
  ],
});
