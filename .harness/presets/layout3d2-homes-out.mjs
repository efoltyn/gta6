/* LAYOUT + FAKE-3D SWEEP, SECOND WAVE: HOMES OUTSIDE DOWNTOWN
   The towns' motels, flophouse and flats, the farmhouse, the ski lodge's
   guest floor and the town houses, before and after. One subject = one
   page = one finding. The stage is shared (lib/layout3d-stage.mjs).

   Every place is found by its name (the names the town recipes give their
   home lots, city/citytemplates.js), nearest a town's centre, after going
   there: a town is built only when the player comes near it. GO is that
   walk; it runs inside each view, so a page does not depend on the one
   before it.

   HARNESS TRAP: the town centres below are the world plan's (world/
   worldplan.js PLACES at this seed). The towns lane may move a town; the
   lookup then still finds the building by name anywhere (H.byName), it
   only walks to the old centre first. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const GO = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const near = (re, x, z) => { let best = null, bd = 1e18; for (const l of (CBZ.city.arena.lots || [])) { const b = l && l.building; if (!b || !re.test(String(b.name || ""))) continue; const d = Math.hypot(l.cx - x, l.cz - z); if (d < bd) { bd = d; best = l; } } return best; };
  const FIND = async (re, x, z) => {
    CBZ.player.pos.set(x, 2, z); for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30); await wait(1200);
    let l = near(re, x, z) || H.byName(re);
    if (!l) throw new Error("no building named " + re);
    for (let t = 0; t < 6 && !(l.building && l.building.group && l.building.ox != null); t++) { CBZ.player.pos.set(l.cx, 2, l.cz); for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30); await wait(800); }
    if (!(l.building && l.building.ox != null)) throw new Error("never built " + re);
    return l;
  };`;
const NR = [-2110, -260], CH = [490, 3095], SN = [600, -3630], FA = [3043, -1465], VE = [8500, -250], HA = [2650, -3090];
// the plan from above, the building pushed right and down out of the caption's corner
const SHIFT = `const shift = (v, b) => { const F = H.frame(b), h = v.pos[1] - v.look[1], hh = h * Math.tan(25 * Math.PI / 180), hw = hh * 1180 / 700;
  const lat = Math.max(0, hw - F.halfTan - 0.4), up = Math.max(0, hh - F.halfIn - 0.4) * 0.8;
  const sx = -F.tx * lat + F.nx * up, sz = -F.tz * lat + F.nz * up; v.pos[0] += sx; v.pos[2] += sz; v.look[0] += sx; v.look[2] += sz; return v; };`;
const PLAN = (re, c, floor, o) => `${GO} ${SHIFT} return (async () => { const l = await FIND(${re}, ${c[0]}, ${c[1]}); return Object.assign(shift(H.plan(l.building, ${floor}, ${JSON.stringify(Object.assign({ pad: 1.3 }, o || {}))}), l.building), { steps: 90 }); })();`;
const EYE = (re, c, args, o) => `${GO} return (async () => { const l = await FIND(${re}, ${c[0]}, ${c[1]}); return Object.assign(H.eye(l.building, ${args.join(", ")}, ${JSON.stringify(o || {})}), { steps: 90 }); })();`;
// a Pinecrest house you leave and come back to (the streamer frees the
// parcel when you are far and builds it again when you return)
const REVISIT = (floor) => `${GO} ${SHIFT} return (async () => { let l = await FIND(/^House$/, ${SN[0]}, ${SN[1]}); CBZ.player.pos.set(0, 2, -700); for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30); await wait(2500); CBZ.player.pos.set(l.cx, 2, l.cz); for (let i = 0; i < 90; i++) CBZ.stepSim(1 / 30); await wait(2500); l = await FIND(/^House$/, ${SN[0]}, ${SN[1]}); return Object.assign(shift(H.plan(l.building, ${floor}, { pad: 1.3 }), l.building), { steps: 90 }); })();`;
// a room on the ski lodge's guest floor, from just inside its door, looking
// along the wall a flat's kitchen ran down (interior_programs.js residential:
// the units the fit-out keeps for the floor)
const LODGE = `${GO} return (async () => { const l = await FIND(/Alpine Ski Lodge/, ${SN[0]}, ${SN[1]}); const b = l.building;
  CBZ.player.pos.set(b.ox, (b.floorTops ? b.floorTops[1] : 4) + 0.2, b.oz); for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await wait(800);
  const s = CBZ.fitoutSiteOf(b), f = s && s.floors[1], U = f && f.info && (f.info.units || []).filter((u) => u.plan && u.plan.F)[0];
  if (!U) throw new Error("no unit on the guest floor");
  const F = U.plan.F, sK = U.plan.sK, gy = (b.group && b.group.position.y) || 0, y = gy + U.y;
  const p0 = F.P(0.45, -sK * 0.25), p1 = F.P(2.4, sK * 0.9);
  return { pos: [b.ox + p0.x, y + 1.65, b.oz + p0.z], look: [b.ox + p1.x, y + 0.8, b.oz + p1.z], fov: 80, stand: [b.ox + p0.x, y + 0.1, b.oz + p0.z], steps: 90 }; })();`;
// a Harlan house's bathroom, from its door (a town no other page visits, so
// its houses are built fresh): the house plan finds it on both builds
const BATH = `${GO} return (async () => { const l = await FIND(/^House$/, ${HA[0]}, ${HA[1]}); const b = l.building, P = b._house; if (!P) throw new Error("no house plan");
  let R = null; for (const fl of P.floors) for (const r of fl.rooms) if (!R && r.type === "bath" && r.doors[0] && r.doors[0].wall === "front" && r.d1 - r.d0 >= 2.3 && r.t1 - r.t0 >= 1.6) R = r;
  if (!R) throw new Error("no bathroom with a bath");
  const F = P.F, gy = (b.group && b.group.position.y) || 0, y = gy + P.tops[R.k], dr = R.doors[0];
  // (the bath runs along the far wall: stand 1.4 m off it and look down into the tub)
  const tc = (R.t0 + R.t1) / 2, p0 = F.P(R.d1 - 1.45, tc + 0.25), p1 = F.P(R.d1 - 0.4, tc), st = F.P(R.d0 + 0.5, dr.a);
  return { pos: [b.ox + p0.x, y + 1.6, b.oz + p0.z], look: [b.ox + p1.x, y + 0.25, b.oz + p1.z], fov: 72, stand: [b.ox + st.x, y + 0.1, b.oz + st.z], steps: 90 }; })();`;

const subjects = [
  { id: "motel-plan", kind: "layout", label: "Neon Reef's Strip Motel, from above",
    focus: "BEFORE: the motel is a one-bedroom cottage: a sofa and a kitchen inside the front door, one bedroom, one bathroom. AFTER: a hall from the street door with the office counter just inside it, rooms to let off it with a bed, a bedside table, a TV and a wardrobe each, and a bathroom at the end.",
    view: PLAN("/^Strip Motel$/", NR, 0) },

  { id: "flophouse-ground", kind: "layout", label: "Neon Reef's flophouse: the ground floor",
    focus: "BEFORE: the flophouse is a family house: a living room, a kitchen, a dining room and a study round a hall. AFTER: the desk by the door, a residents' lounge across the hall, a small rented room and a shared bathroom at the end.",
    view: PLAN("/Neon Flophouse/", NR, 0) },

  { id: "flophouse-upstairs", kind: "layout", label: "Neon Reef's flophouse: upstairs",
    focus: "BEFORE: four family bedrooms and one bathroom off a landing. AFTER: small rented rooms with a single bed, a chair and a hook rail each, a shared kitchen across the hall and a shared bathroom at the end.",
    view: PLAN("/Neon Flophouse/", NR, 1) },

  { id: "dock-row-flats", kind: "layout", label: "Cape Harbor's Dock Row Flats, from above",
    focus: "BEFORE: the building called Dock Row Flats is one family house. AFTER: a shared hall from the street door and two flats off it, each behind its own front door: a lobby, a living room with its kitchen, a bathroom, a bedroom.",
    view: PLAN("/Dock Row Flats/", CH, 0) },

  { id: "farmhouse-ground", kind: "layout", label: "The farmhouse in Coyle Valley: the ground floor",
    focus: "BEFORE: the farm family's house is a hall of five bare rooms with one bed in each: no kitchen, no bathroom, no living room. AFTER: a centre hall with the stair, the farm kitchen and the dining room on one side, the parlour, the study and a bedroom on the other, a washroom.",
    view: PLAN("/^Farmhouse$/", FA, 0) },

  { id: "farmhouse-upstairs", kind: "layout", label: "The farmhouse: upstairs",
    focus: "BEFORE: the same five bare rooms with a bed each, and a stair in a box in the corner. AFTER: the stair comes up the hall; bedrooms off both sides and the family bathroom at the end.",
    view: PLAN("/^Farmhouse$/", FA, 1) },

  { id: "residences-upstairs", kind: "layout", label: "Veridia's Spire Residences: upstairs",
    focus: "BEFORE: the block called Spire Residences is one family house: upstairs, four bedrooms and a bathroom off the landing. AFTER: the stair comes up a shared hall to two flats, each behind its own front door with its own living room, kitchen, bathroom and bedroom.",
    view: PLAN("/Spire Residences/", VE, 1) },

  { id: "lodge-room", kind: "layout", label: "The Alpine Ski Lodge: a guest room, from its door",
    focus: "BEFORE: the rooms on the lodge's guest floor are flats: a kitchen run with a hob, an oven and a fridge inside every door. AFTER: a guest room: a dresser with a lamp and a luggage rack inside the door, and no kitchen.",
    view: LODGE },

  { id: "house-come-back", kind: "layout", label: "A Pinecrest house, after you have been away and come back",
    focus: "BEFORE: the house the town builds again when you return is an empty box: no rooms, no doors, no stair, no furniture. AFTER: it comes back with its hall, its rooms and doors, its stair and its furniture.",
    view: REVISIT(0) },

  { id: "house-come-back-upstairs", kind: "layout", label: "The same Pinecrest house: upstairs",
    focus: "BEFORE: the upper floor of the house you came back to is a bare plate, and no stair reaches it. AFTER: the landing at the head of the stair, the bedrooms and the bathroom.",
    view: REVISIT(1) },

  { id: "bathtub", kind: "fake3d", label: "A town house's bathroom: the bath",
    focus: "BEFORE: the bath is a solid white block with a grey line painted on its lid. AFTER: a tub you could get into: an apron, a back and two ends round a basin, a rolled rim, the plug.",
    view: BATH },
];

export default layout3dPreset({
  id: "layout3d2-homes-out",
  title: "Homes outside downtown",
  description: "The towns' motel, flophouse and flats get the plans their names say; the farmhouse and the ski lodge's guest floor become a farmhouse and guest rooms; a town house you come back to keeps its rooms; the bath is a vessel.",
  subjects,
});
