/* LAYOUT + FAKE-3D SWEEP — casino and arena lane (Ironjaw Arena, the
   Golden Ace, the Coliseum Fight Club). One page per finding. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Ironjaw Arena: centre, floor height, and the skirt-wall depth worked out
// from the marquee (it stands 9 m out from the facade on both builds).
const AR = `const CX = 640, CZ = -950, PY = 1.1;
  const mq = []; CBZ.scene.traverse((o) => { if (o.userData && o.userData.arenaMarquee) mq.push(o); });
  if (!mq.length) throw new Error("arena not built");
  const mx = new THREE.Box3().setFromObject(mq[0]).getCenter(new THREE.Vector3()).x;
  const DF = CX - mx - 24, DB = DF - 9;`;
const GA = `const l = H.lot((l) => l.kind === "casino" && l._gamePkg); if (!l) return null; const b = l.building; const F = H.frame(b);`;
const CO = `const l = H.lot((l) => l.kind === "arena"); if (!l) return null; const b = l.building; const F = H.frame(b);`;

export default layout3dPreset({
  id: "layout3d-casino-arena",
  title: "Casino and arena",
  description: "Ironjaw Arena's stalls, box office, concourse rooms and yard; the Golden Ace floor; the Coliseum Fight Club",
  subjects: [
    { id: "ga-floor", kind: "layout", label: "The Golden Ace casino: the gaming floor from above",
      focus: "BEFORE: three tables, four slot machines and a counter huddled on a rug in the middle of an empty 26 m hall. AFTER: the floor is laid out to the walls: slot banks, more tables with dealers, a bar, and the cage and count room at the back.",
      view: GA + ` return H.plan(b, 0, { cut: 2.7 });` },
    { id: "ga-cage", kind: "layout", label: "The Golden Ace: the cashier cage, from above the front door",
      focus: "BEFORE: the cage was a counter with a cashier standing in the open, five steps from the door and the street windows. AFTER: the cage is a walled booth at the back, next to the count room, with the cashier behind bars.",
      view: GA + ` return H.plan(b, 0, { cut: 2.7, tilt: 0.55, pad: 1.0 });` },
    { id: "co-floor", kind: "layout", label: "The Coliseum Fight Club, ground floor",
      focus: "BEFORE: a fight club furnished as a corner shop: rows of empty white shelving. AFTER: a boxing gym: a ring, heavy bags, a speed-bag wall, benches for the crowd and the ticket counter.",
      view: CO + ` return H.plan(b, 0, { cut: 2.7, tilt: 0.3 });` },
    { id: "ar-stalls", kind: "fake3d", label: "Ironjaw Arena: the food and merch stalls out front",
      focus: "BEFORE: a grey cube under a pink or blue lid: the race stadium's lemonade stands. AFTER: kiosks with a serving hatch, a counter, an awning, a lit sign, and the grill or the shirts inside.",
      view: AR + ` return H.orbit([CX - 95, PY + 1.6, CZ + 20.5], 13.5, -52, 13, { fov: 58 });` },
    { id: "ar-booths", kind: "fake3d", label: "Ironjaw Arena: the box office",
      focus: "BEFORE: a white cube with a dark lid and a pale slab for a window. AFTER: a glazed ticket booth: two windows with grilles and deal trays, sellers' desks and screens inside, a canopy and a TICKETS sign.",
      view: AR + ` return H.orbit([mx + 2.5, PY + 1.7, CZ - 13.5], 9.5, -68, 10, { fov: 60 });` },
    { id: "ar-concourse", kind: "layout", label: "Ironjaw Arena: the south concourse at eye height",
      focus: "BEFORE: a bare corridor between a 20 m blank wall and the facade: nothing to eat, no toilets, nowhere to go. AFTER: the men's and women's toilets open off it, signed over their doors.",
      view: AR + ` const z0 = CZ - 24 - DB - 6.2, z1 = CZ - 24 - DB - 0.5;
        return { pos: [CX - 5.6, PY + 1.7, z0], look: [CX + 1.5, PY + 1.6, z1], fov: 78, stand: [CX - 5.6, PY + 0.1, z0] };` },
    { id: "ar-food", kind: "layout", label: "Ironjaw Arena: north concourse from above (ceiling cut away)",
      focus: "BEFORE: the concourse with nothing off it. AFTER: a concession stand under the stand: serving hatch and tills on the concourse, grills, fryers, taps, fridges and a prep table behind.",
      view: AR + ` const z = CZ + 24 + DB - 1.2; return { pos: [CX, PY + 17, z + 0.01], look: [CX, PY, z], fov: 55, up: [0, 0, -1], clipY: PY + 3.3, stand: [CX, PY + 0.1, CZ + 24 + DB + 4] };` },
    { id: "ar-wc", kind: "layout", label: "Ironjaw Arena: south concourse from above (ceiling cut away)",
      focus: "BEFORE: no toilets anywhere in a 20-tier arena. AFTER: men's and women's toilets with screened doors, cubicles, urinals and wash counters.",
      view: AR + ` const z = CZ - 24 - DB + 1.2; return { pos: [CX, PY + 17, z - 0.01], look: [CX, PY, z], fov: 55, up: [0, 0, 1], clipY: PY + 3.3, stand: [CX, PY + 0.1, CZ - 24 - DB - 4] };` },
    { id: "ar-lockers", kind: "layout", label: "Ironjaw Arena: east side, back of house from above",
      focus: "BEFORE: a fight venue with no locker rooms and no first aid room. AFTER: the red and blue corners' locker rooms (lockers, benches, a treatment table, showers) and a first aid room, off the concourse by the service door.",
      view: AR + ` const x = CX + 15 + DB; return { pos: [x - 0.01, PY + 30, CZ + 5], look: [x, PY, CZ + 5], fov: 55, up: [-1, 0, 0], clipY: PY + 3.3, stand: [x + 4, PY + 0.1, CZ + 5] };` },
    { id: "ar-yard", kind: "fake3d", label: "Ironjaw Arena: the service yard",
      focus: "BEFORE: skips that were dark boxes with grey lids, and concrete blocks for deliveries. AFTER: open steel skips with sloped ends, ribs and lugs; pallets of boxes and roll cages.",
      view: AR + ` return H.orbit([CX + 95, PY + 0.8, CZ - 5], 15, 75, 30, { fov: 60 });` },
    { id: "ar-dock", kind: "fake3d", label: "Ironjaw Arena: the loading dock door",
      focus: "BEFORE: a grey slab stuck flat on the wall for a door. AFTER: an opening with jambs and a lintel, a slatted roller door set back in it, its coil box, dock bumpers and a lamp.",
      view: AR + ` return H.orbit([CX + 15 + DF + 1, PY + 2.6, CZ], 11, 70, 10, { fov: 60 });` },
    { id: "ar-planters", kind: "fake3d", label: "Ironjaw Arena: the forecourt planters",
      focus: "BEFORE: a concrete block with a grey slab on top and nothing growing. AFTER: a planter with walls, a coping, soil and a shrub.",
      view: AR + ` return H.orbit([CX - 97, PY + 0.7, CZ - 22], 6, -120, 26, { fov: 60 });` },
  ],
});
