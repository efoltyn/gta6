/* layout3d3-towns-plan — the small towns' street plan, the hut villages,
   Cape Harbor, the shops a town lost, and the shops inside the reshaped
   shells (the layout sweep, third wave).

   Every view is a fixed place in the world (seed 90210) or a shop found by
   its town and trade, so the same camera shows the old town and the new one:
     Mbeya City      -4660, -1600   the west capital (Kolo village west of it)
     Keshtown         7900, -2475   the hill kingdom's capital (Nur Hollow north of it)
     Foundry Flats   -2110,   765   the factory town
     Brandt Crossing   300, -2268   the grain town north of downtown
     Cape Harbor       490,  3095   the port town down the gulf's west shore
     Dry Gulch        5605,  2537   the desert town on the Saltlands highway
     Pinecrest         640, -3630   the mountain village

   PLAY CHECKS ride on some pages (view.metrics: the stage keeps them per
   side in the report's metadata.json): the lots a fresh boot has and
   whether people and cars move (mbeya-plan); every shop of a town walked
   through and what it offers (the census on mbeya-store-plan,
   brandt-bank-plan, drygulch-stores, pinecrest-spa); Cape Harbor played:
   its records, Main Street's floor, a meal bought, people and cars moving
   (cape-diner). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// a still camera: where it is, what it looks at, where the player stands so the place is built
const cam = (px, py, pz, lx, ly, lz, fov, stand, steps) =>
  `return { pos: [${px}, ${py}, ${pz}], look: [${lx}, ${ly}, ${lz}], fov: ${fov || 60}, stand: [${stand ? stand[0] : lx}, 1, ${stand ? stand[1] : lz}], steps: ${steps || 150}, settleMs: 5000 };`;
// a far town straight from above (it is built while we wait)
const top = (x, z, h) => `return H.top(${x}, ${z}, ${h}, { steps: 240, settleMs: 6500, fog: false });`;

// the middle of each town a shop is looked for in (stood in first, so the town is built)
const TOWNS = { "Mbeya City": [-4660, -1600], "Cape Harbor": [490, 3095], "Brandt Crossing": [300, -2268], "Pinecrest": [640, -3630], "Dry Gulch": [5605, 2537] };

/* THE SHOP CENSUS (a play check): every shop of the town walked into from
   its door and round its floor on a 2.4 m grid, four headings at each
   point, every interaction the game offers written down (as
   kit/gameprobe.mjs does for the downtown's), with the clerk at the
   counter and the shell's size. */
const CENSUS = `
  const census = async (TOWN, C) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = CBZ.player, A = CBZ.city.arena, I = CBZ.interactions, res = {};
    P.pos.set(C[0], 1, C[1]);
    for (let k = 0; k < 5; k++) { for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await wait(1000); }
    const lots = (A.lots || []).filter((l) => l && l.town === TOWN && l.kind !== "home");
    for (const l of lots) {
      const b = l.building;
      try {
        if (!b || !isFinite(b.ox)) { P.pos.set(l.cx, 1, l.cz); for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await wait(500); }
        if (!b || !isFinite(b.ox)) { res[l.kind + ":" + (b && b.name)] = ["shell not built"]; continue; }
        const dr = b.door || { x: b.ox, z: b.oz }, gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
        P.pos.set(dr.x, gy + 0.4, dr.z); for (let i = 0; i < 15; i++) CBZ.stepSim(1 / 30);
        const found = {}, w = b.w || 14, d = b.d || 14;
        // where the shop's options are: round the counter (three rings facing the
        // clerk's spot) and a 4.8 m floor grid for the shelves, one sim step a
        // stand. (It was every 2.4 m of the floor, four ways, two whole-city sim
        // steps each: ~10 minutes a town; this is about a fifth of the steps.)
        const pts = [];
        const vs0 = b.vendorSpot;
        if (vs0) for (const r of [1.4, 2.0, 2.8]) for (let a = 0; a < 12; a++) {
          const ang = a / 12 * Math.PI * 2, px = vs0.x + Math.cos(ang) * r, pz = vs0.z + Math.sin(ang) * r;
          pts.push([px, pz, Math.atan2(-(vs0.x - px), -(vs0.z - pz))]);
        }
        for (let x = b.ox - w / 2 + 2.4; x <= b.ox + w / 2 - 1.2; x += 4.8) for (let z = b.oz - d / 2 + 2.4; z <= b.oz + d / 2 - 1.2; z += 4.8) for (let k = 0; k < 4; k++) pts.push([x, z, k * Math.PI / 2]);
        for (const [x, z, yaw] of pts) {
          P.pos.set(x, gy + 0.4, z); if (P.vy != null) P.vy = 0; if (CBZ.cam) CBZ.cam.yaw = yaw;
          CBZ.stepSim(1 / 30);
          let cur = null; try { cur = I.currentCand ? I.currentCand() : null; } catch (e) {}
          if (!cur) continue;
          let title = ""; try { title = String(I.titleOf(cur) || ""); } catch (e) {}
          let rows = []; try { rows = I.rowsFor().map((r) => String(r.label || r.id || "")); } catch (e) {}
          if (cur.kind === "ped" || cur.kind === "person" || cur.kind === "cop") title = cur.kind;
          found[cur.kind + " | " + title.replace(/[$][0-9,]+/g, "$N").replace(/[0-9]+/g, "N") + " | " + rows.map((s) => s.replace(/[$][0-9,]+/g, "$N").replace(/[0-9]+/g, "N")).sort().join(" / ")] = 1;
        }
        const vs = b.vendorSpot, clerk = vs ? (CBZ.cityPeds || []).filter((p) => p.vendor && !p.dead && Math.hypot(p.pos.x - vs.x, p.pos.z - vs.z) < 3.5).length : null;
        res[l.kind + ":" + b.name] = Object.keys(found).sort().concat(["(clerk at the counter: " + clerk + ", shell " + Math.round(b.w) + " x " + Math.round(b.d) + " m)"]);
      } catch (e) { res[l.kind + ":" + (b && b.name)] = ["census threw: " + (e && e.message || e)]; }
    }
    return { shops: lots.length, homes: (A.lots || []).filter((l) => l && l.town === TOWN && l.kind === "home").length,
      edgeHouses: (A.lots || []).filter((l) => l && l.town === TOWN && l.fringe).length, inside: res };
  };`;

// the first lot of a trade in a town (west to east, or the first passing `test`); not built yet: stand in the town, look again
const find = (town, kind, test) => `
  const C = ${JSON.stringify(TOWNS[town])};
  const L = H.lots((l, b) => l.town === ${JSON.stringify(town)} && l.kind === ${JSON.stringify(kind)}).sort((a, b) => a.cx - b.cx || a.cz - b.cz);
  const T = ${test ? "L.filter((l) => { const b = l.building, n = String(b.name || ''); return " + test + "; })" : "L"};
  const l = T.length ? T[0] : L[0];
  if (!l) return Object.assign({ pos: [C[0], 140, C[1] + 0.5], look: [C[0], 0, C[1]], up: [0, 0, -1], stand: [C[0], 1, C[1]], steps: 240, settleMs: 6500, again: true }, M);
  const b = l.building;
  if (!isFinite(b.ox) || !b.group) return Object.assign({ pos: [l.cx, 40, l.cz + 0.5], look: [l.cx, 0, l.cz], up: [0, 0, -1], stand: [l.cx, 1, l.cz], steps: 150, settleMs: 4000, again: true }, M);`;
// a shop's ground floor from above (everything over it cut away) / from across its street
const PLAN = `
  const v = H.plan(b, 0); v.steps = 60; v.settleMs = 2000; v.again = true; return Object.assign(v, M);`;
const FRONT = `
  const v = H.street(b, 15, 0, { fov: 64, eye: 1.9, aim: 3.2 }); v.again = true; return Object.assign(v, M);`;
// a view that runs a check first: its result rides on the view as metrics
const checked = (check, body) => `return (async () => { ${CENSUS}
  const M = {}; try { M.metrics = await (async () => { ${check} })(); } catch (e) { M.metrics = { threw: String(e && e.message || e) }; }
  ${body} })();`;
const plain = (body) => `return (async () => { const M = {}; ${body} })();`;

/* THE BOOT CHECK: the lots a fresh boot has once it stops growing (as
   kit/lotsprobe.mjs lists them), and whether people walk and cars drive. */
const BOOT = `
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const A = CBZ.city.arena;
  let last = -1, same = 0;
  for (let i = 0; i < 40 && same < 6; i++) { await wait(2500); const n = A.lots.length; same = n === last ? same + 1 : 0; last = n; }
  const names = [];
  for (const l of A.lots) { if (!l || !l.building) continue; names.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz)); }
  const out = { lots: A.lots.length, names: names.sort(), colliders: (CBZ.colliders || []).length, peds: (CBZ.cityPeds || []).length };
  const peds = (CBZ.cityPeds || []).filter((p) => p && !p.dead && p.pos).slice(0, 60), p0 = peds.map((p) => [p.pos.x, p.pos.z]);
  const cars = (CBZ.cityCars || []).filter((c) => c && c.pos && !c.parked && c.ai !== false).slice(0, 40), c0 = cars.map((c) => [c.pos.x, c.pos.z]);
  for (let i = 0; i < 150; i++) CBZ.stepSim(1 / 30);
  out.pedsMoved = peds.filter((p, i) => Math.hypot(p.pos.x - p0[i][0], p.pos.z - p0[i][1]) > 1).length + " of " + peds.length;
  out.carsMoved = cars.filter((c, i) => Math.hypot(c.pos.x - c0[i][0], c.pos.z - c0[i][1]) > 2).length + " of " + cars.length;
  out.townWarnings = (CBZ._townWarn || []).filter((w) => !/^edge /.test(w)).slice(-10);
  return out;`;

/* CAPE HARBOR PLAYED: every shop walked through (the census), its street
   records and its link, the floor down Main Street, a meal bought at the
   diner (cash down, the bag changed), and people and cars in town moving. */
const CAPE = `
  const P = CBZ.player, A = CBZ.city.arena, I = CBZ.interactions, g = CBZ.game, out = {};
  out.census = await census("Cape Harbor", [490, 3095]);
  const rec = (r) => (r.vertical ? "V" : "H") + Math.round(r.vertical ? r.x : r.z) + ":" + Math.round((r.vertical ? r.z : r.x) - r.len / 2) + ".." + Math.round((r.vertical ? r.z : r.x) + r.len / 2);
  out.roads = (A.roads || []).filter((r) => r && r.district === "capeharbor").map((r) => rec(r) + (r.main ? " main" : "") + (r.lane ? " lane" : ""));
  out.link = (A.roads || []).filter((r) => r && r.owner === "capeharbor" && r.district === "highway").map(rec);
  const fl = []; for (let z = 3000; z <= 3190; z += 19) { const y = CBZ.streetKit && CBZ.streetKit.heightAt ? CBZ.streetKit.heightAt(490, z) : null; fl.push(z + ":" + (y == null ? "-" : y.toFixed(2))); }
  out.mainStreetFloor = fl.join(" ");
  const diner = (A.lots || []).find((l) => l && l.town === "Cape Harbor" && l.kind === "food" && l.building && isFinite(l.building.ox));
  if (diner) {
    const b = diner.building, vs = b.vendorSpot || { x: b.ox, z: b.oz }, gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
    g.cash = Math.max(g.cash || 0, 500);
    const cash0 = g.cash, inv0 = JSON.stringify(g.cityInv || {});
    let bought = null, offered = [];
    for (const dd of [1.6, 2.2, 2.8, 1.2]) for (let k = 0; k < 8 && !bought; k++) {
      const ang = k * Math.PI / 4, px = vs.x + Math.sin(ang) * dd, pz = vs.z + Math.cos(ang) * dd;
      P.pos.set(px, gy + 0.4, pz); if (P.vy != null) P.vy = 0;
      if (CBZ.cam) CBZ.cam.yaw = Math.atan2(vs.x - px, vs.z - pz);
      for (let i = 0; i < 3; i++) CBZ.stepSim(1 / 30);
      let cur = null; try { cur = I.currentCand(); } catch (e) {}
      if (!cur) continue;
      let wheel = []; try { wheel = I.wheelOf(cur) || []; } catch (e) {}
      offered = wheel.map((r) => String(r.label || ""));
      const buy = wheel.find((r) => /buy|order|eat|grab|get|purchase|meal|food/i.test(String(r.label || "")) && !r.bad);
      if (buy) { try { I.fireOn(cur, buy.opt); } catch (e) { out.buyThrew = String(e && e.message || e); } for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30); bought = buy.label; }
    }
    out.diner = { name: b.name, offered: offered.slice(0, 14), bought: bought, cash: [cash0, g.cash], bagChanged: JSON.stringify(g.cityInv || {}) !== inv0 };
  }
  P.pos.set(490, 1, 3095); for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
  const inTown = (p) => p && !p.dead && p.pos && p.pos.x > 317 && p.pos.x < 663 && p.pos.z > 2963 && p.pos.z < 3227;
  const peds = (CBZ.cityPeds || []).filter(inTown), p0 = peds.map((p) => [p.pos.x, p.pos.z]);
  const cars = (CBZ.cityCars || []).filter((c) => c && c.pos && Math.hypot(c.pos.x - 490, c.pos.z - 3095) < 260 && !c.parked), c0 = cars.map((c) => [c.pos.x, c.pos.z]);
  for (let i = 0; i < 300; i++) CBZ.stepSim(1 / 30);
  out.peds = peds.length; out.pedsMoved = peds.filter((p, i) => Math.hypot(p.pos.x - p0[i][0], p.pos.z - p0[i][1]) > 1.5).length;
  out.cars = cars.length; out.carsMoved = cars.filter((c, i) => Math.hypot(c.pos.x - c0[i][0], c.pos.z - c0[i][1]) > 3).length;
  return out;`;

export default layout3dPreset({
  id: "layout3d3-towns-plan",
  title: "Small towns: the street plan, villages, Cape Harbor, shops",
  description: "The small towns are no longer a grid of blocks in a box, the hut villages' tracks wind, Cape Harbor looked at and played, every shop a town had back under its own name, and the shops inside the reshaped shells.",
  subjects: [
    // ---- Mbeya City (the towns no longer read as a grid from above; inside its shops)
    { id: "mbeya-plan", kind: "layout", label: "Mbeya City from above",
      focus: "BEFORE: nine square blocks in a box. Every street ran the whole width of the town and crossed every other, and one more ran round the outside: from the air, a noughts-and-crosses board. AFTER: the road in runs through as Main Street with the shops along it; side streets branch off it at T-junctions, each side at its own places, and run on out into the fields; no street goes round the outside, the last houses have gardens to the fields.",
      view: `return (async () => { const M = {}; try { M.metrics = await (async () => { ${BOOT} })(); } catch (e) { M.metrics = { threw: String(e && e.message || e) }; }
        return Object.assign(H.top(-4660, -1600, 270, { steps: 240, settleMs: 6500, fog: false }), M); })();` },
    { id: "mbeya-air", kind: "layout", label: "Mbeya City from the air",
      focus: "BEFORE: a table of equal blocks with a road round it. AFTER: a main street with side streets of houses off it, short back streets where the town is deep, and gardens and lanes at the edge.",
      view: `return H.air(-4560, -1400, 150, -4660, -1600, { steps: 60, settleMs: 3000 });` },
    { id: "mbeya-store-plan", kind: "layout", label: "Inside a Mbeya City shop (from above)",
      focus: "BEFORE: the town's shops stood in the second wave's row shells and were never looked at inside. AFTER: a shop in its shell of the new plan, fitted to it: the counter and the back room at the back, the floor open from the door. Every shop in town was walked through and offers its trade.",
      view: checked(`return await census("Mbeya City", [-4660, -1600]);`, find("Mbeya City", "hardware") + PLAN) },
    // ---- the other towns from above
    { id: "keshtown-plan", kind: "layout", label: "Keshtown from above",
      focus: "BEFORE: the same nine blocks in a box, the roads from west, east and south all docking on the ring. AFTER: the road from the south is Main Street; the roads from the west and the east come in as side streets at their own places, and the edge of town is gardens, lanes and fields.",
      view: top(7900, -2475, 270) },
    { id: "foundry-plan", kind: "layout", label: "Foundry Flats from above",
      focus: "BEFORE: nine big blocks in a box. AFTER: a main street through, side streets off it on each side at different places, short back streets only at the ends where a block would be too deep, and no ring road.",
      view: top(-2110, 765, 330) },
    { id: "brandt-plan", kind: "layout", label: "A grain town from above (Brandt Crossing)",
      focus: "BEFORE: four blocks in a box, the street round the outside the length of the town on every side. AFTER: Main Street from the road, one side street off each side at its own place, a back street at one end, gardens to the fields, and the church, school and water tower by the lanes.",
      view: top(300, -2268, 280) },
    { id: "brandt-bank-plan", kind: "layout", label: "Inside the Brandt Crossing bank (from above)",
      focus: "BEFORE: the corner bank of the row, never looked at inside. AFTER: the bank on its corner lot in the new plan, the strongroom behind the teller line and the side passage kept. Every shop in town was walked through and offers its trade.",
      view: checked(`const c = await census("Brandt Crossing", [300, -2268]);
        const L = (CBZ.city.arena.lots || []).filter((l) => l && l.town === "Brandt Crossing");
        window.__brandtFirst = { first: L[0] || null, lots: L.length, edgeHouses: L.filter((l) => l.fringe).length };
        return c;`, find("Brandt Crossing", "bank") + PLAN) },
    // ---- the villages' tracks wind
    { id: "kolo-plan", kind: "layout", label: "A hut village from above (Kolo)",
      focus: "BEFORE: two straight lanes crossing in a plus, a fenced yard in each quarter. AFTER: a worn track winds in from the road to the meeting ground and its well and on out to the fields, a second one leaves the other way, and the compounds stand along them where they fall, each with its gate on its track.",
      view: top(-4920, -1600, 140) },
    { id: "kolo-walk", kind: "layout", label: "Walking into Kolo from the road",
      focus: "BEFORE: the road ends at a straight dirt lane at the edge of the plus. AFTER: past the village's gateway the track bends away between the compounds toward the meeting ground.",
      view: cam(-4848, 2.4, -1577, -4905, 1.6, -1592, 62, [-4880, -1590]) },
    { id: "nur-plan", kind: "layout", label: "Nur Hollow from above",
      focus: "BEFORE: the same straight plus. AFTER: tracks that bend, a meeting ground off the middle, compounds along the tracks and on paths behind them.",
      // (and a play check on the way: back to Brandt Crossing after Kolo, a
      // town built a second time: does it come back with its edge?)
      view: checked(`
        const wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = CBZ.player, A = CBZ.city.arena;
        const away = (A.lots || []).filter((l) => l && l.town === "Brandt Crossing").length;
        P.pos.set(300, 1, -2268);
        for (let k = 0; k < 6; k++) { for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30); await wait(1200); }
        const L = (A.lots || []).filter((l) => l && l.town === "Brandt Crossing"), F = window.__brandtFirst || {};
        return { brandtAgain: { lotsWhileAway: away, builtAgain: !!(F.first && L.length && L[0] !== F.first), first: { lots: F.lots, edgeHouses: F.edgeHouses },
          now: { lots: L.length, edgeHouses: L.filter((l) => l.fringe).length }, edge: (CBZ._townEdge || {})["Brandt Crossing"] || null } };`,
        `return Object.assign(H.top(7900, -2255, 140, { steps: 240, settleMs: 6500, fog: false }), M);`) },
    // ---- Cape Harbor, looked at and played
    { id: "cape-plan", kind: "layout", label: "Cape Harbor from above",
      focus: "BEFORE: the port town had the second wave's street plan but nobody had looked: still twelve blocks in a box with a road round them. AFTER: the causeway runs on as Main Street; side streets off it on alternate sides, short back streets at the ends, no ring road; the edge is gardens and lanes.",
      view: top(490, 3095, 340) },
    { id: "cape-air", kind: "layout", label: "Cape Harbor from the air",
      focus: "BEFORE: a grid of blocks on a grey slab. AFTER: a main street of shops with side streets of houses off it.",
      view: `return H.air(700, 3330, 170, 490, 3095, { steps: 60, settleMs: 3000 });` },
    { id: "cape-street", kind: "play", label: "Cape Harbor's Main Street at eye height",
      focus: "BEFORE: Main Street crossed by a street every block. AFTER: shop fronts side by side down both sides, a side street opening off one side and then off the other. Walked: the floor is street the whole length.",
      view: cam(493.5, 2.1, 3030, 489, 2.6, 3140, 64, [490, 3095]) },
    { id: "cape-diner", kind: "play", label: "In Cape Harbor's diner (played)",
      focus: "BEFORE: nobody had played the town. AFTER (played): walked in off Main Street and bought a meal from the clerk (cash down, the bag changed); every shop in town walked through offers its trade; people walk and cars move in its streets.",
      view: checked(CAPE, find("Cape Harbor", "food") + FRONT) },
    { id: "cape-diner-plan", kind: "layout", label: "Inside Cape Harbor's diner (from above)",
      focus: "BEFORE: a diner in the old row shell, never looked at. AFTER: the diner in its new shell: booths down the walls, the counter and the kitchen at the back.",
      view: plain(find("Cape Harbor", "food") + PLAN) },
    // ---- the shops a town lost, back under their own names
    { id: "drygulch-air", kind: "layout", label: "Dry Gulch, the desert town, from the air",
      focus: "BEFORE: six blocks in a box on the sand. AFTER: the highway is Main Street, with short side streets off it on alternate sides and the homesteads behind, open to the desert.",
      view: `return H.air(5605, 2735, 118, 5605, 2545, { steps: 200, settleMs: 6000 });` },
    { id: "drygulch-stores", kind: "layout", label: "Dry Gulch's general stores",
      focus: "BEFORE: two shops in town were both called GENERAL STORE, and two more general stores the town once had were gone. AFTER: four general stores again, each under its own name, besides the Mercantile. Every shop in town was walked through and offers its trade.",
      view: checked(`return await census("Dry Gulch", [5605, 2537]);`, find("Dry Gulch", "hardware", `side === "before" ? n === "GENERAL STORE" : /GENERAL STORE/.test(n) && n !== "GENERAL STORE"`) + FRONT) },
    { id: "pinecrest-spa", kind: "layout", label: "Pinecrest's second spa",
      focus: "BEFORE: Pinecrest had one ALPINE SPA; the second it once had was gone. AFTER: both are back, the second under a name of its own. Every shop in town was walked through and offers its trade.",
      view: checked(`return await census("Pinecrest", [640, -3630]);`, find("Pinecrest", "gym", `side === "before" ? true : n !== "ALPINE SPA"`) + FRONT) },
    { id: "pinecrest-gym-plan", kind: "layout", label: "Inside a Pinecrest spa (from above)",
      focus: "BEFORE: the spa in its row shell, never looked at inside. AFTER: the spa in the new shell, its machines and benches laid out on the floor.",
      view: plain(find("Pinecrest", "gym") + PLAN) },
  ],
});
