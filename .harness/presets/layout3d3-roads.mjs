/* layout3d3-roads — the third wave's road pages: what the second wave left
   open on the road network. The bends it did not make (the Saltlands Highway
   along the head of the gulf and across the desert, the Valley Highway's
   6.5 km freeway), the Crosstown junction (two freeways meeting flat), the
   Coast Freeway's south end, the bends nobody could see from the driver's
   seat, the airport's arrival and kerb road, and the play checks: walking a
   bridge, a boat under one, a car on the kerb road, traffic in a town.

   Every view finds its place from a fixed world coordinate (the plan's own
   numbers: world/worldplan.js), so the same camera stands over the same
   ground on the build before and the build after. A "play" page shows the
   state a play check left (city/ eval: .harness/presets/lib notes). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// HARNESS TRAP: a highway's paint and rails are shown by the distance from
// the camera that draws them (city/highways.js detailCull); a page whose
// camera arrives from far away needs a second frame. clipY: 9000 cuts nothing
// and makes the stage draw twice (the second wave's roads preset found it).

// standing on the road, at a driver's eye height, looking along it
const eye = (x, z, tx, tz, h, fov) => `
  const f = (a, b) => (CBZ.floorAt ? CBZ.floorAt(a, b) : 0) || 0;
  const y = f(${x}, ${z}), y2 = f(${tx}, ${tz});
  return { pos: [${x}, y + ${h || 1.35}, ${z}], look: [${tx}, y2 + 1.1, ${tz}], fov: ${fov || 58}, far: 4000,
    stand: [${x}, y + 0.3, ${z}], steps: 90, settleMs: 3500, again: true, clipY: 9000 };`;

export default layout3dPreset({
  id: "layout3d3-roads",
  title: "Roads, third wave",
  description: "The bends, the Crosstown interchange, the Coast Freeway's end, the airport's arrival and kerb road, and play checks on the bridges, the kerb road and the towns",
  subjects: [
    // ---------------------------------------------------- 1. still straight
    { id: "saltlands-gulf-head", kind: "layout", label: "The Saltlands Highway along the head of the gulf, from 1,900 m (north is up)",
      focus: "BEFORE: 2.8 km ruled dead straight behind the beach, then a square corner down the gulf shore. AFTER: straight only over the river bridge and where the farm road joins; between them it swings inland, and past the farm road it cuts the gulf's corner on a long diagonal 250 m off the shore.",
      view: `return H.top(2350, 80, 1900, { clipY: 9000 });` },
    { id: "saltlands-desert", kind: "layout", label: "The Saltlands Highway across the desert to Dry Gulch, from 2,900 m (north is up)",
      focus: "BEFORE: down the gulf shore, a square corner, then 2.1 km ruled along the desert's middle to the town. AFTER: from the shore it crosses the dunes on one long diagonal and comes round onto the town's street for the last 370 m.",
      view: `return H.top(4400, 1300, 2900, { clipY: 9000 });` },
    { id: "saltlands-bend-drivers-seat", kind: "layout", label: "Driving east along the head of the gulf",
      focus: "BEFORE: a ruled line to the horizon. AFTER: past the river bridge the road swings left inland; yellow chevrons on the outside of the bend show which way.",
      view: eye(1760, -98.2, 2000, -140) },
    { id: "valley-highway-bends", kind: "layout", label: "The Valley Highway leaving the Mercy Valley road, from 1,700 m (north is up)",
      focus: "BEFORE: from the valley road east it was one ruled line, 6.5 km to the corner above Veridia. AFTER: it bends north up the valley, crosses the river and runs past the farm road, the Capitol drive and Harlan 120 m further up, then bends back down to Karvel's edge.",
      view: `return H.top(1700, -3300, 1700, { clipY: 9000 });` },
    { id: "valley-highway-drivers-seat", kind: "layout", label: "On the Valley Highway, eastbound, 100 m from the valley road",
      focus: "BEFORE: six lanes ruled to the horizon. AFTER: the freeway swings left up the valley ahead.",
      view: eye(560, -3243, 900, -3320, 1.5) },
    // ------------------------------------------------- 2. the Crosstown junction
    { id: "crosstown-interchange", kind: "layout", label: "The Crosstown junction from 800 m (north is up; the West Shore Highway's flyover at the bottom)",
      focus: "BEFORE: the Coast Freeway and the Crosstown Freeway, six lanes each, met flat in a T. AFTER: a flyover lifts the Crosstown Freeway's westbound traffic over the junction and down onto the Coast Freeway southbound, and a slip road takes the northbound traffic round onto the Crosstown Freeway.",
      view: `return H.top(-2380, -950, 800, { clipY: 9000 });` },
    { id: "crosstown-flyover", kind: "layout", label: "The Crosstown junction from the south-west",
      focus: "BEFORE: a flat T of two six-lane freeways. AFTER: the flyover on its piers, climbing off the Crosstown Freeway, over the junction and down beside the Coast Freeway.",
      view: `return H.air(-2600, -860, 110, -2380, -1150, { clipY: 9000 });` },
    // ------------------------------------------- 3. the Coast Freeway's south end
    { id: "coast-freeway-south-end", kind: "layout", label: "The Coast Freeway's south end in Kingsport, from 600 m (north is up)",
      focus: "BEFORE: six lanes stopped in a rounded stub in the middle of a block, between two warehouses, 150 m short of the next street. AFTER: the freeway runs on to the port avenue and meets it in a T junction, its deck flush with the avenue's kerb.",
      view: `return H.top(-2380, 4250, 600, { clipY: 9000 });` },
    { id: "coast-freeway-port-avenue", kind: "layout", label: "Where the Coast Freeway meets Kingsport's port avenue",
      focus: "BEFORE: the freeway ended on a lawn in the block behind the avenue. AFTER: it comes down to the avenue and joins it in a T.",
      view: `return H.air(-2330, 4470, 40, -2380, 4370, { clipY: 9000 });` },
    // -------------------------------------------- 4. bends from the driver's seat
    { id: "pass-road-bend-drivers-seat", kind: "layout", label: "Driving north up the Mercy Pass Road, 60 m before its first bend",
      focus: "BEFORE: the bend ahead read only by the white marker posts. AFTER: yellow chevron boards stand on the outside of the bend and point the way it turns.",
      view: eye(-1948.2, -2640, -1925, -2830) },
    { id: "brandt-road-bend-drivers-seat", kind: "layout", label: "Driving east along Brandt Road, 70 m before its long bend",
      focus: "BEFORE: the bend was a slight shift of the road far ahead. AFTER: chevron boards on the outside of the bend mark it and its direction.",
      view: eye(-1830, -2348.2, -1550, -2300) },
    // ---------------------------------------------------- 5. the bridges, in play
    { id: "bridge-walked", kind: "play", label: "Checked in play: walking across the Saltlands Highway bridge over the river mouth",
      focus: "The player walked the bridge end to end: up the approach, along the deck 2.7 m over the water between its railings, and down the far side, without falling in or swimming. (The same on the build before.)",
      view: `const f = (a, b) => (CBZ.floorAt ? CBZ.floorAt(a, b) : 0) || 0; const y = f(1563, -98);
        return { pos: [1522, y + 2.3, -93.5], look: [1566, y + 0.9, -98.5], fov: 55, stand: [1563, y + 0.15, -98], showPlayer: true, steps: 30, settleMs: 1500, clipY: 9000 };` },
    { id: "boat-under-bridge", kind: "play", label: "Checked in play: a speedboat under the Saltlands Highway bridge",
      focus: "A speedboat was driven down the river under the bridge's middle bay and out the other side: it kept to the water and passed between the piers under the deck. (The same on the build before.)",
      view: `const m = CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName("Speedboat") : null;
        if (m && !window.__roadsBoat) { const c = CBZ.cityMakeCar(1563, -103, 0.18, false, m, 0); if (c) { c.ai = false; c.v = 0; c.road = null; window.__roadsBoat = c; } }
        return H.air(1612, -40, 4, 1560, -102, { fov: 55, steps: 10, settleMs: 900, clipY: 9000 });` },
    // ------------------------------------------------------ 6 + 7. the airport
    { id: "airport-gate", kind: "layout", label: "Arriving at Halloran Field: the causeway at the airport gate",
      focus: "BEFORE: the six-lane causeway stepped down to a 14 m road at the fence, and its traffic's outer lanes ran on across the grass to the junction inside. AFTER: the causeway's full width runs through a gate as wide as it and meets the airport road in a T inside the fence.",
      view: `return H.air(70, -360, 60, 0, -270, { clipY: 9000 });` },
    { id: "airport-kerb-road", kind: "layout", label: "The terminal front and its kerb road, from the fields south of it",
      focus: "BEFORE: the road cars follow along the front ran 5.5 m into the terminal; the drop-off lane was a 3 m strip at the glass and there was no road in front of the doors. AFTER: a 4 m footway runs along the doors under the canopy, and a two-lane kerb road lies beyond it the whole length of the terminal.",
      view: `return H.air(-60, 120, 60, -150, 38, { clipY: 9000 });` },
    // ----------------------------------------------- 8. a car on the kerb road
    { id: "kerb-road-car", kind: "play", label: "Checked in play: a car pulled up at the terminal's kerb",
      focus: "BEFORE: placed on the kerb road's path, a car in the lane by the doors stood half inside the terminal's glass. AFTER: the same lane is on the road beyond the footway; cars were driven along it both ways and stayed on the road, clear of the building and the low wall.",
      view: `const A = CBZ.city.arena;
        const kerb = A.roads.find((r) => r.district === "airport" && !r.vertical && r.len > 250 && r.z > 20 && r.z < 60);
        if (!kerb) throw new Error("no kerb road");
        const c = window.__roadsKerbCar || (CBZ.cityCars || []).find((q) => q && q.ai && q.road && !q.dead && !q.player && q.group && !q._patrolCar);
        if (!c) throw new Error("no car");
        window.__roadsKerbCar = c;
        const lane = CBZ.roadLaneCenter(kerb, -1, 0), x = -250;
        CBZ.roadPlace(c, { road: kerb, vertical: false, dirSign: -1, lane: lane, laneIdx: 0, x: x, z: kerb.z + lane, heading: -Math.PI / 2 });
        c.v = 0; c.baseV = 0;
        return { pos: [x - 20, 7, 66], look: [x + 4, 1.2, 40], fov: 50, stand: [x - 12, 0.2, 60], steps: 4, settleMs: 500, clipY: 9000 };` },
    // ---------------------------------------------------- 9. traffic in a town
    { id: "town-traffic", kind: "play", label: "Checked in play: traffic in Brandt Crossing",
      focus: "The player stood in the town and the game ran for half a minute: cars came into the town's streets and drove them. Counted in six towns on both builds (see the checks page).",
      view: `const tx = 300, tz = -2268;
        CBZ.player.pos.set(tx, 0.3, tz);
        for (let i = 0; i < 420; i++) { if (CBZ.camera) { CBZ.camera.position.set(tx + 8, 26, tz + 20); CBZ.camera.lookAt(tx, 0, tz); } CBZ.stepSim(1 / 30); }
        return H.air(tx + 70, tz + 120, 60, tx - 10, tz - 10, { steps: 4, settleMs: 400, clipY: 9000 });` },
  ],
});
