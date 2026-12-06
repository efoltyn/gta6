import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// Downtown's centre is (0, -700) on both builds (config.js CITY.center); the
// new parcels stand where the base build had yards and car parks, so every
// view of them finds its place by that fixed coordinate, and on the after
// side by the building itself.
const NEW = (kind, x, z, h, cut) => `
  const l = H.lot((l, b) => l.kind === ${JSON.stringify(kind)} || (b.shop && b.shop.kind === ${JSON.stringify(kind)}));
  if (l && Math.hypot(l.cx - (${x}), l.cz - (${z})) < 20) return Object.assign(H.plan(l.building, 0, { cut: ${cut || 2.3} }), { steps: 40, settleMs: 2500 });
  return H.top(${x}, ${z}, ${h}, { steps: 40, settleMs: 2500 });`;

export default layout3dPreset({
  id: "layout3d3-downtown-civic",
  title: "Downtown civic: the fire station, the library, the annex, the park, the missing shops, and the play checks",
  description: "Third wave: the buildings downtown's plan had no parcel for, the park's pavilion, toilets and playground, and the second wave's unchecked civic items played through.",
  subjects: [
    // ---- the station shop's shelves (the transit hub): what a hand can take
    { id: "transit-shelf", kind: "play", label: "Central Transit's station shop: the shelf by the till",
      focus: "BEFORE: twelve products on one bay; the burner phones stood only where no hand could take them (a product over or under another's columns), so the shop sold no phones, hardly any candy and the counter would not sell them either. AFTER: every product stands once at eye level first, and each one can be taken off the shelf.",
      view: `
        const l = H.lot((l, b) => l.kind === "transit");
        if (!l || !CBZ.civicRoomPlan) return null;
        const b = l.building, Q = CBZ.civicRoomPlan(b, "transit");
        if (!Q || Q.k0 == null) return null;
        const W = (a, v, y) => [b.ox + Q.F.X(a, v), y, b.oz + Q.F.Z(a, v)];
        const am = (Q.k0 + Q.k1) / 2;
        return { pos: W(am - 0.4, Q.VB + 1.0, 1.65), look: W(Q.k1 - 0.3, Q.VB + 3.2, 1.05), fov: 70, stand: W(am, Q.VB + 1.0, 0.3), steps: 60, settleMs: 2500 };` },
    // ---- City Hall: the council convened from the lectern after a quiet spell
    { id: "council-session", kind: "play", label: "City Hall's council chamber: convening the session",
      focus: "BEFORE: a scare outside (a shooting in the street) left the Speaker frozen behind his lectern, 'fleeing', and Convene the session was never offered again. AFTER: once the room is quiet the Speaker is back at work; the session is convened from the lectern and the board counts the votes.",
      view: `
        const G = CBZ.games && CBZ.games.api && CBZ.games.api.government;
        const l = H.lot((l, b) => l.kind === "cityhall");
        if (!G || !l || !G.site()) return null;
        const site = G.site(), ppl = G.people(), sp = ppl && ppl.speaker && ppl.speaker.ped, P = CBZ.player;
        // a quiet spell with you outside, then up to the lectern: convene it if he offers it
        P.pos.set(l.cx, 0.4, l.cz + 60); for (let i = 0; i < 420; i++) CBZ.stepSim(1 / 30);
        P.pos.set(site.lectern.x, site.y + 0.4, site.lectern.z);
        let done = false;
        for (let k = 0; k < 16 && !done; k++) {
          if (sp && CBZ.cam) CBZ.cam.yaw = Math.atan2(-(sp.pos.x - P.pos.x), -(sp.pos.z - P.pos.z)) + (k % 4 - 1.5) * 0.2;
          CBZ.stepSim(1 / 30); CBZ.stepSim(1 / 30);
          const row = (CBZ.interactions.rowsFor() || []).find((r) => /Convene/.test(r.label || ""));
          if (row) { for (const t of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(t, { key: row.key, code: "Key" + row.key.toUpperCase(), bubbles: true })); done = true; }
        }
        for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30);
        const bx = site.board.x, bz = site.board.z, lx = site.lectern.x, lz = site.lectern.z;
        const dx = lx - bx, dz = lz - bz, dl = Math.hypot(dx, dz) || 1;
        return { pos: [lx + dx / dl * 6.5, site.y + 1.9, lz + dz / dl * 6.5], look: [bx, site.y + 1.5, bz], fov: 66, stand: [lx + dx / dl * 6.5, site.y + 0.2, lz + dz / dl * 6.5], steps: 4 };` },
    // ---- the fire station
    { id: "firestation-front", kind: "fake3d", label: "Engine Co. 7 from across Main Street, at the bridge",
      focus: "BEFORE: the city had no fire station at all; the one built for it only ever stood in a test, with a shop front and one roll-up hole. AFTER: Engine Co. 7 stands at the bridge head with two tall engine doors raised and a fire engine behind each.",
      view: `return { pos: [137, 1.9, -709.0], look: [137, 3.8, -686], fov: 64, stand: [137, 0.3, -704], steps: 60, settleMs: 3000 };` },
    { id: "firestation-plan", kind: "layout", label: "Engine Co. 7: the ground floor from above",
      focus: "BEFORE: a paved corner with four trees. AFTER: the apparatus floor: two engines nose to their doors, the turnout gear, hose and breathing sets, the pole; across the back the day room, the toilets, the watch office and the stair.",
      view: NEW("firestation", 137, -675, 34, 3.6) },
    // ---- the annex and the library
    { id: "annex-street", kind: "layout", label: "Court Street, between the federal building and the courthouse",
      focus: "BEFORE: a car park where the civic row had a gap; the City Hall Annex (where you file to run for office) was in no building you could walk to. AFTER: the Annex stands on Court Street facing the park, between the federal building and the courthouse.",
      view: `return { pos: [-73.6, 2.0, -742], look: [-95, 5.0, -762], fov: 62, stand: [-74.5, 0.3, -748], steps: 60, settleMs: 3000 };` },
    { id: "annex-plan", kind: "layout", label: "City Hall Annex: the ground floor from above",
      focus: "BEFORE: parked cars. AFTER: the Annex's public hall, its filing counter under the seal and the offices behind it, built in the real city instead of only in a test.",
      view: NEW("cityannex", -105, -760.5, 34) },
    { id: "library-street", kind: "layout", label: "Exchange Street, across from the Skyline tower",
      focus: "BEFORE: the front half of the shops' car park; the public library (the archives, the voter rolls) was in no building. AFTER: the Freeland Public Library stands on Exchange Street, its dome over the door; the car park is behind it, off the quay.",
      view: `return { pos: [74.3, 2.0, -742], look: [95, 5.0, -762], fov: 62, stand: [74.5, 0.3, -748], steps: 60, settleMs: 3000 };` },
    { id: "library-plan", kind: "layout", label: "The Public Library: the ground floor from above",
      focus: "BEFORE: parked cars. AFTER: the issue desk inside the door, the papers and armchairs in the corner, the stacks in rows, the reading tables with their lamps.",
      view: NEW("library", 105, -760.5, 34) },
    // ---- the park
    { id: "park-top", kind: "layout", label: "The park in the Civic Square, from above",
      focus: "BEFORE: a fountain, four benches, hedges and four trees: nothing to do and nowhere to go. AFTER: a playground (top left), a pavilion with picnic tables (top right) and public toilets (bottom left), each with a paved path to its door.",
      view: `return H.top(-43, -744, 64, { steps: 50, settleMs: 2500 });` },
    { id: "park-playground", kind: "fake3d", label: "The playground, from the path",
      focus: "BEFORE: lawn. AFTER: a fenced play area on a rubber surface with a self-closing gate: swings on A-frames, a slide on a roofed tower with its ladder, spring riders and a bench for the parents.",
      view: `return { pos: [-44.6, 1.75, -748.6], look: [-55.5, 0.9, -756.5], fov: 66, stand: [-44.6, 0.3, -748.6], steps: 40, settleMs: 2000 };` },
    { id: "park-pavilion", kind: "fake3d", label: "The pavilion",
      focus: "BEFORE: lawn and a tree. AFTER: an octagonal shelter on a stone plinth with steps: cast-iron columns, a railing, a slate roof with its ceiling and finial, two picnic tables inside.",
      view: `return { pos: [-41.4, 1.75, -750.5], look: [-31.7, 2.2, -757], fov: 64, stand: [-41.4, 0.3, -750.5], steps: 40, settleMs: 2000 };` },
    { id: "park-toilets", kind: "fake3d", label: "The public toilets",
      focus: "BEFORE: lawn. AFTER: a small block building with a pitched roof, two entrances (men, women) that are real openings with a privacy wall inside each, the cubicles and basins inside, a drinking fountain outside.",
      view: `return { pos: [-41.2, 1.75, -727.2], look: [-48.8, 1.5, -732.3], fov: 64, stand: [-41.2, 0.3, -727.2], steps: 40, settleMs: 2000 };` },
    // ---- the shops the city had none of
    { id: "shops-aerial", kind: "layout", label: "The south blocks from the air: the backlands",
      focus: "BEFORE: the yards between Market Street and the South Quay were wider than any yard needs, and the city had no hardware store, electronics shop, barber or chemist. AFTER: a barber and a chemist face each other on Court Street, an electronics shop on the avenue, a hardware store on Exchange Street; the yards are behind them.",
      view: `return H.air(0, -470, 150, 0, -610, { fov: 62, steps: 60, settleMs: 3000 });` },
    { id: "pharmacy-plan", kind: "layout", label: "Crownhill Pharmacy: the shop from above",
      focus: "BEFORE: the hospital's staff car park. AFTER: a chemist's: aisles of real goods, a drinks case, the dispensary counter at the back with the medicine shelving, the locked cabinet and the fridge behind the pharmacist, chairs to wait for a prescription.",
      view: NEW("pharmacy", -62, -596, 28) },
    { id: "barber-plan", kind: "layout", label: "Fresh Cuts barbershop from above",
      focus: "BEFORE: the projects' yard (and the barber trade had no shop downtown; where it stood it was two chairs in an empty hall). AFTER: a row of stations down one wall, each chair facing its mirror over a counter of tools, the basin at the end, the waiting chairs down the other wall.",
      view: NEW("barber", -100, -596, 26) },
    { id: "hardware-plan", kind: "layout", label: "Hammer & Nail Hardware from above",
      focus: "BEFORE: the dock yard. AFTER: a hardware store on Exchange Street: wall bays and gondola runs of real tools, the counter at the back.",
      view: NEW("hardware", 105, -596, 32) },
    { id: "electronics-plan", kind: "layout", label: "Volt Electronics from above",
      focus: "BEFORE: the car dealer's oversized forecourt. AFTER: an electronics shop on the avenue: phones, laptops and televisions on its bays and tables, the counter at the back.",
      view: NEW("electronics", 27, -596, 32) },
  ],
});
