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

// THE PLAY PRELUDE: what every play view starts with (a view body is a plain
// function: the check runs inside an async arrow it returns)
const PLAY = `return (async () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const P = CBZ.player, K = CBZ.keys || {}, A = CBZ.city.arena;
  const rnd = (v, d) => Math.round(v * (d || 10)) / (d || 10);
  const camAt = (x, y, z) => { const c = CBZ.camera; if (c) { c.position.set(x + 8, (y || 0) + 26, z + 20); c.lookAt(x, y || 0, z); c.updateMatrixWorld(true); } };
  const keysUp = () => { for (const k of ["w", "a", "s", "d", "shift", " "]) K[k] = false; };
  const outOfCar = () => { if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30); } };
  const unproxy = () => { const CI = CBZ.carInstances; if (!CI || !CI.release) return; for (const o of (CBZ.cityCars || [])) if (o && o._proxy && o.ai) { try { CI.release(o); } catch (e) {} } };
  const swimming = () => !!(P.swimming || (CBZ.citySwimming && (typeof CBZ.citySwimming === "function" ? CBZ.citySwimming() : CBZ.citySwimming)));
  const bridges = CBZ.roadBridges ? CBZ.roadBridges() : [];
  const pickB = (route, x, z) => bridges.filter((b) => b.route === route).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
`;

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
      view: eye(560, -3243, 900, -3295, 1.5) },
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
    // (A play page RUNS its check in the live game, on each build, and prints
    //  what it measured under its caption: the stage shows `note` and hands
    //  `data` back to the runner, which keeps it in metadata.json.)
    { id: "bridge-walked", kind: "play", label: "Checked in play: walking the bridges",
      focus: "The player was walked across four of the bridges in the running game, holding forward, from the foot of one approach to past the far one.",
      view: PLAY + `
        const res = [];
        for (const [nm, route, x, z] of [["River-mouth bridge", "C0", 1561, -100], ["Mercy Ford bridge", "C11", 1320, -2350], ["Valley Highway bridge", "R3", 1464, -3370], ["Overseas trestle", "C2", 5900, 6542]]) {
          const b = pickB(route, x, z);
          if (!b) { res.push({ nm: nm, err: "no bridge here" }); continue; }
          outOfCar(); keysUp();
          const half = b.length / 2 + 16, lat = 2.0;
          const ax = b.vertical ? b.x + lat : b.x - half, az = b.vertical ? b.z - half : b.z + lat;
          const g0 = CBZ.floorAt ? (CBZ.floorAt(ax, az) || 0) : 0;
          P.pos.set(ax, g0 + 0.15, az); if (P.vel) P.vel.set(0, 0, 0);
          for (let i = 0; i < 20; i++) { camAt(ax, g0, az); CBZ.stepSim(1 / 30); }
          let midY = null, wet = 0, steps = 0, reached = false;
          const yaw = b.vertical ? Math.PI : -Math.PI / 2;
          for (; steps < 1500; steps++) {
            if (CBZ.cam) CBZ.cam.yaw = yaw;
            K.w = true; K.shift = true;
            camAt(P.pos.x, P.pos.y, P.pos.z);
            CBZ.stepSim(1 / 30);
            if (steps % 150 === 0) await tick();
            const along = b.vertical ? P.pos.z - b.z : P.pos.x - b.x;
            if (midY == null && along > 0) midY = P.pos.y;
            if (swimming()) wet++;
            if (along > half - 2) { reached = true; break; }
          }
          keysUp();
          res.push({ nm: nm, span: b.length, reached: reached, s: rnd(steps / 30), mid: midY == null ? null : rnd(midY, 100), wet: wet, end: [Math.round(P.pos.x), rnd(P.pos.y), Math.round(P.pos.z)] });
        }
        const note = res.map(function (r) {
          if (r.err) return r.nm + ": " + r.err;
          return r.nm + " (" + r.span + " m span): " + (r.reached ? "crossed in " + r.s + " s" : "NOT crossed, stopped at " + r.end.join(", ")) + ", feet " + r.mid + " m up at mid-span" + (r.wet ? ", in the water " + r.wet + " frames" : ", never in the water");
        }).join("\\n");
        const y = CBZ.floorAt ? (CBZ.floorAt(1563, -98) || 0) : 0;
        return { pos: [1522, y + 2.3, -93.5], look: [1566, y + 0.9, -98.5], fov: 55, stand: [1563, y + 0.15, -98], showPlayer: true, steps: 30, settleMs: 1500, clipY: 9000, note: note, data: { walks: res } };
      })();` },
    { id: "boat-under-bridge", kind: "play", label: "Checked in play: a speedboat under the bridges",
      focus: "A speedboat was taken to the river 70 m above three of the bridges, the player took the wheel and held the throttle down through the middle bay. Pictured: the river-mouth bridge.",
      view: PLAY + `
        const model = CBZ.cityEcon && CBZ.cityEcon.carByName ? CBZ.cityEcon.carByName("Speedboat") : null;
        const res = [];
        for (const [nm, route, x, z, hd] of [["River-mouth bridge", "C0", 1561, -100, 0.18], ["Mercy Ford bridge", "C11", 1320, -2350, 0.2], ["Valley Highway bridge", "R3", 1464, -3370, -0.27]]) {
          const b = pickB(route, x, z);
          if (!b || !model) { res.push({ nm: nm, err: !b ? "no bridge here" : "no speedboat model" }); continue; }
          outOfCar(); keysUp();
          const bay = b.length / b.bays, k = b.bays % 2 ? 0 : 0.5;
          const bx = b.vertical ? b.x : b.x + k * bay, bz = b.vertical ? b.z + k * bay : b.z;
          const back = 70, sx = bx - Math.sin(hd) * back, sz = bz - Math.cos(hd) * back;
          let c = null;
          try { c = CBZ.cityMakeCar(sx, sz, hd, false, model, 0); } catch (e) { c = null; }
          if (!c) { res.push({ nm: nm, err: "no boat made" }); continue; }
          c.ai = false; c.v = 0; c.road = null;
          P.pos.set(sx + 2, 0.5, sz + 2);
          for (let i = 0; i < 10; i++) { camAt(sx, 0, sz); CBZ.stepSim(1 / 30); }
          try { CBZ.cityEnterVehicle(c, { instant: true }); } catch (e) {}
          let at = false;
          for (let i = 0; i < 60 && !at; i++) { CBZ.stepSim(1 / 30); at = !!(P.driving && (P._vehicle === c || CBZ.playerCar === c || c.player)); }
          if (!at) { res.push({ nm: nm, err: "could not take the wheel" }); continue; }
          let passed = false, steps = 0, minY = 9, maxY = -9, vmax = 0, yUnder = null, lastA = null, stuck = 0;
          for (; steps < 600; steps++) {
            K.w = true; camAt(c.pos.x, 0, c.pos.z); CBZ.stepSim(1 / 30);
            if (steps % 150 === 0) await tick();
            const yy = c.group ? c.group.position.y : c.pos.y;
            if (yy < minY) minY = yy; if (yy > maxY) maxY = yy; vmax = Math.max(vmax, Math.abs(c.v || 0));
            const along = (c.pos.x - bx) * Math.sin(hd) + (c.pos.z - bz) * Math.cos(hd);
            if (yUnder == null && Math.abs(along) < 3) yUnder = yy;
            if (lastA != null && Math.abs(along - lastA) < 0.01 && steps > 60) stuck++;
            lastA = along;
            if (along > 45) { passed = true; break; }
          }
          keysUp();
          res.push({ nm: nm, passed: passed, s: rnd(steps / 30), v: rnd(vmax), y: [rnd(minY, 100), rnd(maxY, 100)], yUnder: yUnder == null ? null : rnd(yUnder, 100), stuck: stuck, end: [Math.round(c.pos.x), Math.round(c.pos.z)] });
          outOfCar();
        }
        const note = res.map(function (r) {
          if (r.err) return r.nm + ": " + r.err;
          return r.nm + ": " + (r.passed ? "passed under and out the far side in " + r.s + " s, top speed " + r.v + " m/s" : "did NOT get through (stopped at " + r.end.join(", ") + ")") + ", hull at " + r.yUnder + " m under the deck";
        }).join("\\n");
        // the picture: a speedboat in the middle bay of the river-mouth bridge
        if (model && !window.__roadsBoat) { try { const c = CBZ.cityMakeCar(1563, -97, 0.18, false, model, 0); if (c) { c.ai = false; c.v = 0; c.road = null; window.__roadsBoat = c; } } catch (e) {} }
        const v = H.air(1612, -40, 4, 1560, -102, { fov: 55, steps: 10, settleMs: 900, clipY: 9000 });
        v.note = note; v.data = { boats: res };
        return v;
      })();` },
    // ------------------------------------------------------ 6 + 7. the airport
    { id: "airport-gate", kind: "layout", label: "Arriving at Halloran Field: the causeway at the airport gate",
      focus: "BEFORE: the six-lane causeway stepped down to a 14 m road at the fence, and its traffic's outer lanes ran on across the grass to the junction inside. AFTER: the causeway's full width runs through a gate as wide as it and meets the airport road in a T inside the fence.",
      view: `return H.air(70, -360, 60, 0, -270, { clipY: 9000 });` },
    { id: "airport-kerb-road", kind: "layout", label: "The terminal front and its kerb road, from the fields south of it",
      focus: "BEFORE: the road cars follow along the front ran 5.5 m into the terminal; the drop-off lane was a 3 m strip at the glass and there was no road in front of the doors. AFTER: a 4 m footway runs along the doors under the canopy, and a two-lane kerb road lies beyond it the whole length of the terminal.",
      view: `return H.air(-60, 120, 60, -150, 38, { clipY: 9000 });` },
    // ----------------------------------------------- 8. a car on the kerb road
    { id: "kerb-road-car", kind: "play", label: "Checked in play: cars on the terminal's kerb road",
      focus: "Two traffic cars were driven along the kerb road, one each way, past the whole terminal front; then one was stopped at the kerb by the doors. BEFORE: the lane by the doors was inside the terminal's glass. AFTER: it is on the road beyond the footway.",
      view: PLAY + `
        const kerb = A.roads.find((r) => r.district === "airport" && !r.vertical && r.len > 250 && r.z > 20 && r.z < 60);
        if (!kerb) throw new Error("no kerb road");
        const pool = (CBZ.cityCars || []).filter((q) => q && q.ai && q.road && !q.dead && !q.player && q.group && !q._patrolCar && !q.turning);
        const term = { x0: -335, x1: -160, front: 37 };
        const drive = async function (c, dir, x0) {
          const lane = CBZ.roadLaneCenter(kerb, dir, 0);
          CBZ.roadPlace(c, { road: kerb, vertical: false, dirSign: dir, lane: lane, laneIdx: 0, x: x0, z: kerb.z + lane, heading: dir > 0 ? Math.PI / 2 : -Math.PI / 2 });
          c.v = 8; c.baseV = 10; c.ai = true; c.destX = null;
          let inside = 0, minZ = 99, maxZ = -99, dist = 0, lx = c.pos.x, lz = c.pos.z, minX = 1e9, maxX = -1e9;
          for (let i = 0; i < 540; i++) {
            if (i % 2 === 0) unproxy();
            P.pos.set(c.pos.x + 4, 1, c.pos.z + 14); camAt(c.pos.x, 0, c.pos.z);
            CBZ.stepSim(1 / 30);
            if (i % 150 === 0) await tick();
            if (c.road === kerb && !c.turning) {
              minZ = Math.min(minZ, c.pos.z); maxZ = Math.max(maxZ, c.pos.z); minX = Math.min(minX, c.pos.x); maxX = Math.max(maxX, c.pos.x);
              if (c.pos.x > term.x0 && c.pos.x < term.x1 && c.pos.z - 1.0 < term.front) inside++;
            }
            dist += Math.hypot(c.pos.x - lx, c.pos.z - lz); lx = c.pos.x; lz = c.pos.z;
          }
          return { dist: Math.round(dist), x: [Math.round(minX), Math.round(maxX)], z: [rnd(minZ), rnd(maxZ)], inside: inside };
        };
        const wb = pool[0] ? await drive(pool[0], -1, -60) : null;
        const eb = pool[1] ? await drive(pool[1], 1, kerb.x - kerb.len / 2 + 25) : null;
        const say = function (nm, r) {
          if (!r) return nm + ": no car to drive";
          return nm + ": " + r.dist + " m along the front (x " + r.x.join(" to ") + "), lane at z " + r.z.join("-") + (r.inside ? ", " + r.inside + " frames with the car inside the terminal's glass" : ", clear of the building");
        };
        const note = "Kerb road at z " + rnd(kerb.z) + ", " + Math.round(kerb.len) + " m long.\\n" + say("Westbound (the doors' lane)", wb) + "\\n" + say("Eastbound", eb);
        // the picture: a car stopped in the lane by the doors
        const c = pool[2] || pool[0];
        if (!c) throw new Error("no car");
        const lane = CBZ.roadLaneCenter(kerb, -1, 0), x = -250;
        CBZ.roadPlace(c, { road: kerb, vertical: false, dirSign: -1, lane: lane, laneIdx: 0, x: x, z: kerb.z + lane, heading: -Math.PI / 2 });
        c.v = 0; c.baseV = 0;
        return { pos: [x - 20, 7, 66], look: [x + 4, 1.2, 40], fov: 50, stand: [x - 12, 0.2, 60], steps: 4, settleMs: 500, clipY: 9000, note: note, data: { kerbZ: kerb.z, len: kerb.len, westbound: wb, eastbound: eb } };
      })();` },
    // ---------------------------------------------------- 9. traffic in a town
    { id: "town-traffic", kind: "play", label: "Checked in play: traffic in the towns",
      focus: "The player was put in six towns in turn and the game ran 13 s, then 8 s more: the count is the traffic cars on each town's streets, and how many of them moved in those 8 s. Pictured: Brandt Crossing.",
      view: PLAY + `
        const towns = [["Brandt Crossing", 300, -2268], ["Harlan", 2650, -3213], ["Kesh Junction", 7219, -2360], ["Dry Gulch", 5605, 2537], ["Mbeya City", -4660, -1600], ["Goldspire", 150, 1370]];
        const res = [];
        for (const [nm, tx, tz] of towns) {
          outOfCar(); keysUp();
          P.pos.set(tx, (CBZ.floorAt ? CBZ.floorAt(tx, tz) || 0 : 0) + 0.2, tz);
          for (let i = 0; i < 390; i++) { camAt(tx, 0, tz); CBZ.stepSim(1 / 30); if (i % 150 === 0) await tick(); }
          const near = (CBZ.cityCars || []).filter((c) => c && !c.dead && !c.player && Math.hypot(c.pos.x - tx, c.pos.z - tz) < 230);
          const driving = near.filter((c) => c.ai && c.road && !c.parked);
          const s0 = driving.map((c) => [c.pos.x, c.pos.z]);
          for (let i = 0; i < 240; i++) { camAt(tx, 0, tz); CBZ.stepSim(1 / 30); if (i % 150 === 0) await tick(); }
          const moved = driving.filter((c, i) => Math.hypot(c.pos.x - s0[i][0], c.pos.z - s0[i][1]) > 4).length;
          res.push({ nm: nm, onStreets: driving.length, moved: moved, parked: near.length - driving.length });
        }
        // and the people, here: how many of those round the player walked in 5 s
        const peds = (CBZ.cityPeds || []).filter((p) => p && p.pos && !p.dead && Math.hypot(p.pos.x - 300, p.pos.z + 2268) < 200);
        P.pos.set(300, 0.3, -2268);
        const p0 = peds.map((p) => [p.pos.x, p.pos.z]);
        for (let i = 0; i < 150; i++) { camAt(300, 0, -2268); CBZ.stepSim(1 / 30); }
        const walked = peds.filter((p, i) => Math.hypot(p.pos.x - p0[i][0], p.pos.z - p0[i][1]) > 1).length;
        // every named lot as it stands now (the runner keeps the list)
        const lots = [];
        for (const l of (A.lots || [])) if (l && l.building) lots.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz));
        const note = res.map(function (r) { return r.nm + ": " + r.moved + " of " + r.onStreets + " moving"; }).join(" · ") + "\\nPeople round Brandt Crossing: " + walked + " of " + peds.length + " walked in 5 s.";
        const v = H.air(370, -2148, 60, 290, -2278, { steps: 4, settleMs: 400, clipY: 9000 });
        v.note = note; v.data = { towns: res, peds: [walked, peds.length], lots: lots.sort(), cars: (CBZ.cityCars || []).length };
        return v;
      })();` },
  ],
});
