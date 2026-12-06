/* layout3d2-base-docks-vessels — Fort Brandt's buildings from the inside,
   the marina's harbour office and the container terminal's gatehouse.

   Fort Brandt's views find the base from CBZ._militaryBase (both builds
   publish it; its centre is fixed), and work in the base plan's own metres
   (world/basekit.js: centre 0,0, +z toward the airfield). The marina's from
   CBZ.cityMarina.site().office, the docks' from the terminal's fixed gate. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const FB = `const B = CBZ._militaryBase; const C = B ? B.center : { x: -3160, z: -2350 };
const L = (x, y, z) => [C.x + x, y, C.z + z];
const down = (x, z, h, clip, o) => Object.assign({ pos: [C.x + x, h, C.z + z + h * 0.18], look: [C.x + x, 0, C.z + z], up: [0, 0, -1], fov: 50, clipY: clip, stand: L(x, 0.3, z + 30), steps: 90, settleMs: 3000, again: true }, o || {});
`;

const AFS = `const AF = CBZ.airframes; if (!AF) throw new Error("no airframes");
const K = window.__ckp || (window.__ckp = {}); const O = [420, 430, -1650];
const get = (id, type, opts, dx) => { let g = K[id]; if (!g || !g.parent) { g = AF.build(type, opts || {}); g.position.set(O[0] + dx, O[1], O[2]); CBZ.scene.add(g); g.updateMatrixWorld(true); K[id] = g; } return g; };
const P = (g, x, y, z) => [g.position.x + x, g.position.y + y, g.position.z + z];
const V = (g, p, l, o) => { const pos = P(g, p[0], p[1], p[2]); AF.lodTick(1, new THREE.Vector3(pos[0], pos[1], pos[2])); return Object.assign({ pos, look: P(g, l[0], l[1], l[2]), fov: 72, near: 0.04, steps: 2, again: true, stand: [O[0], 2, O[2] + 40] }, o || {}); };
`;

export default layout3dPreset({
  id: "layout3d2-base-docks-vessels",
  title: "Fort Brandt, the docks and the marina",
  description: "The army base's buildings fitted out as the rooms they are named for, the harbour office opened, the dock gatehouse built.",
  subjects: [
    {
      id: "base-hq-ground", kind: "layout", label: "Fort Brandt headquarters: ground floor from above",
      focus: "BEFORE: one empty 36 by 22 m hall with grass growing through the floor. No desk, no office, no armoury. AFTER: a duty desk facing the door, the commander's office on the left, the armoury behind a wall on the right with an issue hatch and counter, the orderly room and toilets behind.",
      view: FB + `return down(-110, -108, 46, 2.6);`,
    },
    {
      id: "base-hq-armoury", kind: "layout", label: "Fort Brandt headquarters: from the entrance toward the armoury",
      focus: "BEFORE: the base's armoury was a point on the floor of the empty hall, in view of the door. AFTER: a solid wall with one barred hatch over a steel counter. The racks of rifles and the ammunition shelves are behind it, reached by a steel door from the corridor.",
      view: FB + `return { pos: L(-111.5, 1.65, -100.6), look: L(-104.6, 1.35, -105.6), fov: 66, stand: L(-110, 0.3, -90), steps: 60, again: true };`,
    },
    {
      id: "base-hq-first", kind: "layout", label: "Fort Brandt headquarters: first floor from above",
      focus: "BEFORE: another empty hall. A headquarters with no operations room and no radio room. AFTER: an operations floor with the map table and wall maps and watch desks, and a walled radio room with its racks and operator desks.",
      view: FB + `return down(-110, -108, 46, 6.0);`,
    },
    {
      id: "base-barracks", kind: "layout", label: "Fort Brandt barracks: ground floor from above",
      focus: "BEFORE: a 44 m empty hall with grass for a floor. No bed, no locker, no washroom. AFTER: a hall at the door, a dormitory bay either side with bunks, wall lockers and foot lockers, and a washroom behind the hall with basins, toilets and showers.",
      view: FB + `return down(-70, -172, 44, 2.6);`,
    },
    {
      id: "base-barracks-bay", kind: "layout", label: "Fort Brandt barracks: a dormitory bay at eye height",
      focus: "BEFORE: a long empty room with meadow grass to the knee. AFTER: steel bunk beds with blankets and pillows, a ladder to the top bunk, a double locker between each pair, a foot locker at each bed.",
      view: FB + `return { pos: L(-64.2, 1.65, -171.0), look: L(-53, 0.9, -176.5), fov: 70, stand: L(-70, 0.3, -160), steps: 60, again: true };`,
    },
    {
      id: "base-mess", kind: "layout", label: "Fort Brandt: the mess hall from above",
      focus: "BEFORE: the base had four barracks and nowhere to eat; this block was a fourth empty barracks. AFTER: the mess hall. Tables and benches, a serving line with hot wells and a sneeze guard, and the kitchen behind its wall: ranges under a hood, a steam kettle, prep tables, pot sinks and a cold room.",
      view: FB + `return down(0, -172, 44, 2.6);`,
    },
    {
      id: "base-crash-rescue", kind: "layout", label: "Fort Brandt: the crash-rescue station from the field",
      focus: "BEFORE: the airfield's fire station was a brick box with one small door. No fire engine could get in or out, and there was none. AFTER: a fire station with two apparatus bays open to the field, a crew block, a watch room and a hose tower, and an engine in each bay.",
      view: FB + `return { pos: L(40, 13, 78), look: L(22, 3, 38), fov: 55, stand: L(22, 0.3, 70), steps: 90, again: true };`,
    },
    {
      id: "base-ops", kind: "layout", label: "Fort Brandt: the airfield operations block from above",
      focus: "BEFORE: an empty hall. AFTER: a dispatch counter with status boards behind it, a walled briefing room with a screen and rows of chairs, and flight planning tables under a wall map.",
      view: FB + `return down(64, 36, 38, 2.6);`,
    },
    {
      id: "base-tower-cab", kind: "fake3d", label: "Fort Brandt: the control tower's cab, roof cut away",
      focus: "BEFORE: a ring of glass round a bare floor. Nothing to control anything with. AFTER: a ring of consoles under the glass with raked panels and screens, the supervisor's desk with the radar screen, chairs and binoculars on a stand.",
      view: FB + `return { pos: L(-18, 40, 37), look: L(-18, 24.6, 29), fov: 46, clipY: 26.4, stand: L(-14, 0.3, 60), steps: 60, again: true };`,
    },
    {
      id: "capeharbor-tower-cab", kind: "fake3d", label: "Cape Harbor Regional: the control tower's cab, roof cut away",
      focus: "BEFORE: the airport's control tower cab was raked glass round an empty floor. AFTER: the controllers' console ring with raked panels and screens, the supervisor's desk with the radar screen, chairs and binoculars on a stand.",
      view: `const ap = CBZ.airportById && CBZ.airportById("capeharbor-air");
if (!ap || !ap.toWorldL) { const R = (CBZ.city.arena.regions || []).find(function (r) { return /Cape Harbor Regional$/.test(r.name || ""); }); const cx = R ? (R.minX + R.maxX) / 2 : 838, cz = R ? (R.minZ + R.maxZ) / 2 : 3609;
  return { pos: [cx, 300, cz + 1], look: [cx, 0, cz], stand: [cx, 0.5, cz], steps: 200, settleMs: 6000, again: true }; }
const w = ap.toWorldL(-122, 232);
const Y = ap.y || 0;
return { pos: [w.x + 6.5, Y + 40, w.z + 7.5], look: [w.x, Y + 24.2, w.z], fov: 44, clipY: Y + 26.6, stand: [w.x + 20, 0.5, w.z + 20], steps: 150, settleMs: 5000, again: true };`,
    },
    {
      id: "base-hangar", kind: "fake3d", label: "Fort Brandt: inside a maintenance hangar",
      focus: "BEFORE: the jet in an empty shed on a meadow, and a single brown block along the back wall for a workbench. AFTER: benches with vices and pegboards, rolling tool chests, a jet engine on its stand, a maintenance platform with steps, parts racking, drums, extinguisher trolleys and a glazed shift office.",
      view: FB + `return { pos: L(-121, 2.6, 27), look: L(-136, 1.1, 15.5), fov: 66, stand: L(-118, 0.3, 70), steps: 90, again: true };`,
    },
    {
      id: "base-motor-pool", kind: "fake3d", label: "Fort Brandt: inside a motor-pool shed",
      focus: "BEFORE: each bay of the vehicle sheds held a brown block for a workbench and a red block for a tool chest. AFTER: a workbench with legs, a shelf, a pegboard of tools and a vice; a rolling tool chest with its drawers; a tyre rack; oil drums; an extinguisher on each bay wall.",
      view: FB + `return { pos: L(92, 2.6, -110), look: L(98, 0.9, -126), fov: 64, stand: L(96, 0.3, -100), steps: 60, again: true };`,
    },
    {
      id: "base-guardhouse", kind: "layout", label: "Fort Brandt: the guardhouse at the main gate from above",
      focus: "BEFORE: an empty room. Nobody could watch the gate from it. AFTER: the gate desk under the window with CCTV screens and the barrier controls, the key press, a rifle rack and an extinguisher.",
      view: FB + `return down(226, -24, 16, 2.6);`,
    },
    {
      id: "marina-office", kind: "layout", label: "The marina's harbour office, upper storey cut away",
      focus: "BEFORE: a sealed block. Its glass door was painted on the wall, there was no inside, and the harbourmaster stood inside the solid. AFTER: the ground floor is a room. The door stands open, the windows are glass, and inside are the counter boaters pay at, his desk with the VHF set, a chart table, the berth key board and the tide board.",
      view: `const s = CBZ.cityMarina.site(); const o = s.office; return { pos: [o.x + 8.5, 9.5, o.z + 5.5], look: [o.x - 0.5, 0.4, o.z - 0.3], fov: 50, clipY: 3.0, stand: [o.x + 10, 0.6, o.z + 4], steps: 60, again: true };`,
    },
    {
      id: "boat-wheels", kind: "fake3d", label: "Boats: the sailing yacht's wheel at the binnacle",
      focus: "BEFORE: every boat's steering wheel was a solid disc, a cylinder 6 cm thick, on the sailing yacht's binnacle and at the trawler's and the superyacht's helms. AFTER: a wheel: a rim, spokes and a hub, and on the trawler the turned handles past the rim. Each is still one mesh on the hull.",
      view: `const s = CBZ.cityMarina.site(); const X = s.QX + 160, Z = s.BZ;
if (!window.__bwheels) { const a = CBZ.marineHulls.build("sloop"); a.position.set(X, 0, Z); CBZ.scene.add(a); const b = CBZ.marineHulls.build("trawler"); b.position.set(X + 3.2, 0, Z + 9.0); CBZ.scene.add(b); window.__bwheels = [a, b]; }
return { pos: [X + 1.3, 2.75, Z - 4.4], look: [X + 0.4, 1.9, Z + 1.0], fov: 58, stand: [s.QX - 6, 0.6, s.BZ], steps: 30 };`,
    },
    {
      id: "dock-gatehouse", kind: "fake3d", label: "Kingsport Docks: the gatehouse and barrier",
      focus: "BEFORE: a white block with a grey rectangle for a window, no door, a slab roof, and the barrier a stick on a grey cube. AFTER: a cabin glazed all round with a door from the yard, the gate clerk's desk under the lane window, and a striped boom on a motor cabinet resting on a post across the lane.",
      view: `return { pos: [-2748, 4.2, 4598], look: [-2756.5, 1.3, 4609], fov: 58, stand: [-2745, 0.5, 4590], steps: 120, again: true };`,
    },
    {
      id: "dock-shed", kind: "layout", label: "Kingsport Docks: a transit shed, from its open door",
      focus: "BEFORE: the transit sheds were solid blocks with roller doors painted on them. From the yard you walked into a wall. AFTER: the walls stand round real door openings and one door a side is rolled up. Inside: the portal frames that carry the roof, rows of pallet racking with goods, painted aisles.",
      view: `return { pos: [-2822, 3.2, 4607.5], look: [-2822, 2.2, 4628], fov: 64, stand: [-2822, 0.5, 4600], steps: 120, again: true };`,
    },
    { id: "airliner-flight-deck", kind: "fake3d", label: "Airliner flight deck",
      focus: "BEFORE: the panel was a blank grey box (its screens faced the nose), there was a hole under it to the sky, no side-sticks, two rods for throttles, glowing blue stripes overhead. AFTER: screens face the pilots, knee panel, pedals and a nose wall under it, side-sticks on armrests, a real throttle pedestal, rows of overhead switches.",
      view: AFS + `const g = get("nb", "narrowbody", {}, 0); return V(g, [0.62, 4.75, 15.0], [0.35, 4.1, 16.4], { fov: 80 });` },
    { id: "airliner-galley", kind: "fake3d", label: "Airliner front galley and toilet",
      focus: "BEFORE: the galley was one black block and the toilet a white box with a door drawn on it. AFTER: trolleys in their bays, a worktop with boilers, ovens and lockers above; the toilet is a room with an open door.",
      view: AFS + `const g = get("nb", "narrowbody", {}, 0); return V(g, [0.35, 5.0, 10.9], [-0.4, 4.3, 13.4], { fov: 78 });` },
    { id: "private-jet-cabin", kind: "fake3d", label: "Private jet rear cabin",
      focus: "BEFORE: the wing stuck up through the cabin floor under the sofa, the galley was one brown box, and the toilet was a flat brown slab across the cabin with no door. AFTER: the wing passes under a flat floor; a galley counter with a sink; the toilet has a doorway, a half-open door and a toilet inside.",
      view: AFS + `const g = get("bj", "bizjet", {}, 90); return V(g, [0, 2.8, -1.6], [0, 2.1, 5.5], { fov: 75 });` },
    { id: "helicopter-cockpit", kind: "fake3d", label: "Helicopter cockpit",
      focus: "BEFORE: a box for a panel with its screens facing away, a box for a console, nothing to fly with. AFTER: screens face the pilots, a centre console with radios, a cyclic, collective and pedals for each pilot, an overhead switch console.",
      view: AFS + `const g = get("he", "heli", { variant: "civil" }, 150); return V(g, [0, 0.85, 0.2], [0, 0.0, 2.7], { fov: 80 });` },
  ],
});
