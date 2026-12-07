/* LAYOUT + FAKE-3D SWEEP, third wave: towers (the way up and the way in).

   Shot with the shared stage in lib/layout3d-stage.mjs. Every view finds its
   place from things both builds have: a building's name, a lot kind, the
   fire escape list, the airport's own frame, the base plan, the marina site,
   a town's region.

   A "play" page drives the running game first and the picture is where that
   ended: the body walks on the game's own physics (the camera's yaw aimed at
   the next point and W held while the sim steps), the lift is called and
   ridden with its own buttons (CBZ.cityLiftCall / cityLiftGoTo), the
   helicopter flies on its own flight model. What a check measured goes back
   to the runner three ways, whichever the merged stage reads: the view's
   `note` (printed under the caption), its `data` / `metrics`, and
   window.__l3dData. A long check puts the clock back where it found it, so
   the pages after it are not shot in the evening.

   The phone-tier pages are their own preset (layout3d3-towers-phone.mjs):
   that one boots as a phone. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

// every page in the book's daylight (a long check elsewhere may have run the clock on)
const DAY = `if (CBZ.dayPhase) CBZ.dayPhase(0.42);
`;

// the play kit: put a body down whole and still, walk it, route it up a stair
const PLAY = `if (CBZ.dayPhase) CBZ.dayPhase(0.42);
const P = CBZ.player, K = CBZ.keys || (CBZ.keys = {});
const tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
const r2 = function (v) { return Math.round(v * 100) / 100; };
const keysUp = function () { for (const k of ["w", "a", "s", "d", " ", "shift", "control", "q", "e"]) K[k] = false; };
let nStep = 0;
const step = function (n, dt) { for (let i = 0; i < n; i++) { CBZ.stepSim(dt || 1 / 30); nStep++; } };
const camNear = function () { const c = CBZ.camera; if (c && c.position) { c.position.set(P.pos.x + 2.5, P.pos.y + 2.2, P.pos.z + 2.5); if (c.lookAt) c.lookAt(P.pos.x, P.pos.y + 1, P.pos.z); } };
const place = function (x, y, z) {
  keysUp();
  if (P._aircraft && CBZ.cityPlayerAircraftExit) { try { CBZ.cityPlayerAircraftExit(); } catch (e) {} }
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (e) {} }
  P.pos.set(x, y, z); P.vy = 0; P.grounded = true; P.dead = false; P.ko = 0; P.stun = 0; P._death = null; P._fallPeak = 0;
  P.hp = P.maxHp || 200; P.driving = false; P._vehicle = null;
  if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
  if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = P._phys.kz = 0; }
  camNear(); step(20);
};
// hold W toward (tx, tz) until within r; false when it stops closing for 75 steps
const walkTo = async function (tx, tz, o) {
  o = o || {};
  const r = o.r || 0.4, max = o.max || 600, dt = o.dt || 1 / 30;
  let best = 1e9, still = 0;
  for (let i = 0; i < max; i++) {
    const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz);
    if (d < r) { K.w = false; return true; }
    if (d < best - 0.03) { best = d; still = 0; } else if (++still > 75) { K.w = false; return false; }
    if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-dx, -dz);
    K.w = true; step(1, dt);
    if (i % 100 === 99) { camNear(); await tick(); }
  }
  K.w = false; return false;
};
// walk a list of points; { ok, n } or where it stopped
const walkPath = async function (pts, o) {
  for (let i = 0; i < pts.length; i++) {
    if (!(await walkTo(pts[i].x, pts[i].z, o))) return { ok: false, at: i, of: pts.length, y: r2(P.pos.y), want: pts[i].y != null ? r2(pts[i].y) : null, pos: [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z)] };
  }
  return { ok: true, n: pts.length, y: r2(P.pos.y) };
};
// the stair system's own route between two levels, walked
const route = async function (a, b, o) {
  const path = CBZ.stairs && CBZ.stairs.route(a, b);
  if (!path) return { ok: false, why: "no route" };
  return walkPath(path, o);
};
// hand the page its numbers (note under the caption, data for the report)
const finish = function (view, data, note) {
  keysUp();
  if (CBZ.dayPhase) CBZ.dayPhase(0.42);
  data.steps = nStep;
  window.__l3dData = data;
  return Object.assign(view, { note: note, data: data, metrics: data });
};
`;

const APEX = `const l = H.byName(/Apex/); if (!l) throw new Error("no Apex tower"); const b = l.building;
`;
// the crew building on the corner of Market Street (137, -629): its fire escape
// hangs on its +x face on both builds
const FE = `const L = (CBZ.city.arena.fireEscapeLots || []).filter(function (q) { return q.building && q.building.fireEscape; });
L.sort(function (p, q) { return Math.hypot(p.cx - 137, p.cz + 629) - Math.hypot(q.cx - 137, q.cz + 629); });
const l = L[0]; if (!l) throw new Error("no fire escape"); const b = l.building, fe = b.fireEscape, P0 = b.fePlan || {};
const m = fe.side, hr = P0.hr || Math.min((b.d - 3.6) / 2, 3.2), zc = P0.zc || 0, FH = b.FH || 3.2;
`;
const CAPE = `const ap = CBZ.airportById && CBZ.airportById("capeharbor-air"); if (!ap || !ap.toWorldL) throw new Error("no Cape Harbor");
const Y = ap.y || 0; const TL = function (u, v) { return ap.toWorldL(-122 + u, 232 + v); };
`;
const BRANDT = `const B = CBZ._militaryBase; if (!B || !B.plan) throw new Error("no base"); const t = B.plan.build.find(function (q) { return q.kind === "tower"; });
const C = B.center; const TL = function (u, v) { return { x: C.x + t.x + u, z: C.z + t.z + v }; };
`;
const MAR = `const s = CBZ.cityMarina.site(); const o = s.office, Y = s.quay.top;
`;

/* A CONTROL TOWER, DOOR TO CAB: in at the pavilion door, through the vestibule
   and the shaft's doorway, round the core to the first flight, the stair
   system's route to the cab floor, out among the consoles, and back down.
   TL(u, v) is the tower's own frame (its door on +v); Yg the ground. */
const CLIMB = `
const climbTower = async function (TL, Yg, Htop) {
  const r = {};
  const o0 = TL(0, 9.5), d0 = TL(0, 4.2), sh = TL(0, 2.2), ne = TL(1.26, 1.26), se = TL(1.26, -1.26);
  place(o0.x, Yg + 0.3, o0.z);
  const inn = await walkPath([d0, sh, ne, se].map(function (p) { return { x: p.x, z: p.z }; }), { max: 300 });
  r.inside = inn.ok; if (!inn.ok) r.inFail = inn;
  const cab = TL(-1.26, -1.26);
  const up = await route({ x: P.pos.x, y: Yg + 0.12, z: P.pos.z }, { x: cab.x, y: Yg + Htop + 0.03, z: cab.z });
  r.up = up.ok; r.top = r2(P.pos.y - Yg); if (!up.ok) r.upFail = up;
  if (up.ok) {
    const mid = TL(-2.6, 1.0);
    r.cab = await walkTo(mid.x, mid.z, { max: 300 });
    r.cabY = r2(P.pos.y - Yg);
    const dn = await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: se.x, y: Yg + 0.12, z: se.z });
    r.down = dn.ok; r.downY = r2(P.pos.y - Yg);
    // and back up to the cab for the picture
    const up2 = await route({ x: P.pos.x, y: Yg + 0.12, z: P.pos.z }, { x: cab.x, y: Yg + Htop + 0.03, z: cab.z });
    if (up2.ok) await walkTo(mid.x, mid.z, { max: 300 });
  }
  return r;
};
const towerNote = function (r, Htop) {
  if (!r.inside) return "Could not get in: stopped " + JSON.stringify(r.inFail);
  if (!r.up) return "In at the door, but the climb stopped " + r.top + " m up: " + JSON.stringify(r.upFail);
  return "Walked in at the door and up the stair to the cab, " + r.top + " m up (cab floor " + Htop + " m); " + (r.cab ? "out among the consoles" : "could not leave the well") + "; back down to the ground: " + (r.down ? "yes" : "no, stopped at " + r.downY + " m") + ".";
};
`;

export default layout3dPreset({
  id: "layout3d3-towers",
  title: "Towers: the way up and the way in",
  description: "The flagship's fire stair, penthouse and lift walked and ridden, the gun store's lift, the fire escapes' doors, the control towers and the harbour office climbed, the crowns, the roof wake-up, the helideck, a town tower's lift, the stadium walk-ups, the roof door lamps at night.",
  subjects: [
    // ---------------------------------------------------------------- 1
    {
      id: "apex-stair-hall", kind: "layout",
      label: "The Apex penthouse, the top floor from above",
      focus: "BEFORE: the tower's fire stair came up in the far corner of the living room, by the piano, and the reading chairs stood inside the stair. AFTER: a hall runs from the kitchen past the guest room to a stair hall at the far wall, and the fire stair opens there. The living room is walled off from it.",
      view: DAY + APEX + `return Object.assign(H.plan(b, (b.storeys || 52) - 1), { steps: 60, settleMs: 1500 });`,
    },
    // ---------------------------------------------------------------- 2a
    {
      id: "apex-stair-climb", kind: "play",
      label: "The Apex fire stair, climbed from the car deck to the top floor",
      focus: "Not checked before: nobody had walked it. The check walked it on the game's own feet, out of the stair door on the car deck and up every flight to the top floor (51 storeys), then out of the top door. The picture is the view from that door; the numbers under this line are how far it got.",
      view: APEX + PLAY + `return (async function () {
  const t0 = performance.now(), r = { storeys: (b.floorTops || []).length - 1 };
  const core = CBZ.cityStairCore ? CBZ.cityStairCore(l) : null;
  if (!core || !core.route) throw new Error("the Apex has no stair core");
  r.levels = core.floors;
  // out on the car deck by the stair door; then up the stairwell (each storey's
  // two flights and its landings, never out on the floors), out at the top
  const first = core.route(0, 1);
  place(first[0].x, first[0].y + 0.15, first[0].z);
  const DT = 1 / 20;
  let res = await walkPath(first.slice(0, 2), { dt: DT, max: 200 });
  let k = 0;
  for (; res.ok && k < core.floors; k++) {
    const p = core.route(k, k + 1);
    res = await walkPath(p.slice(2, 6), { dt: DT, r: 0.35, max: 300 });
    if (res.ok && Math.abs(P.pos.y - p[5].y) > 0.6) res = { ok: false, fell: true, storey: k + 1, y: r2(P.pos.y), want: r2(p[5].y) };
    if (!res.ok) { res.storey = k; break; }
  }
  r.climbed = k; r.y = r2(P.pos.y); r.topY = r2(core.stops[core.floors]);
  if (res.ok) {
    const last = core.route(core.floors - 1, core.floors);
    const out = await walkPath(last.slice(6), { dt: DT, max: 200 });
    r.outTop = out.ok;
  } else r.fail = res;
  r.secs = Math.round((performance.now() - t0) / 1000);
  const hd = core.headAt(core.floors), y = core.stops[core.floors];
  const view = { pos: [hd.x - hd.nx * 0.5, y + 1.65, hd.z - hd.nz * 0.5], look: [hd.x + hd.nx * 8, y + 1.2, hd.z + hd.nz * 8], fov: 78, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2 };
  const note = res.ok ? "Climbed all " + r.climbed + " storeys of stair, car deck to the top floor (" + r.topY + " m), and walked out of the top door: " + (r.outTop ? "yes" : "no") + ". " + r.secs + " s of play."
    : "Stopped on storey " + (res.storey + 1) + " of " + r.levels + ": " + JSON.stringify(res);
  return finish(view, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 2b
    {
      id: "apex-lift-ride", kind: "play",
      label: "The Apex lift, ridden from the lobby to the roof, stopping at every floor",
      focus: "Not checked before: nobody had ridden it through its floors. The check called the car at the lobby with its button, walked in, and pressed each floor in turn on the car's panel, every stop from the lobby to the roof; at each it checked the car stopped, the doors opened and the rider stood on that floor. Then it walked out onto the roof. The picture is the roof door from the terrace.",
      view: APEX + PLAY + `return (async function () {
  const t0 = performance.now(), r = {};
  if (CBZ.cityLiftBuild && !b.lift) CBZ.cityLiftBuild(l);
  const el = (CBZ.cityElevators ? CBZ.cityElevators() : []).find(function (e) { return e.b === b || (e.b && e.b.group === b.group); });
  if (!el) throw new Error("the Apex has no lift");
  const n = el.stops.length, m = el.m; r.stops = n;
  const L0 = CBZ.cityLiftLanding(l, 0);
  place(L0.out.x, el.stops[0].floor + 0.05, L0.out.z);
  await walkTo(L0.x, L0.z, { r: 0.5, max: 200 });
  let called = false;
  for (let i = 0; i < 60 && !called; i++) { called = !!CBZ.cityLiftCall(); if (!called) step(1); }
  for (let i = 0; i < 300 && !(m.st === "open" && m.at === 0 && el.stops[0].rig.open > 0.8); i++) step(1, 0.1);
  r.called = called; r.doorsOpenAtLobby = m.st === "open" && m.at === 0;
  const inside = el.stops[0].pt(0, el.stops[0].door * 0.45);
  r.walkedIn = await walkTo(inside.x, inside.z, { r: 0.3, max: 200 });
  const bad = []; let stopped = 0;
  for (let j = 1; j < n && bad.length < 4; j++) {
    let go = false;
    for (let i = 0; i < 40 && !go; i++) { go = !!CBZ.cityLiftGoTo(j); if (!go) step(1, 0.1); }
    let arrived = false;
    for (let i = 0; i < 200; i++) { step(1, 0.1); if (m.st === "open" && m.at === j && el.stops[j].rig.open > 0.5) { arrived = true; break; } }
    const want = el.stops[j].floor;
    if (go && arrived && Math.abs(P.pos.y - want) < 0.35) stopped++;
    else bad.push({ stop: j, name: el.stops[j].name, pressed: go, arrived: arrived, want: r2(want), y: r2(P.pos.y) });
    if (j % 6 === 0) { camNear(); await tick(); }
  }
  r.stoppedAt = stopped; r.of = n - 1; r.bad = bad;
  if (m.at === n - 1) {
    const Lr = CBZ.cityLiftLanding(l, "roof");
    r.outOnRoof = await walkTo(Lr.out.x, Lr.out.z, { r: 0.4, max: 200 });
    r.roofY = r2(P.pos.y - b.h);
    step(15);
  }
  r.secs = Math.round((performance.now() - t0) / 1000);
  const top = el.stops[n - 1], out = top.pt(0, top.door + 4.2), at = top.pt(0, top.door - 0.4);
  const view = { pos: [out.x, b.h + 1.8, out.z], look: [at.x, b.h + 1.3, at.z], fov: 66, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true };
  const note = "Called at the lobby: " + (r.called ? "yes" : "no") + "; doors opened: " + (r.doorsOpenAtLobby ? "yes" : "no") + "; walked in: " + (r.walkedIn ? "yes" : "no") + ". Stopped, opened and set the rider down at " + stopped + " of " + r.of + " stops" + (bad.length ? " (failed: " + JSON.stringify(bad) + ")" : "") + ". Out onto the roof: " + (r.outOnRoof ? "yes" : "no") + ". " + r.secs + " s of play.";
  return finish(view, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 3
    {
      id: "gun-flats-lift", kind: "layout",
      label: "Lock & Load Firearms: the flats over the shop, from above",
      focus: "BEFORE: the lift was placed after the flats over the gun store were planned, so its shaft stood inside a flat. AFTER: its place is fixed with the shop's own room, before the flats are planned; it stands in the hall, and the hall runs to its doors.",
      view: DAY + `const l = H.lot(function (l, b) { return l.kind === "guns" || (b.shop && b.shop.kind === "guns"); }); if (!l) throw new Error("no gun store");
const b = l.building, pk = CBZ.cityLiftPeek ? CBZ.cityLiftPeek(b) : null, d = { name: b.name, lift: !!pk };
// is the lift's cab inside a flat on the first floor (city/res_plan.js's own plan)?
if (pk && pk.f && CBZ.resPlan) {
  const wt = b.wt != null ? b.wt : 0.4, dep = (pk.V && pk.V.dep) || 2.2;
  const cx = pk.f.px - pk.f.nx * (wt + dep / 2) + pk.f.tx * pk.lat, cz = pk.f.pz - pk.f.nz * (wt + dep / 2) + pk.f.tz * pk.lat;
  try { const pl = CBZ.resPlan(b, 1); if (pl && pl.units) d.cabInFlat = pl.units.filter(function (u) { return u.rect && cx > u.rect.x0 && cx < u.rect.x1 && cz > u.rect.z0 && cz < u.rect.z1; }).length > 0; } catch (e) {}
}
window.__l3dData = d;
return Object.assign(H.plan(b, 1), { steps: 60, settleMs: 1500, data: d, metrics: d });`,
    },
    // ---------------------------------------------------------------- 4
    {
      id: "fire-escape-doors", kind: "layout",
      label: "A crew's building on Market Street: its fire escape",
      focus: "BEFORE: the iron fire escape climbed past walls and windows; no door opened onto any landing, so it only joined the street to the roof. AFTER: the landings stand in front of window bays, and on each floor the window behind the landing is a door, framed and hung, with a clear floor inside.",
      view: DAY + FE + `return { pos: [b.ox + m * (b.w / 2 + 16), 7, b.oz + zc + 9], look: [b.ox + m * (b.w / 2), Math.min(b.h * 0.45, 9), b.oz + zc], fov: 58, stand: [b.ox + m * (b.w / 2 + 12), 0.3, b.oz], steps: 40 };`,
    },
    {
      id: "fire-escape-climb", kind: "play",
      label: "The same fire escape, climbed: the first landing and its open door",
      focus: "The check walked up from the pavement to every landing, in through the door behind it onto that floor and back out, then over the bridge onto the roof. On the old build there is no door to go through. The picture is the first landing after the climb.",
      view: FE + PLAY + `return (async function () {
  const r = { storeys: b.storeys, face: m, doors: !!fe.doors, landings: [] };
  const X = function (x) { return b.ox + m * x; };
  place(X(b.w / 2 + 0.65), 0.3, b.oz + zc - hr - 1.0);
  for (let k = 1; k < b.storeys; k++) {
    const dir = ((k - 1) % 2 === 0) ? 1 : -1, lz = b.oz + zc + dir * (hr + 0.6);
    const up = await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: X(b.w / 2 + 1.0), y: k * FH, z: lz });
    const rec = { storey: k, up: up.ok, y: r2(P.pos.y) };
    if (!up.ok) { rec.fail = up; r.landings.push(rec); break; }
    rec.inside = (await walkTo(X(b.w / 2 - 1.5), lz, { max: 240 })) && Math.abs(P.pos.x - b.ox) < b.w / 2 - 0.5;
    rec.back = await walkTo(X(b.w / 2 + 1.0), lz, { max: 240 });
    r.landings.push(rec);
  }
  const roof = await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: X(b.w / 2 - 3), y: b.h, z: fe.z });
  r.roof = roof.ok; r.roofY = r2(P.pos.y);
  // the picture: back down to the first landing, at its door
  const lz1 = b.oz + zc + hr + 0.6;
  await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: X(b.w / 2 + 1.0), y: FH, z: lz1 });
  await walkTo(X(b.w / 2 + 0.6), lz1, { max: 120 });
  step(20);
  const y = FH;
  const view = { pos: [X(b.w / 2 + 2.05), y + 1.65, lz1 + 1.6], look: [X(b.w / 2 - 1.5), y + 1.15, lz1 - 0.3], fov: 72, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true };
  const ins = r.landings.filter(function (q) { return q.inside; }).length;
  const note = "Up to " + r.landings.filter(function (q) { return q.up; }).length + " of " + (b.storeys - 1) + " landings; in through the door onto the floor at " + ins + " of them, and back out at " + r.landings.filter(function (q) { return q.back; }).length + "; onto the roof: " + (r.roof ? "yes" : "no") + "." + (r.landings.some(function (q) { return q.fail; }) ? " Stopped: " + JSON.stringify(r.landings[r.landings.length - 1].fail) : "");
  return finish(view, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 5 / 11
    {
      id: "cape-tower-door", kind: "layout",
      label: "Cape Harbor Regional: the control tower's door",
      focus: "BEFORE: a door drawn on a solid concrete block; the tower could not be entered. AFTER: the door is open into a lit vestibule that runs through the block to the doorway in the tower's shaft, where the stair starts.",
      view: DAY + CAPE + `const f = TL(0, 13), d = TL(0, 5); return { pos: [f.x, Y + 2.6, f.z], look: [d.x, Y + 1.8, d.z], fov: 56, stand: [f.x, Y + 0.5, f.z], steps: 150, settleMs: 4000, again: true };`,
    },
    {
      id: "cape-tower-stair", kind: "layout",
      label: "Cape Harbor's control tower, cut away at 12 m",
      focus: "BEFORE: the shaft was one solid from the ground to the cab: nothing inside it, no way up. AFTER: a stair climbs the inside of the shaft round a concrete core, a straight flight up each side and a landing in each corner, railed on its open side, to the cab 24 m up; the shaft has an inside face.",
      view: DAY + CAPE + `const c = TL(0, 0), e = TL(7, 9); return { pos: [e.x, Y + 22, e.z], look: [c.x, Y + 4, c.z], fov: 50, clipY: Y + 12, stand: [c.x, Y + 0.5, c.z + 12], steps: 40 };`,
    },
    {
      id: "cape-tower-cab", kind: "play",
      label: "Cape Harbor's cab, after climbing the tower from its door",
      focus: "BEFORE: the cab floor was the top of a solid slab and no stair reached it. AFTER: the check walked in at the pavilion door, round the core and up the stair: it comes up through a railed well in the cab floor, among the consoles; then down to the ground and back.",
      view: CAPE + PLAY + CLIMB + `return (async function () {
  const r = await climbTower(TL, Y, 24);
  const c = TL(0, 0), e = TL(2.6, 3.0), y = Y + 24.03;
  return finish({ pos: [e.x, y + 1.7, e.z], look: [c.x, y + 0.3, c.z - 0.4], fov: 72, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true }, r, towerNote(r, 24));
})();`,
    },
    {
      id: "brandt-tower", kind: "fake3d",
      label: "Fort Brandt: the control tower",
      focus: "BEFORE: a block with a door painted on it, a square shaft with blue rectangles for windows, a red and white collar hanging in mid-air beside the shaft, all one solid. AFTER: the airfields' concrete tower on a pavilion with an open door, the stair up the inside of the shaft, the glass cab.",
      view: DAY + BRANDT + `const f = TL(7, 25), c = TL(0, 0); return { pos: [f.x, 7, f.z], look: [c.x, 12, c.z], fov: 64, stand: [f.x, 0.3, f.z - 4], steps: 90, settleMs: 3000, again: true };`,
    },
    {
      id: "brandt-tower-climb", kind: "play",
      label: "Fort Brandt's cab, after climbing the tower from its door",
      focus: "BEFORE: nothing to climb; the cab could not be reached. AFTER: the check walked in at the pavilion door and up the stair inside the shaft to the cab, among the consoles, and back down.",
      view: BRANDT + PLAY + CLIMB + `return (async function () {
  const Htop = t.h || 24, r = await climbTower(TL, 0, Htop);
  const c = TL(0, 0), e = TL(2.6, 3.0), y = Htop + 0.03;
  return finish({ pos: [e.x, y + 1.7, e.z], look: [c.x, y + 0.3, c.z - 0.4], fov: 72, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true }, r, towerNote(r, Htop));
})();`,
    },
    {
      id: "harbour-office-upper", kind: "layout",
      label: "The marina's harbour office, the upper floor with its roof cut away",
      focus: "BEFORE: the upper storey was a solid block with dark glass painted on it, and no stair. AFTER: the harbourmaster's lookout: a watch desk at the windows over the quay with the radar screen and binoculars, a chart chest under the wall map, the stair coming up through a railed well.",
      view: DAY + MAR + `return { pos: [o.x + 8.5, Y + 12.5, o.z + 5.5], look: [o.x - 0.5, Y + 3.2, o.z - 0.3], fov: 50, clipY: Y + 5.4, stand: [o.x + 6.0, Y + 0.3, o.z + 2], steps: 60, again: true };`,
    },
    {
      id: "harbour-office-stair", kind: "layout",
      label: "The harbour office's ground floor: the new stair",
      focus: "BEFORE: there was no stair to the upper floor. AFTER: a timber stair on steel stringers runs up the north wall from beside the door, with a handrail; the chart table moved off its foot.",
      view: DAY + MAR + `return { pos: [o.x + 3.3, Y + 1.65, o.z - 2.2], look: [o.x - 1.0, Y + 1.9, o.z + 2.2], fov: 70, stand: [o.x + 3.3, Y + 0.1, o.z - 2.2], steps: 20 };`,
    },
    {
      id: "harbour-office-climb", kind: "play",
      label: "The harbour office: in from the quay and up to the lookout",
      focus: "The check walked in at the quay door, up the stair and round the well into the lookout, then back down and out. On the old build there is no stair to take. The picture is the lookout after the climb.",
      view: MAR + PLAY + `return (async function () {
  const r = {};
  place(o.x + 4.9, Y + 0.15, o.z);
  r.in = await walkTo(o.x + 3.1, o.z, { max: 200 });
  const up = await route({ x: P.pos.x, y: Y, z: P.pos.z }, { x: o.x - 2.3, y: Y + 3.14, z: o.z + 2.23 });
  r.up = up.ok; r.upY = r2(P.pos.y - Y); if (!up.ok) r.upFail = up;
  if (up.ok) {
    const lk = await walkPath([{ x: o.x - 2.6, z: o.z + 1.4 }, { x: o.x + 1.0, z: o.z - 1.0 }], { max: 300 });
    r.lookout = lk.ok; r.lookoutY = r2(P.pos.y - Y);
    // back round the well's west end (its rail runs along the south side) to the stair head
    await walkTo(o.x - 2.6, o.z + 1.4, { max: 300 });
    const dn = await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: o.x + 3.1, y: Y, z: o.z });
    r.down = dn.ok; r.downY = r2(P.pos.y - Y);
    r.out = await walkTo(o.x + 4.9, o.z, { max: 200 });
    // back up for the picture
    await walkTo(o.x + 3.1, o.z, { max: 200 });
    await route({ x: P.pos.x, y: Y, z: P.pos.z }, { x: o.x - 2.3, y: Y + 3.14, z: o.z + 2.23 });
    await walkPath([{ x: o.x - 2.6, z: o.z + 1.4 }, { x: o.x + 0.6, z: o.z - 1.2 }], { max: 300 });
  }
  const note = "In at the door: " + (r.in ? "yes" : "no") + "; up the stair: " + (r.up ? "yes, " + r.upY + " m up" : "no " + JSON.stringify(r.upFail)) + "; round the well into the lookout: " + (r.lookout ? "yes" : "no") + "; back down and out of the door: " + (r.down && r.out ? "yes" : "no") + ".";
  return finish({ pos: [o.x + 8.5, Y + 12.5, o.z + 5.5], look: [o.x - 0.5, Y + 3.2, o.z - 0.3], fov: 50, clipY: Y + 5.4, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true }, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 6
    {
      id: "town-lift-build", kind: "play",
      label: "A town tower's lift going up as somebody walks toward it",
      focus: "BEFORE: a tower's lift was built whole in the one frame somebody came within 40 m of it (on the phone profile that frame took 71 ms against 41 ms for the frames round it, a stutter). AFTER: it goes up a few landings a frame, at most 2.5 ms of building in any frame. The check walked toward a town tower that had no lift yet and timed every frame; the numbers are under this line.",
      view: PLAY + `return (async function () {
  const A = CBZ.city.arena, regs = A.regions || [], r = {};
  const towns = ["Goldspire", "Neon Reef"].map(function (nm) { return regs.find(function (q) { return q && q.name === nm && q.minX != null; }); }).filter(Boolean);
  if (!towns.length) throw new Error("no town regions");
  const ev = A.elevatorLots || [];
  let best = null;
  // beside the town (out of reach of its towers' 40 m), until it has built:
  // then the tallest tower there that has no lift yet (the lazy lift's own test)
  const pick = function (at, name) {
    let bt = null;
    for (const L of [A.shopLots || [], A.lots || []]) for (const q of L) {
      const bb = q && q.building;
      if (!bb || !bb.group || !bb.group.parent || bb.park || bb.abandoned || bb.hangar || bb.fuelStation || bb.w == null) continue;
      if (!Array.isArray(bb.floorTops) || bb.floorTops.length - 1 < 5 || bb.lift || ev.indexOf(q) >= 0) continue;
      if (Math.hypot(bb.ox - at.x, bb.oz - at.z) > 1500) continue;
      if (!bt || bb.floorTops.length > bt.b.floorTops.length) bt = { l: q, b: bb, town: name };
    }
    return bt;
  };
  for (let ti = 0; ti < towns.length && !best; ti++) {
    const R = towns[ti], at = { x: (R.minX + R.maxX) / 2, z: R.maxZ + 140 };
    place(at.x, (CBZ.floorAt ? CBZ.floorAt(at.x, at.z) || 0 : 0) + 0.3, at.z);
    for (let k = 0; k < 10 && !best; k++) { step(40); await new Promise(function (res) { setTimeout(res, 400); }); best = pick(at, R.name); }
  }
  if (!best) throw new Error("no town tower without a lift near Goldspire or Neon Reef");
  const tb = best.b, F = H.frame(tb);
  r.town = best.town; r.tower = tb.name || "?"; r.storeys = tb.floorTops.length - 1;
  // from 50 m off its door to 30 m, a step at a time, every frame timed
  const ms = []; let built = -1;
  for (let i = 0; i < 160; i++) {
    const dep = -50 + Math.min(20, i * 0.2), p = F.at(dep, 0);
    P.pos.x = p.x; P.pos.z = p.z;
    const t0 = performance.now(); CBZ.stepSim(1 / 30); ms.push(performance.now() - t0);
    if (built < 0 && tb.lift) built = i;
    if (built >= 0 && i > built + 20) break;
  }
  const sorted = ms.slice().sort(function (p, q) { return p - q; });
  r.built = !!tb.lift; r.stops = tb.lift ? tb.lift.stops.length : 0;
  r.worstMs = r2(sorted[sorted.length - 1]); r.medianMs = r2(sorted[sorted.length >> 1]);
  r.buildFrameMs = built >= 0 ? r2(ms[built]) : null;
  r.job = tb._liftBuild || null;          // (the sliced build's own count: frames, ms, its worst frame)
  const p = F.at(-38, 0), q = F.at(0, 0);
  const view = { pos: [p.x, F.gy + 2.0, p.z], look: [q.x, F.gy + 14, q.z], fov: 62, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 4 };
  const note = r.tower + " in " + r.town + ", " + r.storeys + " storeys: lift built: " + (r.built ? "yes, " + r.stops + " stops" : "no") + ". Worst frame on the walk " + r.worstMs + " ms against a median of " + r.medianMs + " ms" + (r.job ? "; the build took " + r.job.frames + " frames, " + r.job.ms + " ms in all, at most " + r.job.worst + " ms in one" : (r.buildFrameMs != null ? "; the frame that built it took " + r.buildFrameMs + " ms" : "")) + ".";
  return finish(view, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 7
    {
      id: "ironjaw-walkup", kind: "play",
      label: "Ironjaw Arena: the stand, after walking up a walk-up from the concourse",
      focus: "Not checked before: the rebuilt walk-ups had only been photographed. The check walked from the concourse up the covered ramp and the open notch onto the cross-aisle, then back down to the concourse. The view is from the top of the walk-up into the bowl.",
      view: PLAY + `return (async function () {
  // the east stand's walk-up on the aisle 6 m south of the ring's line (city/arena_venue.js VOMS, xp)
  const S0 = CBZ.arenaFightSite || { x: 640, z: -950 }, AX = S0.x, AZ = S0.z, r = {};
  place(AX + 71.5, 1.2, AZ - 6);
  const up = await route({ x: AX + 69.5, y: 1.1, z: AZ - 6 }, { x: AX + 37.6, y: 9.5, z: AZ - 6 });
  r.up = up.ok; r.upY = r2(P.pos.y); if (!up.ok) r.upFail = up;
  const top = [P.pos.x, P.pos.y, P.pos.z];
  const dn = await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: AX + 70.0, y: 1.1, z: AZ - 6 });
  r.down = dn.ok; r.downY = r2(P.pos.y);
  if (r.up) { await route({ x: P.pos.x, y: P.pos.y, z: P.pos.z }, { x: AX + 37.6, y: 9.5, z: AZ - 6 }); }
  const p = r.up ? P.pos : { x: top[0], y: top[1], z: top[2] };
  const note = "Up the walk-up onto the cross-aisle: " + (r.up ? "yes, feet " + r.upY + " m up" : "no " + JSON.stringify(r.upFail)) + "; back down to the concourse: " + (r.down ? "yes" : "no, stopped at " + r.downY + " m") + ".";
  return finish({ pos: [p.x + 1.6, p.y + 1.7, p.z + 0.6], look: [p.x - 12, p.y - 3.5, p.z], fov: 70, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2 }, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 8
    {
      id: "helideck-landing", kind: "play",
      label: "The Apex helideck: the helicopter flown off it and landed back on it, the pilot down its stair",
      focus: "Not checked before: the deck had never been landed on or its stair walked. The check boarded the owned helicopter on the deck, lifted off, flew out and back, and set it down on the deck on its own flight model; then got out and walked down the deck's stair to the roof and back up.",
      view: APEX + PLAY + `return (async function () {
  const hp = CBZ.cityHelipad && CBZ.cityHelipad(); if (!hp) throw new Error("no helipad");
  const r = { deck: r2(hp.y) }, had = !!CBZ.game.cityOwnsHeli;
  CBZ.game.cityOwnsHeli = true;
  for (let i = 0; i < 80; i++) { if (CBZ.cityPlayerAircraftRefresh) CBZ.cityPlayerAircraftRefresh(); if (CBZ.milModels && CBZ.milModels.has && CBZ.milModels.has("attackHeli")) break; await new Promise(function (res) { setTimeout(res, 100); }); }
  if (CBZ.cityPlayerAircraftRefresh) CBZ.cityPlayerAircraftRefresh();
  place(hp.x + 4.5, hp.y + 0.1, hp.z);
  r.boarded = !!(CBZ.cityAircraftBoardNearest && CBZ.cityAircraftBoardNearest());
  step(10);
  const c = P._aircraft;
  const fly = async function (secs, keys, hold) {
    for (let i = 0; i < secs * 30; i++) {
      keysUp(); for (const k of keys) K[k] = true;
      if (hold && c) {
        const ex = hp.x - c.pos.x, ez = hp.z - c.pos.z, h = c.heading || 0;
        const fwd = ex * Math.sin(h) + ez * Math.cos(h), rgt = -(ex * Math.cos(h) - ez * Math.sin(h));
        const vf = c.vx * Math.sin(h) + c.vz * Math.cos(h), vr = -(c.vx * Math.cos(h) - c.vz * Math.sin(h));
        const a = fwd * 0.4 - vf * 0.6, q = rgt * 0.4 - vr * 0.6;
        if (a > 0.25) K.w = true; else if (a < -0.25) K.s = true;
        if (q > 0.25) K.d = true; else if (q < -0.25) K.a = true;
      }
      step(1);
      if (i % 120 === 119) await tick();
    }
    keysUp();
  };
  if (c) {
    const off0 = c.pos.y - hp.y;
    await fly(3.0, [" "]); r.climbed = r2(c.pos.y - hp.y);
    await fly(2.5, ["d"]); await fly(2.0, []); r.away = r2(Math.hypot(c.pos.x - hp.x, c.pos.z - hp.z));
    await fly(6.0, [], true);
    for (let k = 0; k < 40 && !c.onGround; k++) await fly(0.5, ["control"], true);
    await fly(1.5, [], true);
    r.landed = { onGround: !!c.onGround, onDeck: Math.abs((c.pos.y - off0) - hp.y) < 0.35, offCentre: r2(Math.hypot(c.pos.x - hp.x, c.pos.z - hp.z)), hp: c.hp };
    if (CBZ.cityPlayerAircraftExit) CBZ.cityPlayerAircraftExit();
    step(20);
    r.out = !P._aircraft;
    const dn = await route({ x: P.pos.x, y: hp.y, z: P.pos.z }, { x: b.ox - b.w / 2 + 1.5, y: b.h, z: b.oz });
    r.stairDown = dn.ok && Math.abs(P.pos.y - b.h) < 0.5; r.downY = r2(P.pos.y);
    const upd = await route({ x: P.pos.x, y: b.h, z: P.pos.z }, { x: hp.x, y: hp.y, z: hp.z });
    r.stairUp = upd.ok && Math.abs(P.pos.y - hp.y) < 0.5;
  }
  CBZ.game.cityOwnsHeli = had;
  const note = "Boarded on the deck: " + (r.boarded ? "yes" : "no") + "; lifted off " + r.climbed + " m and flew " + r.away + " m out; set down again: " + (r.landed ? (r.landed.onDeck ? "on the deck, " + r.landed.offCentre + " m off its centre" : "NOT on the deck " + JSON.stringify(r.landed)) : "no") + "; out of the helicopter: " + (r.out ? "yes" : "no") + "; down the stair to the roof: " + (r.stairDown ? "yes" : "no, at " + r.downY + " m") + "; back up it: " + (r.stairUp ? "yes" : "no") + ".";
  return finish({ pos: [hp.x - 22, hp.y + 9, hp.z + 18], look: [hp.x - 4, b.h + 2.5, hp.z - 2], fov: 58, stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: true }, r, note);
})();`,
    },
    // ---------------------------------------------------------------- 9
    {
      id: "apex-wakeup", kind: "layout",
      label: "The Apex roof: where a wealthy player wakes up",
      focus: "BEFORE: the wake-up spot was the middle of the roof, inside the plant storey under the helideck (and the wake-up never ran: its list of roofs was always empty, so everybody woke in the street). AFTER: everybody wakes on a roof again, the wealthiest on the Apex's, on the open roof in front of the lift's roof room door, clear of the helideck beside it.",
      view: DAY + APEX + `const sp = CBZ.citySpawnRoof ? CBZ.citySpawnRoof(1e9) : null;
const x = sp ? sp.x : (b.roofCx != null ? b.roofCx : l.cx), z = sp ? sp.z : (b.roofCz != null ? b.roofCz : l.cz), y = sp ? sp.y : b.h + 0.05;
CBZ.player.pos.set(x, y, z); for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
// from out past the roof's edge on the lift's side, looking back at the spot
const lr = b.lift && b.lift.roof ? b.lift.roof : { x: b.ox + b.w / 2, z: b.oz };
let dx = lr.x - b.ox, dz = lr.z - b.oz; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
const ex = b.ox + dx * (b.w / 2 + 7) - dz * 4, ez = b.oz + dz * (b.d / 2 + 7) + dx * 4, p = CBZ.player.pos;
const d = { spot: [Math.round((x - b.ox) * 10) / 10, Math.round((z - b.oz) * 10) / 10], onApex: Math.abs(x - b.ox) < b.w / 2 && Math.abs(z - b.oz) < b.d / 2 };
window.__l3dData = d;
return { pos: [ex, b.h + 7.5, ez], look: [p.x, p.y + 0.9, p.z], fov: 50, stand: [p.x, p.y, p.z], steps: 2, showPlayer: true, data: d, metrics: d };`,
    },
    {
      id: "crown-solid", kind: "play",
      label: "A tower's roof: walking at its crown",
      focus: "BEFORE: a crown was drawn only: walking at it, the player went straight in and stood inside it. AFTER: every crown piece standing on a roof is solid: the same walk stops at its wall.",
      view: PLAY + `return (async function () {
  // a crown that still stands on a roof (an open roof, a lift's or a
  // helideck's, keeps none over its field): the shell's mechanical penthouse,
  // or the biggest solid piece a facade stood on the roof, with roof in front
  // of it to walk on
  const crownOf = function (b) {
    if (b.roofCrown && b.storeys >= 6 && !b.garage) return b.roofCrown;
    const wt = b.wt != null ? b.wt : 0.4;
    let best = null, ba = 0;
    for (const q of b.crownBoxes || []) {
      if (q[3] - q[2] < 0.9 || q[1] - q[0] < 1.2 || q[5] - q[4] < 0.3 || q[3] < b.h + 0.3 || q[2] > b.h + 0.5) continue;
      if (Math.abs((q[0] + q[1]) / 2) > b.w / 2 - wt - 0.3 || q[4] - (-b.d / 2 + wt) < 2.6) continue;
      const a = (q[1] - q[0]) * (q[5] - q[4]);
      if (a > ba) { ba = a; best = { x0: q[0], x1: q[1], z0: q[4], z1: q[5] }; }
    }
    return best;
  };
  const l = H.lot(function (l, b) { return !b.openRoof && !!crownOf(b); }); if (!l) throw new Error("no crowned roof");
  const b = l.building, rc = crownOf(b), r = {};
  const cx = b.ox + (rc.x0 + rc.x1) / 2, cz = b.oz + (rc.z0 + rc.z1) / 2, z0 = b.oz + rc.z0 - 2.2;
  place(cx + 0.6, b.h + 0.1, z0);
  for (let i = 0; i < 120; i++) { if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(cx + 0.6 - P.pos.x), -(cz - P.pos.z)); K.w = true; step(1); }
  keysUp(); step(4);
  r.inside = P.pos.x > b.ox + rc.x0 && P.pos.x < b.ox + rc.x1 && P.pos.z > b.oz + rc.z0 && P.pos.z < b.oz + rc.z1;
  r.fromWall = r2((b.oz + rc.z0) - P.pos.z);
  const p = P.pos;
  return finish({ pos: [p.x + 3.4, p.y + 2.6, p.z - 4.6], look: [p.x, p.y + 1.0, p.z + 0.6], fov: 64, stand: [p.x, p.y, p.z], steps: 2, showPlayer: true }, r,
    r.inside ? "Walked 120 steps at the crown: ended INSIDE it." : "Walked 120 steps at the crown: stopped " + r.fromWall + " m from its wall, outside it.");
})();`,
    },
    // ---------------------------------------------------------------- 10b (last: it is night)
    {
      id: "roof-door-night", kind: "fake3d",
      label: "North-east city at night: the lamp over a roof's stair door",
      focus: "BEFORE: the lamp beside every roof and street door of the metro blocks glowed as a small square and lit nothing: the door and the wall round it stayed black. AFTER: its light falls on the door and the wall round it, a warm pool fading over about a metre, drawn by the facade itself (no extra light for a phone to pay for).",
      view: `return (async function () {
  // the block built first, in daylight; then night, and no waiting after it,
  // so the stage draws the night straight away
  CBZ.player.pos.set(4364, 0.3, -1900);
  for (let k = 0; k < 6; k++) { for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30); await new Promise(function (r) { setTimeout(r, 700); }); }
  CBZ.dayPhase(0.70); for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
  // day again once the picture is taken: this runs after the stage has drawn it
  setTimeout(function () { if (CBZ.dayPhase) CBZ.dayPhase(0.42); }, 0);
  return Object.assign(H.orbit([4364, 33.5, -1903], 9, 48, 14, { stand: [4364, 0.3, -1900] }), { steps: 4 });
})();`,
    },
  ],
});
