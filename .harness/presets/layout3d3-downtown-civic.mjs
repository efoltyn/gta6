/* layout3d3-downtown-civic — the downtown's civic buildings and shops, third
   wave: what the second wave's downtown chapters left open.

   Downtown's centre is (0, -700) on both builds (config.js CITY.center); the
   new parcels stand where the base build had yards and car parks, so every
   view of them finds its place by that fixed coordinate, and on the after
   side by the building itself.

   The "play" pages run their check in the live game on each build (walk up
   to a counter, hold a shop up, fire a shot on the square, convene the
   council), frame what it left and hand back what they found: view.note is
   printed under the caption, view.data goes to the report. They come last,
   so every picture before them is of the world untouched. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const NEW = (kind, x, z, h, cut) => `
  const l = H.lot((l, b) => l.kind === ${JSON.stringify(kind)} || (b.shop && b.shop.kind === ${JSON.stringify(kind)}));
  if (l && Math.hypot(l.cx - (${x}), l.cz - (${z})) < 20) return Object.assign(H.plan(l.building, 0, { cut: ${cut || 2.3} }), { steps: 40, settleMs: 2500 });
  return H.top(${x}, ${z}, ${h}, { steps: 40, settleMs: 2500 });`;

/* THE PLAY PRELUDE. Every play view starts with it. It leaves the player on
   foot, unarmed, unwanted and in daylight (another preset's page may have left
   him in a car or with a gun out; a shop shuts at dusk), and its report()
   hands the numbers back three ways, so whichever stage the merge keeps
   returns them: view.note with view.data, view.metrics, window.__l3dData. */
const PLAY = `
const A = CBZ.city.arena, P = CBZ.player, K = CBZ.keys || (CBZ.keys = {}), I = CBZ.interactions, g = CBZ.game;
const step = function (n) { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
const r1 = function (v) { return Math.round(v * 10) / 10; };
const r2 = function (v) { return Math.round(v * 100) / 100; };
const keysUp = function () { for (const k of ["w", "a", "s", "d", "shift", " "]) K[k] = false; };
const calm = function () {
  keysUp();
  let rode = false;
  try { if (P._aircraft && CBZ.cityPlayerAircraftExit) { CBZ.cityPlayerAircraftExit(); rode = true; } } catch (e) {}
  try { if (P.driving && CBZ.cityExitVehicle) { CBZ.cityExitVehicle(); rode = true; } } catch (e) {}
  if (rode) step(20);
  try { if (g) g.cityHolstered = true; } catch (e) {}
  try { if (g && g.wanted > 0 && CBZ.cityWantedReset) CBZ.cityWantedReset(); } catch (e) {}
  if (CBZ.dayPhase) CBZ.dayPhase(0.42);
};
const face = function (x, z) { if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)); };
const rowsNow = function () { try { return I.rowsFor().map(function (r) { return String(r.label || r.id || ""); }); } catch (e) { return []; } };
const lotOf = function (kind) { return H.lot(function (l, b) { return l.kind === kind || (b.shop && b.shop.kind === kind); }); };
const press = function (key) { const k = String(key || ""); for (const t of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(t, { key: k, code: "Key" + k.toUpperCase(), bubbles: true })); };
// a pistol in the hand for a hold-up, and taken back after if it was not his
const PISTOL = { id: null, had: false };
const drawPistol = function () {
  PISTOL.id = CBZ.cityGunIdOf ? CBZ.cityGunIdOf("Pistol") : null;
  PISTOL.had = !!(PISTOL.id && CBZ.hasWeapon && CBZ.hasWeapon(PISTOL.id));
  try { if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol"); if (g) g.cityHolstered = false; } catch (e) {}
  return !!(CBZ.cityHasGun && CBZ.cityHasGun());
};
const putPistolAway = function () {
  try { if (g) g.cityHolstered = true; } catch (e) {}
  try { if (PISTOL.id && !PISTOL.had && CBZ.lockWeapon) CBZ.lockWeapon(PISTOL.id); } catch (e) {}
};
const report = function (view, data, note) { window.__l3dData = data; view.data = data; view.metrics = data; view.note = note; return view; };
`;

export default layout3dPreset({
  id: "layout3d3-downtown-civic",
  title: "Downtown civic: the fire station, the library, the annex, the park, the missing shops, and the play checks",
  description: "Third wave: the buildings downtown's plan had no parcel for, the park's pavilion, toilets and playground, and the second wave's unchecked civic items played through.",
  subjects: [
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

    // ---- PLAY CHECKS ------------------------------------------------------
    // the station shop's shelves (the transit hub): what a hand can take
    { id: "transit-shelf", kind: "play", label: "Checked in play: Central Transit's station shop, what a hand can take",
      focus: "The player walked the station shop's floor and turned to each shelf, and the page lists every product the game offered him to take. On the old build the burner phones stood only where no hand could take them and candy hardly anywhere, so the shop sold no phones. Now all twelve products have to be offered. Pictured: the shelf by the till.",
      view: PLAY + `
        calm();
        const l = lotOf("transit");
        if (!l || !CBZ.civicRoomPlan) throw new Error("no station shop on this build");
        const b = l.building, Q = CBZ.civicRoomPlan(b, "transit");
        if (!Q || Q.k0 == null) throw new Error("the station has no shop room on this build");
        const dr = b.door || { x: l.cx, z: l.cz };
        P.pos.set(dr.x, 0.4, dr.z); step(40);
        const live = CBZ.cityGoodsLive ? (CBZ.cityGoodsLive(l) || []) : [];
        const sold = CBZ.cityEcon && CBZ.cityEcon.stockFor ? (CBZ.cityEcon.stockFor("transit") || []) : [];
        // the shop room on a 1.2 m grid, four headings at each point: the card, and the bay's wheel
        const pts = [], reach = {};
        const a0 = Math.min(Q.k0, Q.k1), a1 = Math.max(Q.k0, Q.k1), v0 = Math.min(Q.VB, Q.Bi), v1 = Math.max(Q.VB, Q.Bi);
        for (let a = a0 + 0.6; a <= a1 - 0.6; a += 1.2) for (let v = v0 + 0.6; v <= v1 - 0.6; v += 1.2) pts.push([b.ox + Q.F.X(a, v), b.oz + Q.F.Z(a, v)]);
        for (const q of pts) for (let k = 0; k < 4; k++) {
          P.pos.set(q[0], 0.4, q[1]); if (CBZ.cam) CBZ.cam.yaw = k * Math.PI / 2 + Math.PI / 4;
          CBZ.stepSim(1 / 30);
          let cur = null; try { cur = I.currentCand(); } catch (e) {}
          if (!cur || cur.kind !== "storegoods" || !cur.t) continue;
          if (cur.t.name) reach[cur.t.name] = (reach[cur.t.name] || 0) + 1;
          let wh = []; try { wh = I.wheelOf(cur) || []; } catch (e) {}
          for (const r of wh) { const m = /^Take (.+?) \\$[\\d,]+$/.exec(String(r.label || "")); if (m) reach[m[1]] = (reach[m[1]] || 0) + 1; }
        }
        const names = live.length ? live : sold;
        const missing = names.filter(function (n) { return !reach[n]; });
        const res = { onShelves: live, sold: sold, offered: Object.keys(reach).sort(), missing: missing, points: pts.length };
        const note = (live.length || sold.length) + " products on the station shop's shelves; offered to take: " + Object.keys(reach).length + (missing.length ? ". NOT offered anywhere: " + missing.join(", ") + "." : ": every one of them.");
        const W = (a, v, y) => [b.ox + Q.F.X(a, v), y, b.oz + Q.F.Z(a, v)];
        const am = (Q.k0 + Q.k1) / 2;
        return report({ pos: W(am - 0.4, Q.VB + 1.0, 1.65), look: W(Q.k1 - 0.3, Q.VB + 3.2, 1.05), fov: 70, stand: W(am, Q.VB + 1.0, 0.3), steps: 20, settleMs: 800 }, res, note);` },

    // the teller, the clothing clerk and the chop-shop dealer at their counters
    { id: "clerks-at-counters", kind: "play", label: "Checked in play: the teller, the outfitter's clerk and the chop-shop dealer at their counters",
      focus: "The player walked up unarmed to each counter in a quiet city and watched the clerk for a few seconds, then, at the outfitter's, drew a pistol with shooting in the street outside, as the second wave's check had (it had picked up a gun on its walk while the city's own gang fights went on). A clerk should stand at his counter and serve; a clerk with a gun out near him and shooting close by runs, and only walks back after half a minute of quiet. Pictured: the teller at his window.",
      view: PLAY + `
        calm();
        const clerkOf = function (l, b, vs) {
          const v = b.vendor; if (v && !v.dead && v.pos) return v;
          for (const p of (CBZ.cityPeds || [])) if (p && !p.dead && p.pos && (p.vendor === l || (p.staffPost && Math.hypot(p.staffPost.x - vs.x, p.staffPost.z - vs.z) < 0.8))) return p;
          return null;
        };
        const keepOf = function (v) { const k = v && v._keep; return k ? (k.mode || "post") + (v._keepFree ? ", loose" : "") : (v && v._keepFree ? "loose" : "post"); };
        const shops = [], seen = {};
        const one = function (kind) {
          const l = lotOf(kind);
          if (!l) return { kind: kind, none: true };
          const b = l.building, vs = b.vendorSpot, dr = b.door || { x: l.cx, z: l.cz, nx: 0, nz: 0 };
          if (!vs) return { kind: kind, name: b.name, noCounter: true };
          // a step outside the door, looking away: a clerk is put at his post only where no camera sees him appear
          const ox = dr.x - (dr.nx || 0) * 3, oz = dr.z - (dr.nz || 0) * 3;
          P.pos.set(ox, 0.4, oz);
          let n = 0, v = clerkOf(l, b, vs);
          for (; !v && n < 90; n++) { face(ox - (dr.nx || 0) * 10, oz - (dr.nz || 0) * 10); CBZ.stepSim(1 / 30); v = clerkOf(l, b, vs); }
          const r = { kind: kind, name: b.name, postedAfter: r1(n / 30), clerk: v ? (v.name || "?") : null };
          if (!v) return r;
          // at the counter, on the customer's side, looking at him
          let ux = vs.x - dr.x, uz = vs.z - dr.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
          P.pos.set(vs.x - ux * 1.9, 0.4, vs.z - uz * 1.9);
          for (let i = 0; i < 15; i++) { face(v.pos.x, v.pos.z); CBZ.stepSim(1 / 30); }
          let cur = null; try { cur = I.currentCand(); } catch (e) {}
          r.offered = cur ? cur.kind : null; r.rows = rowsNow();
          r.fromCounter = [r2(Math.hypot(v.pos.x - vs.x, v.pos.z - vs.z))];
          for (let i = 0; i < 60; i++) { face(v.pos.x, v.pos.z); CBZ.stepSim(1 / 30); if (i % 30 === 29) r.fromCounter.push(r2(Math.hypot(v.pos.x - vs.x, v.pos.z - vs.z))); }
          r.state = keepOf(v);
          r._v = v; r._vs = vs; r._u = [ux, uz];
          return r;
        };
        seen.clothing = one("clothing"); shops.push(seen.clothing);
        // THE SECOND WAVE'S CONDITIONS, at the outfitter's, before leaving it (a
        // clerk is taken off once you are 55 m away and out of sight): a gun
        // out, shooting in the street
        const cl = seen.clothing, scare = { done: false };
        if (cl && cl._v) {
          const v = cl._v, vs = cl._vs;
          scare.armed = drawPistol();
          // three metres off his counter, the gun out but not on him (looking at the door)
          P.pos.set(vs.x - cl._u[0] * 3, 0.4, vs.z - cl._u[1] * 3);
          face(P.pos.x - cl._u[0] * 6, P.pos.z - cl._u[1] * 6); step(4);
          // shots in the street outside the door (the gang fights the city runs by itself)
          const l = lotOf("clothing"), dr = l.building.door || { x: l.cx, z: l.cz, nx: 0, nz: 0 };
          const sx = dr.x - (dr.nx || 0) * 6, sz = dr.z - (dr.nz || 0) * 6;
          try { if (CBZ.cityGunshot) CBZ.cityGunshot(sx, sz, null, 48, "gunshot"); } catch (e) {}
          try { if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(v.pos.x, v.pos.z, 1.6); } catch (e) {}
          for (let i = 0; i < 45; i++) { face(P.pos.x - cl._u[0] * 6, P.pos.z - cl._u[1] * 6); CBZ.stepSim(1 / 30); }
          scare.fromCounter = r2(Math.hypot(v.pos.x - vs.x, v.pos.z - vs.z)); scare.state = keepOf(v); scare.dead = !!v.dead;
          putPistolAway();
          scare.done = true;
        }
        for (const k of ["chop", "bank"]) { const r = one(k); shops.push(r); seen[k] = r; }
        const out = shops.map(function (r) { const o = Object.assign({}, r); delete o._v; delete o._vs; delete o._u; return o; });
        const res = { shops: out, secondWaveConditions: scare };
        const line = function (r) {
          if (r.none) return r.kind + ": no such shop";
          if (r.noCounter) return r.name + ": no counter spot";
          if (!r.clerk) return r.name + ": no clerk came to the counter in " + r.postedAfter + " s";
          return r.name + ": the clerk stood " + r.fromCounter.join(" / ") + " m from his counter spot (" + r.state + ") and offered " + (r.rows.length ? r.rows.join(" / ") : "nothing");
        };
        const note = out.map(line).join("\\n") + (scare.done ? "\\nWith a gun out and shots outside, the outfitter's clerk was " + scare.fromCounter + " m from his counter 1.5 s later (" + scare.state + ")." : "");
        // the picture: the teller at his window, from the customer's side
        const bk = seen.bank;
        if (bk && bk._v) {
          const v = bk._v, u = bk._u;
          P.pos.set(bk._vs.x - u[0] * 1.9, 0.4, bk._vs.z - u[1] * 1.9); face(v.pos.x, v.pos.z); step(6);
          return report({ pos: [bk._vs.x - u[0] * 3.4 - u[1] * 0.8, 1.7, bk._vs.z - u[1] * 3.4 + u[0] * 0.8], look: [v.pos.x, 1.35, v.pos.z], fov: 60, near: 0.2,
            stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0 }, res, note);
        }
        const l = lotOf("bank");
        if (!l) throw new Error("no bank");
        return report(Object.assign(H.plan(l.building, 0), { steps: 10 }), res, note);` },

    // the safes in the optician, the trap house and the transit hub
    { id: "safes-kept", kind: "play", label: "Checked in play: the safes in the optician, the trap house and the station shop",
      focus: "The player walked into each of the three shops and the page records whether its safe was built, where it stands against the counter, and whether the clerk at the counter keeps it (the man a hold-up can make open it). The second wave kept these three safes when it moved the shops, but only checked it in code. Each safe has to stand inside its own shop behind the counter, kept by its clerk. Pictured: the optician's safe, from behind the counter.",
      view: PLAY + `
        return (async function () {
          calm();
          const tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
          const rows = [];
          let pic = null;
          // (the optician last: a shop's safe is taken down once you are 95 m
          // off, and the picture is of the optician's)
          for (const kind of ["drugs", "transit", "eyewear"]) {
            const l = lotOf(kind);
            if (!l) { rows.push({ kind: kind, none: true }); continue; }
            const b = l.building, dr = b.door || { x: l.cx, z: l.cz };
            P.pos.set(dr.x, 0.4, dr.z); step(10);
            // a shop's safe is built twice a second on the wall clock while you are near: give it real time
            for (let k = 0; k < 8 && !l._realSafe; k++) { await tick(550); CBZ.stepSim(1 / 30); }
            const sf = l._realSafe, r = { kind: kind, name: b.name, planned: l.plan ? l.plan.safe : null, site: !!l._safeSite, built: !!sf };
            if (sf) {
              const inside = Math.abs(sf.x - b.ox) < b.w / 2 && Math.abs(sf.z - b.oz) < b.d / 2;
              r.at = [r1(sf.x), r1(sf.z)]; r.insideTheShop = inside;
              if (b.vendorSpot) r.fromClerk = r1(Math.hypot(sf.x - b.vendorSpot.x, sf.z - b.vendorSpot.z));
              // whose safe it is: the clerk at the counter is its keeper, which is
              // what the hold-up row "Open the safe" asks (city/keepers.js
              // safeOfKeeper). (Not a real hold-up: a held-up clerk hits his
              // alarm once the gun is off him, and the city would be after the
              // player for every page that follows.)
              let v = b.vendor && !b.vendor.dead ? b.vendor : null;
              for (let i = 0; i < 60 && !v; i++) { face(dr.x - (dr.nx || 0) * 10, dr.z - (dr.nz || 0) * 10); CBZ.stepSim(1 / 30); v = b.vendor && !b.vendor.dead ? b.vendor : null; }
              if (v) {
                r.clerk = v.name || "?";
                r.clerkIsKeeper = !!(sf.keeper && sf.keeper() === v && v.vendor === l);
                r.openTheSafe = r.clerkIsKeeper && !sf.open;
                r.holds = CBZ.cityTill && CBZ.cityTill.holds ? (CBZ.cityTill.holds(sf, {}).amount | 0) : null;
              } else r.clerk = null;
              if (kind === "eyewear") pic = { sf: sf, b: b };
            }
            rows.push(r);
          }
          const note = rows.map(function (r) {
            if (r.none) return r.kind + ": no such shop";
            if (!r.built) return r.name + ": NO safe built" + (r.planned ? " (the plan says it keeps one)" : "");
            return r.name + ": a safe " + (r.insideTheShop ? "inside the shop" : "OUTSIDE the shop") + ", " + r.fromClerk + " m from the clerk's spot; " +
              (!r.clerk ? "no clerk came to the counter" : r.openTheSafe ? "the clerk keeps it, so a hold-up can make him Open the safe" : "the clerk is NOT its keeper");
          }).join("\\n");
          const res = { shops: rows };
          if (pic) {
            const lo = lotOf("eyewear"), sf = (lo && lo._realSafe) || pic.sf;
            let fx = (sf.fx != null ? sf.fx : sf.x) - sf.x, fz = (sf.fz != null ? sf.fz : sf.z) - sf.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
            const y = sf.floorY != null ? sf.floorY : 0.14;
            P.pos.set(sf.x + fx * 2.6, y + 0.3, sf.z + fz * 2.6); step(4);
            return report({ pos: [sf.x + fx * 2.1 - fz * 0.7, y + 1.55, sf.z + fz * 2.1 + fx * 0.7], look: [sf.x, y + 0.45, sf.z], fov: 64, near: 0.12,
              stand: [P.pos.x, P.pos.y, P.pos.z], steps: 0 }, res, note);
          }
          const l = lotOf("eyewear");
          if (!l) throw new Error("no optician");
          return report(Object.assign(H.plan(l.building, 0), { steps: 10 }), res, note);
        })();` },

    // City Hall: a shot on the square, then the council; the Speaker's recovery off, then on
    { id: "council-session", kind: "play", label: "Checked in play: convening City Hall's council after a shot on the square",
      focus: "A shot was fired on the square outside City Hall's door with the player away; the game ran 11 s with the Speaker's way back to his lectern switched off (as the old build was), and the player asked at the lectern; then 13 s with it on, and asked again. Before the fix a fright left the Speaker 'fleeing' behind his lectern for good and 'Convene the session' was never offered again; now it has to come back once the room is quiet, and the session is convened. Pictured: the chamber after it.",
      view: PLAY + `
        calm();
        const GV = CBZ.games && CBZ.games.api && CBZ.games.api.government;
        const l = lotOf("cityhall");
        if (!GV || !l || !GV.site || !GV.site()) throw new Error("no council chamber on this build");
        const site = GV.site(), ppl = GV.people ? GV.people() : null;
        const sp = ppl && ppl.speaker && ppl.speaker.ped, ck = ppl && ppl.clerk && ppl.clerk.ped;
        const mind = function (p) { return p ? { state: p.state || "idle", calm: !(p.state === "flee" || p.state === "fight" || p.surrender || p.rage || p.dead || (p.ko || 0) > 0), dead: !!p.dead } : null; };
        const lect = site.lectern, ly = site.y || 0;
        const askAtLectern = function () {
          P.pos.set(lect.x, ly + 0.4, lect.z);
          let rows = [];
          for (let k = 0; k < 16; k++) {
            if (CBZ.cam) CBZ.cam.yaw = (sp ? Math.atan2(-(sp.pos.x - P.pos.x), -(sp.pos.z - P.pos.z)) : 0) + (k % 4 - 1.5) * 0.2;
            CBZ.stepSim(1 / 30); CBZ.stepSim(1 / 30);
            rows = rowsNow();
            if (rows.some(function (s) { return /Convene/.test(s); })) break;
          }
          return { convene: rows.some(function (s) { return /Convene/.test(s); }), rows: rows.slice(0, 6) };
        };
        const dr = l.building.door || { x: l.cx, z: l.cz, nx: 0, nz: 0 };
        const away = function () { P.pos.set(l.cx, 0.4, l.cz + 60); };
        const C = CBZ.CONFIG || {};
        const res = { quietAtFirst: askAtLectern(), speakerAtFirst: mind(sp) };
        // THE SHOT: 7.6 m out from City Hall's door, on the square; the player 60 m off
        away(); step(10);
        const sx = dr.x - (dr.nx || 0) * 7.6, sz = dr.z - (dr.nz || 0) * 7.6;
        const shooter = (CBZ.cityPeds || []).find(function (q) { return q && q.armed && !q.dead && !q.staffPost && Math.hypot(q.pos.x - sx, q.pos.z - sz) < 150; }) || null;
        try { if (CBZ.cityGunshot) CBZ.cityGunshot(sx, sz, shooter, 48, "gunshot"); } catch (e) {}
        try { if (CBZ.cityPanic) CBZ.cityPanic(sx, sz, 1.6, shooter, false); } catch (e) {}
        try { if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(sx, sz, 1.2); } catch (e) {}
        step(45);
        res.speakerAfterTheShot = mind(sp); res.clerkAfterTheShot = mind(ck);
        // A: the Speaker's way back switched off (the old build has no switch: it runs the same)
        C.GOV_POSTS_RECOVER = false;
        step(330);
        res.recoveryOff = { speaker: mind(sp), clerk: mind(ck), lectern: askAtLectern() };
        // B: switched on (the fix; on is its default), the player away again
        delete C.GOV_POSTS_RECOVER;
        away(); step(390);
        res.recoveryOn = { speaker: mind(sp), clerk: mind(ck), lectern: askAtLectern() };
        // convene it, the way a player does: the row's own key
        let row = null; try { row = (I.rowsFor() || []).find(function (r) { return /Convene/.test(r.label || ""); }); } catch (e) {}
        if (row) { press(row.key); step(45); }
        let st = null; try { st = GV.state(); } catch (e) {}
        res.convened = !!(st && st.active);
        res.session = st ? { active: !!st.active, tally: st.tally || null } : null;
        const say = function (o) { return o.lectern.convene ? "offered" : "NOT offered (the Speaker " + (o.speaker ? o.speaker.state : "?") + ")"; };
        const note = "Before the shot, Convene the session was " + (res.quietAtFirst.convene ? "offered" : "NOT offered") + ". After it the Speaker was '" + (res.speakerAfterTheShot ? res.speakerAfterTheShot.state : "?") + "'. " +
          "11 s later with his way back switched off: " + say(res.recoveryOff) + ". 13 s later with it on: " + say(res.recoveryOn) + ". The session was " + (res.convened ? "convened." : "not convened.");
        const bx = site.board.x, bz = site.board.z, lx = lect.x, lz = lect.z;
        const dx = lx - bx, dz = lz - bz, dl = Math.hypot(dx, dz) || 1;
        return report({ pos: [lx + dx / dl * 6.5, ly + 1.9, lz + dz / dl * 6.5], look: [bx, ly + 1.5, bz], fov: 66, stand: [lx + dx / dl * 6.5, ly + 0.2, lz + dz / dl * 6.5], steps: 4 }, res, note);` },
  ],
});
