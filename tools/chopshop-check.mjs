/* tools/chopshop-check.mjs — A CHOP SHOP IS A PLACE WHERE WORK IS DONE.

   Builds the real garage (city/modshop.js) round the real cars in plain Node,
   gives it a man who walks, and has whole jobs done on the lift: every frame of
   them is looked at. What it holds them to: nothing happens in the frame you
   pay; nothing jumps; what comes off was on the car and lies on the floor; the
   money is what was said; and nothing disappears while you look at it.

     node tools/chopshop-check.mjs [-q]        CAR_ROOT=<tree> runs another tree */
import { carWorld } from "./lib/car-node.mjs";
const quiet = process.argv.includes("-q"), W = carWorld({ files: ["src/systems/spatialgrid.js", "src/city/gunstore.js"] }), { CBZ, THREE } = W, dt = 1 / 30;
let n = 0, fails = 0, cash = 0, crimes = [], says = [], walls = [], seen = true;
const ok = (name, good, got) => { n++; if (!good) fails++; if (!good || !quiet) console.log((good ? "  ok   " : "  FAIL ") + name + (got != null ? "   [" + got + "]" : "")); }, head = (s) => console.log("\n" + s), f = (x, d = 2) => (+x).toFixed(d);
const lot = { kind: "chop", cx: 0, cz: 0, building: { w: 24, d: 22, ox: 0, oz: 0, wt: 0.4, FH: 4.6, floorTops: [0.14, 4.74], localDoor: { nx: 0, nz: 1, x: 0, z: -9.4 }, door: { nx: 0, nz: 1, x: 0, z: -9.4 }, clearFloorPoint: () => true, vendorSpot: { x: 1, z: 9.2, face: Math.PI }, group: { parent: {}, visible: true, userData: {} } } };
const root = new THREE.Group(); CBZ.scene.add(root);
Object.assign(CBZ, { vehicleModeOn: () => true, vehicleInWorld: () => true, floorAt: () => 0.14, groundAt: () => 0.14, cityPeds: [], cityCops: [], colliders: [], keys: {}, cam: { yaw: 0, pitch: 0 }, lerpAngle: (a, b, t) => a + (b - a) * t, queryCollidersNear: (x, z, r, o) => { o.length = 0; return o; }, cityBiomeAt: () => "asphalt",
  city: { arena: { root: root, chopShop: lot, shopLots: [], roads: [], ROAD: 9 }, note() {}, big() {}, addCash(k) { cash += k; }, addRespect() {}, spend(k) { if (cash < k) return false; cash -= k; return true; } },
  cityCrime(h, o) { crimes.push(o); }, cityReport(h, o) { crimes.push(Object.assign({ report: true }, o)); }, citySay(p, s) { says.push(s); }, leave: { unseen: () => !seen } });
CBZ.CITY = Object.assign({ road: 9 }, CBZ.CITY, { econ: { chopOwned: 0.85, chopStolen: 0.42, chopHeat: 14 } }); CBZ.playerChar = { group: new THREE.Group(), parts: {} }; const P = CBZ.player; P.pos = new THREE.Vector3(6, 0.14, 0);
// a wall with a door in it
CBZ.rayColliders = (x, y, z, dx, dy, dz, max, out) => { out.hit = false; for (const w of walls) { if (Math.abs(dz) < 1e-6) continue; const t = (w.z - z) / dz; if (t < 0 || t > max) continue; const px = x + dx * t, py = y + dy * t; if (py < 4.6 && (Math.abs(px) > w.gap || py > 2.8) && Math.abs(px) < 12) { out.hit = true; out.t = t; } } return out.hit; };
for (const s of ["errand", "carworth", "chopshop", "modshop", "carplates"]) W.load("src/city/" + s + ".js");
const man = () => { const m = { name: "mechanic", pos: new THREE.Vector3(1, 0.14, 9.2), group: new THREE.Group(), char: {}, hp: 100, dead: false, ko: 0, alarmed: 0, target: new THREE.Vector3(), state: "idle", vendor: lot, kind: "vendor" }; m.group.position.copy(m.pos); m.pos = m.group.position; root.add(m.group); return m; };
let M = lot.building.vendor = man(); const step1 = (m) => { if (m.dead || m.state !== "walk") return; const dx = m.target.x - m.pos.x, dz = m.target.z - m.pos.z, d = Math.hypot(dx, dz); if (d < 0.05) return; const k = Math.min(d, 1.5 * dt) / d; m.pos.x += dx * k; m.pos.z += dz * k; let r = Math.atan2(dx, dz) - m.group.rotation.y; r -= Math.PI * 2 * Math.round(r / (Math.PI * 2)); m.group.rotation.y += Math.max(-7 * dt, Math.min(7 * dt, r)); };
const SH = CBZ.chopShop; let now = 0, S = null;
const tick = () => { now += dt * 1000; CBZ.now = now; step1(M); W.update(37, dt); if (SH) W.update(37.3, dt); W.tick(dt); W.update(99.8, dt); };
const put = (name, o) => { const c = W.make(W.models.find((m) => m.name === name), 0, S ? S.bay.z - 1.2 : -4); c.pos.x = 0.35; c.heading = 0.06; c.group.rotation.y = c.heading; c.pos.y = 0.14; c.group.position.copy(c.pos); c._propParked = true; c.engineHp = 100; Object.assign(c, o); c.group.updateMatrixWorld(true); return c; };
const clear = () => { while (CBZ.cityCars.length) W.scrap(CBZ.cityCars[0]); if (S) { S.car = null; S.job = S.run = null; S.his.length = 0; S.h = 0; S.floor.slice().forEach((p) => p.obj && p.obj.parent && p.obj.parent.remove(p.obj)); S.floor.length = 0; } crimes = []; says = []; P.driving = false; P._vehicle = null; };
/* run a job to its end and watch it: how long, the greatest jump of any loose piece between two frames, how far a piece was from the car when it came off */
function watch(max, each) {
  const last = new Map(); let t = 0, jump = 0, from = 0, what = "", walked = 0, m0 = M.pos.clone(), hi = 0; const kids0 = new Set(root.children);
  while (S.job && t < max) {
    tick(); t += dt; hi = Math.max(hi, S.h); walked += Math.hypot(M.pos.x - m0.x, M.pos.z - m0.z); m0.copy(M.pos);
    for (const o of root.children) { if (kids0.has(o) || o === M.group || o.name === "hoist" || (S.car && o === S.car.group)) continue; o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), p = last.get(o); if (b.isEmpty()) continue; if (p) { const d = p.distanceTo(c); if (d > jump) { jump = d; what = o.name || "piece"; } } else if (S.car) from = Math.max(from, Math.max(0, c.distanceTo(S.car.group.position) - (S.car.dims.length / 2 + 0.6))); last.set(o, c); }
    if (each && each(t) === false) break;
  }
  return { t: t, jump: jump, what: what, from: from, walked: walked, hi: hi, done: !S.job };
}

head("What it did: standing still in the bay sold the car");
{ lot.building.chopZone = { x: 0, z: -6, r: 5.5 }; const c = put("Bison Vista", { stolen: true, player: true }); c.pos.z = -6; P.driving = true; P._vehicle = c; P.pos.copy(c.pos); for (let i = 0; i < 90; i++) { try { W.update(11, dt); } catch (e) { break; } }
  ok("three seconds in the bay without a word: the car is still yours", CBZ.cityCars.includes(c) && P._vehicle === c && cash === 0, CBZ.cityCars.length + " cars, $" + cash); delete lot.building.chopZone; clear(); cash = 0; }
if (!SH) { console.log("\n" + (fails + 1) + " FAILED: there is no shop here"); process.exit(1); }

head("What a car is worth (carworth.js)");
{ const K = CBZ.carWorth, b = { value: 30000, hp: 100, doors: ["FL", "FR", "RL", "RR"], bumpers: true, motor: "v6", kg: 1500 }, L = (o) => K.look(Object.assign({}, b, o)), parts = (o) => Object.assign({ doors: {}, gone: 0, cam: [0, 0, 0, 0], toe: [0, 0, 0, 0], bump: { front: 0, rear: 0 }, roof: 0 }, o);
  const own = L({ owned: true }), hot = L({}), nose = L({ owned: true, hp: 30, crash: { front: 0.5 }, P: parts({ bump: { front: 2, rear: 0 } }) });
  ok("clean, with papers: worth more whole than in pieces", own.whole > own.strip, own.whole + " whole, " + own.strip + " in parts"); ok("stolen: half that whole, and a third more in pieces than whole", hot.whole < own.whole * 0.6 && hot.strip > hot.whole * 1.3, hot.whole + " whole, " + hot.strip + " in parts");
  ok("its nose in: in pieces it is worth more, papers or not", nose.strip > nose.whole, nose.whole + " whole, " + nose.strip + " in parts");
  const door = L({ owned: true, P: parts({ doors: { FL: 3 } }) }), wheel = L({ owned: true, P: parts({ gone: 1 }) }), dead = L({ owned: true, hp: 0 }); ok("a missing door, a missing wheel and a dead engine each cost it", door.whole < own.whole && wheel.whole < own.whole && dead.whole < own.whole * 0.75 && door.parts.length === own.parts.length - 1, [door.whole, wheel.whole, dead.whole].join(" "));
  ok("burnt out it is scrap, and still not nothing", L({ hp: 0, burnt: true }).whole > 100 && L({ hp: 0, burnt: true }).strip < 2500, L({ hp: 0, burnt: true }).whole + ", " + L({ hp: 0, burnt: true }).strip); }

W.update(99.8, dt); S = SH.shops.get(lot);
head("The room");
ok("there is a lift, straight behind the roller door", !!S && Math.abs(S.bay.x) < 0.1 && S.bay.z < 0, S && f(S.bay.x) + ", " + f(S.bay.z)); if (!S) { console.log("no shop"); process.exit(1); }
{ const L = root.children[root.children.length - 1].getObjectByName("lift"), arm = L && L.children.filter((o) => o.userData.swing != null); S.bay.lift(0); L.updateMatrixWorld(true); const pad = (a) => new THREE.Vector3(0, 0.18, 0.98).applyMatrix4(a.matrixWorld), out = arm.map(pad); S.bay.lift(0, 1); L.updateMatrixWorld(true); const inn = arm.map(pad); S.bay.lift(1); L.updateMatrixWorld(true); const up = arm.map(pad);
  ok("its arms lie clear of the wheels, swing in under the sills and go up", out.every((p) => Math.abs(p.x) > 1.3) && inn.every((p) => Math.abs(p.x) < 0.95) && up.every((p, i) => Math.abs(p.y - inn[i].y - 1) < 0.01), out.map((p) => f(p.x)).join(" ") + " | " + inn.map((p) => f(p.x)).join(" ")); S.bay.lift(0); }

head("On to the lift");
{ const c = put("Bison Vista", { owned: true, player: true }); P.driving = true; P._vehicle = c; P.pos.copy(c.pos); const R = SH.rows(S, "wheel").map((r) => r.label); console.log("       " + R.join(" | "));
  ok("from the wheel he offers the lift, a price as it stands, and one in parts", /lift/.test(R[0]) && /as it stands/.test(R[1]) && /parts/.test(R[2]) && R.length <= 7, R.length + " verbs"); SH.rows(S, "wheel")[0].run(); ok("you get out, and it is not sold", !P.driving && CBZ.cityCars.includes(c));
  const w = watch(20); ok("it stands on it, straight, the posts behind its front doors", w.done && Math.abs(c.pos.x - S.bay.x) < 0.02 && Math.abs(c.heading) < 0.01 && Math.abs(c.pos.z - S.bay.z - 0.75) < 0.05, f(c.pos.x) + ", " + f(c.pos.z - S.bay.z) + ", " + f(c.heading));
  for (const [w2, x, z] of [["front", 0, c.pos.z + 2.9], ["left", 1.6, c.pos.z], ["right", -1.6, c.pos.z], ["rear", 0, c.pos.z - 2.9]]) { const r = SH.rows(S, w2).map((q) => q.label); console.log("       " + w2 + ": " + r.join(" | ")); ok("verbs at the " + w2 + ", ten at most", r.length > 0 && r.length <= 9); }
  ok("and it can be driven off again", SH.letGo(c) && !c._onLift && !c._heldBy); clear(); }

head("The doors come off");
{ cash = 0; const c = put("Bison Vista", { stolen: true }), quote = SH.sheet(c).parts.filter((p) => p.kind === "door").reduce((a, p) => a + p.pay, 0); let first = null; SH.start(S, { kind: "strip", only: (p) => p.kind === "door" }, c); tick(); ok("nothing has happened in the frame you asked", cash === 0 && !(c._parts && Object.keys(c._parts.doors).length));
  let lateral = 0; const w = watch(240, (t) => { if (first == null && cash > 0) first = t; lateral = Math.max(lateral, S.h); }); ok("four doors, about a minute and a half, on the lift", w.done && w.t > 45 && w.t < 150 && w.hi > 0.6, f(w.t, 0) + " s, up " + f(w.hi)); ok("he walked to it and carried them", w.walked > 20, f(w.walked, 0) + " m"); ok("the first money comes when the first door lies there", first > 12, f(first, 0) + " s");
  ok("he paid what he said", cash === quote, cash + " of " + quote); ok("the car has no doors", ["FL", "FR", "RL", "RR"].every((d) => c._parts.doors[d] === 3)); ok("nothing jumped", w.jump < 0.28, f(w.jump) + " m in a frame, " + w.what); ok("each came off where it was", w.from < 0.1, f(w.from));
  const L = S.floor.map((p) => { p.obj.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(p.obj); return [b.min.y, b.max.y, Math.abs((b.min.x + b.max.x) / 2 - S.bay.x)]; }); ok("they lie on the floor beside the lift, one on the other", L.length === 4 && L.every((q) => q[0] > 0.1 && q[1] < 1.4 && q[2] > 2) && Math.min(...L.map((q) => q[0])) < 0.2, L.map((q) => f(q[0]) + "-" + f(q[1])).join(" ")); ok("the car is down again", S.h === 0 && Math.abs(c.pos.y - S.bay.y) < 0.01); clear(); }

head("An engine");
{ cash = 0; const c = put("Bison Stampede", { owned: true }); let hood = 0; SH.start(S, { kind: "strip", only: (p) => p.kind === "motor" }, c); const w = watch(120, () => { if (CBZ.carHoodState(c) === "open") hood++; }), H = CBZ.engineBay.get(c, "front");
  ok("under an open hood, on the hoist, in half a minute or more", w.done && hood > 300 && w.t > 35 && w.t < 90, f(w.t, 0) + " s"); ok("nothing jumped", w.jump < 0.12, f(w.jump)); ok("the hood is shut again over nothing", CBZ.carHoodState(c) === "shut", CBZ.carHoodState(c)); ok("and it goes nowhere", CBZ.carDrive(c).power === 0 && CBZ.carDrive(c).top === 0);
  const it = S.floor[0], b = new THREE.Box3().setFromObject(it.obj); ok("the engine stands on the floor, on its sump", b.min.y > 0.1 && b.min.y < 0.2 && b.max.y - b.min.y > 0.4, f(b.min.y) + " to " + f(b.max.y)); CBZ.carHoodPose(c, 1); const H2 = CBZ.engineBay.get(c, "front"); ok("open the hood and there is a hole", !!(H2 && H2.away)); clear(); }

head("Stripped, and the shell");
{ cash = 0; const c = put("Bison Vista", { stolen: true }), L = SH.sheet(c), q = L.strip + L.shell; seen = true; SH.start(S, { kind: "strip" }, c); const w = watch(600); ok("the whole car, in minutes", w.done && w.t > 150 && w.t < 420, f(w.t / 60, 1) + " min"); ok("nothing jumped", w.jump < 0.28, f(w.jump) + " " + w.what); ok("the parts and the shell, as he said", Math.abs(cash - q) < q * 0.01, cash + " of " + q); ok("every piece of it lies there", S.floor.length === L.parts.length, S.floor.length + " of " + L.parts.length);
  P.pos.set(0, 0.14, -60); for (let i = 0; i < 60; i++) tick(); ok("the shell is his, and it does not vanish while you can see it", CBZ.cityCars.includes(c) && !c.stolen && S.floor.length > 0); seen = false; for (let i = 0; i < 60; i++) tick(); ok("looked away: it is gone, and so are the pieces he bought", !CBZ.cityCars.includes(c) && S.floor.length === 0, S.floor.length + " left"); seen = true; P.pos.set(6, 0.14, 0); clear(); }

head("Stopping him");
{ cash = 0; const c = put("Bison Vista", { owned: true }); SH.start(S, { kind: "strip" }, c); watch(60, () => S.floor.length < 1); const k = S.floor.length; SH.rows(S, "left")[0].run(); const w = watch(60); ok("he finishes what he holds and lets it down", w.done && S.floor.length <= k + 1 && S.h === 0, S.floor.length + " off"); ok("the rest of the car is there", SH.sheet(c).parts.length >= 10); clear(); }

head("Bolting something on");
{ cash = 30000; const c = put("Bison Vista", { owned: true }), row = () => SH.rows(S, "front").find((r) => /wedge/i.test(r.label)); SH.start(S, { kind: "wait" }, c); watch(20); const n0 = cash; row().run(); ok("paid when you ask", cash === n0 - 24000, n0 - cash); ok("not on the car in that frame", !(c.mods && c.mods.wedge)); let on = null; const w = watch(200, (t) => { if (on == null && c.mods && c.mods.wedge) on = t; });
  ok("on when he has carried it there", on > 10 && w.done && w.t > 35, f(on || 0, 0) + " s of " + f(w.t, 0)); ok("the front bumper came off for it and is yours", c._parts.bump.front === 2 && S.floor.some((p) => p.id === "bump:front" && p.mine)); ok("nothing jumped", w.jump < 0.3, f(w.jump) + " " + w.what);
  const it = S.floor.find((p) => p.mine), c0 = cash; SH.rows(S, it)[0].run(); ok("sell it to him where it lies", cash > c0 && !S.floor.includes(it), cash - c0);
  const off = SH.rows(S, "front").find((r) => /Take the ram wedge off/.test(r.label)); off.run(); const w2 = watch(120); const W0 = S.floor.find((p) => p.fit === "wedge"); ok("off again: it lies there, yours", !(c.mods && c.mods.wedge) && !!W0 && W0.mine && w2.jump < 0.3, W0 && W0.name + ", " + f(w2.jump));
  SH.letGo(c); c.pos.set(0, 0.14, -40); const d = put("Bison Stampede", { owned: true }); SH.start(S, { kind: "wait" }, d); watch(20); const again = SH.rows(S, "front").find((r) => /Fit your ram wedge/.test(r.label)), c1 = cash; again.run(); watch(120); ok("and on to the next car, for the work alone", !!(d.mods && d.mods.wedge) && c1 - cash === 400 && !S.floor.includes(W0), c1 - cash); clear(); }

head("Armour, plate by plate");
{ cash = 90000; const c = put("Bison Vista", { owned: true }); SH.start(S, { kind: "wait" }, c); watch(20); const r = SH.rows(S, "left").find((q) => /Plate the doors.*12 mm/.test(q.label)), n0 = cash; r.run(); const seen2 = []; let last = -1; const w = watch(400, () => { const k = Object.keys((c.mods && c.mods.plates) || {}).length; if (k !== last) { seen2.push(k); last = k; } });
  ok("eight plates, carried and fixed one after another", w.done && seen2.join(" ") === "0 1 2 3 4 5 6 7 8" && w.t > 80 && w.t < 260, f(w.t, 0) + " s"); ok("nothing jumped", w.jump < 0.3, f(w.jump) + " " + w.what); ok("paid once, by the kilo", n0 - cash > 4000 && n0 - cash < 20000, n0 - cash);
  SH.rows(S, "left").find((q) => /Take the door plates off/.test(q.label)).run(); watch(120); const it = S.floor.find((p) => p.fit === "plates-side"); ok("off again as a stack, yours", !!it && it.mine && !(c.mods.plates && c.mods.plates["door:FL"]) && !c.loadKg, it && it.name + " $" + it.pay); SH.letGo(c); c.pos.set(0, 0.14, -40); const d = put("Bison Stampede", { owned: true }); SH.start(S, { kind: "wait" }, d); watch(20); ok("cut for one body, they do not go on another", !SH.rows(S, "left").some((q) => /Fit your/.test(q.label))); SH.letGo(d); d.pos.set(9, 0.14, -40); const e = put("Bison Vista", { owned: true }); SH.start(S, { kind: "wait" }, e); watch(20); SH.rows(S, "left").find((q) => /Fit your door plates/.test(q.label)).run(); watch(120); ok("on the same model they do", Object.keys((e.mods && e.mods.plates) || {}).length === 8 && e.loadKg > 200, f(e.loadKg || 0, 0) + " kg"); clear(); }

head("Put right, and another colour");
{ cash = 90000; const c = put("Bison Vista", { owned: true }); c.vz = 14; W.crash(c, 14); for (let i = 0; i < 40; i++) W.tick(dt); c.engineHp = 40; CBZ.cityCarImpact && 0; const L = SH.sheet(c), n0 = cash; ok("a crashed car has a price to put right", L.right.cost > 500 && L.right.jobs.length > 1, L.right.cost + ", " + L.right.jobs.join(" ")); SH.start(S, { kind: "right", price: L.right.cost }, c); const w = watch(300); const A = SH.sheet(c); ok("and then it is right", w.done && w.t > 30 && A.pct > 0.99 && c.engineHp === 100 && n0 - cash === L.right.cost, f(w.t, 0) + " s, " + f(A.pct));
  const same = [0x15171a, 0xe8e8ec, 0xb02a2a, 0x1f5fb0].filter((h) => SH.cans({ color: h }).some((k) => k[1] === h)).length; ok("never the colour it has", same === 0 && SH.cans(c).length === 2); const st = c.group.userData.carStyle, body = c.group.userData.carVisual, col = SH.cans(c)[0], k0 = c.color; SH.start(S, { kind: "paint", color: col[1], price: 1200 }); tick(); ok("the paint does not change in the frame you pay", c.color === k0); const w3 = watch(120); ok("it is another colour, and the same car", w3.done && c.color === col[1] && c.group.userData.carVisual === body && c.group.userData.carStyle === st, col[0] + " in " + f(w3.t, 0) + " s"); clear(); }

head("A stolen car on the lift");
{ walls = [{ z: -10.8, gap: 2.2 }]; const cop = (x, z) => { const a = { pos: new THREE.Vector3(x, 0.14, z), dead: false, kind: "cop" }; CBZ.cityCops.push(a); return a; }; const go = (o, x, z, t) => { crimes = []; CBZ.cityCops.length = 0; const c = put("Bison Vista", o); SH.start(S, { kind: "strip" }, c); cop(x, z); watch(t); const k = crimes.filter((q) => q.instant).length, h = S.halt || !S.job; clear(); return [k, h]; };
  let r = go({ stolen: true }, 0.5, -28, 14); ok("a patrol in the street sees it through the open door", r[0] === 1 && r[1], r.join(" ")); r = go({ stolen: true }, 14, -28, 14); ok("from round the corner he sees a wall", r[0] === 0, r[0]); r = go({ owned: true }, 0.5, -28, 14); ok("your own car is nobody's business", r[0] === 0, r[0]);
  CBZ.cityCops.length = 0; crimes = []; const dear = put("Falcone Furia", { stolen: true }); ok("(it is a dear one)", dear.model.value >= 70000, dear.model.value); SH.start(S, { kind: "strip" }, dear); let told = null, came = null; watch(120, (t) => { if (told == null && says.some((s) => /tracker/.test(s))) told = t; if (came == null && crimes.some((q) => q.report)) came = t; }); ok("a dear one has a tracker: he says so, and a minute later they know where", told > 5 && came > told + 55 && came < told + 65, f(told || 0, 0) + ", " + f(came || 0, 0)); clear();
  const g2 = put("Falcone Furia", { stolen: true }); SH.start(S, { kind: "whole" }, g2); watch(60); crimes = []; for (let i = 0; i < 30 * 70; i++) tick(); ok("sold before that, nobody finds it on you", !crimes.some((q) => q.report)); clear(); walls = []; }

head("The man");
{ cash = 0; const c = put("Bison Vista", { owned: true }); SH.start(S, { kind: "strip" }, c); watch(20); const h = S.floor.length; M.hp = 60; M.alarmed = 1; tick(); ok("shot at, he drops it and is his own man", !M.controlled && !!S.job); M.alarmed = 0; for (let i = 0; i < 30 * 12; i++) tick(); ok("the work stands still while he is gone", S.floor.length === h); watch(200, () => S.floor.length < h + 1); ok("when it is quiet he goes on", S.floor.length > h); M.dead = true; const w = watch(60); ok("dead, there is no more work, and the car comes down", w.done && S.h === 0); ok("nobody to ask", SH.start(S, { kind: "right" }) === false); M = lot.building.vendor = man(); clear(); }
{ const c = put("semi", { owned: true }); ok("a semi does not go on the lift", !SH.start(S, { kind: "strip" }, c)); ok("he buys it where it stands", SH.start(S, { kind: "whole" }, c) && watch(60).done && cash > 0); clear(); }
head("The towns");
{ // the four drawn in Frontier (src/frontier/towns.js), at their own sizes; each has its own counter and its own man
  const T = [["BOAT SHED", 20, 14, 0, 1], ["DOCK ROAD AUTO", 24, 22, 0, -1], ["LLANTERA DEL SUR", 22, 20, 1, 0], ["BEND SALVAGE", 22, 20, -1, 0]].map((q, i) => { const x = 200 + i * 60, along = q[3] !== 0; return { name: q[0], kind: "chop", town: true, cx: x, cz: 40, building: { w: along ? q[2] : q[1], d: along ? q[1] : q[2], ox: x, oz: 40, wt: 0.3, FH: 4.6, floorTops: [0.14, 4.74], localDoor: { nx: q[3], nz: q[4] }, door: { nx: q[3], nz: q[4] }, clearFloorPoint: () => true, group: { parent: {}, visible: true, userData: {} }, vendorSpot: { x: x + q[3] * (q[2] / 2 - 1.6), z: 40 + q[4] * (q[2] / 2 - 1.6), face: 0 } } }; });
  CBZ.city.arena.shopLots = T; for (const L of T) { P.pos.set(L.cx, 0.14, L.cz); for (let i = 0; i < 3; i++) W.update(99.81, 0.8); const B = SH.shops.get(L), b = B && B.bay, inn = B && ((b.x - L.cx) * L.building.door.nx + (b.z - L.cz) * L.building.door.nz), lat = B && Math.abs((b.x - L.cx) * L.building.door.nz - (b.z - L.cz) * L.building.door.nx), dirs = B && Math.cos(b.yaw - Math.atan2(L.building.door.nx, L.building.door.nz));
    ok(L.name + ": a lift in line with its door, nose in, and room beside it", !!B && inn < 0 && lat < 0.05 && dirs > 0.999 && b.spots.every((s) => Math.abs(s.x - L.cx) < L.building.w / 2 - 1 && Math.abs(s.z - L.cz) < L.building.d / 2 - 1), B ? f(inn) + " from the middle" : "no bay"); }
  P.pos.set(6, 0.14, 0); for (let i = 0; i < 3; i++) W.update(99.81, 0.8); }

console.log("\n" + (fails ? fails + " of " + n + " FAILED" : "OK " + n + " checks: the shop does its work")); process.exit(fails ? 1 : 0);
