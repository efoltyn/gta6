/* One bank job in the whole game, from the door to the car: the real city
   (tools/lib/page-node.mjs), the real branch, its own staff, two of your own,
   and nothing done but what a key or a card does. A gun is levelled over the
   counter, the drawer comes out, somebody opens the vault, three of you load
   it, and it goes into the car by hand. Every dollar is counted at the end.
     node tools/test-bank-job.mjs [--film dir] [--phone] [-v] [--until window|demand|drawer|vault|load]  */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { bootCity } from "./lib/page-node.mjs";
import { shoot } from "./lib/soft-shot.mjs";

const A = process.argv.slice(2), has = (f) => A.includes(f), arg = (f) => { const i = A.indexOf(f); return i < 0 ? null : A[i + 1]; };
const FILM = arg("--film"), UNTIL = arg("--until"), loud = has("-v");
if (FILM) fs.mkdirSync(FILM, { recursive: true });
const W = await bootCity({ search: "?mode=city&slice=38,-723,60&sliceView=70&seed=90210" + (has("--phone") ? "&device=phone" : ""), hz: 30 });
const C = W.CBZ, P = C.player, G = C.game;
let t = 0;
const log = (...a) => { if (loud) console.log(t.toFixed(1).padStart(6), ...a.map((v) => (typeof v === "string" ? v : JSON.stringify(v)))); };
if (C.CONFIG) C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
await W.settle(0.2); if (C.setMode) C.setMode("city"); if (G.state !== "playing") C.startRun();
for (let i = 0; i < 400 && G.state !== "playing"; i++) await W.settle(0.05);
assert.equal(G.state, "playing", "the city runs");
await W.settle(2);
log("playing", W.wall(), "ms, errors", W.errors.length);

/* ---- the hands of whoever plays it ---- */
const r1 = (v) => Math.round(v * 10) / 10, hyp = Math.hypot;
const go = (sec, each) => { const n = Math.round(sec * 30); for (let i = 0; i < n; i++) { C.hitstop = 0; if (each && each(i / 30) === false) return false; W.frame(1 / 30); t += 1 / 30; if (P.hp < 60) P.hp = 60; } return true; };
const yawTo = (x, z) => Math.atan2(-(x - P.pos.x), -(z - P.pos.z));
const turn = (x, z, pitch) => { C.cam.yaw = yawTo(x, z); if (pitch != null) C.cam.pitch = pitch; };
function walk(x, z, near) {
  let still = 0, lx = P.pos.x, lz = P.pos.z, ok = false;
  go(12, () => {
    if (hyp(x - P.pos.x, z - P.pos.z) < (near || 0.3)) { ok = true; return false; }
    turn(x, z); C.keys.w = true;
    still = hyp(P.pos.x - lx, P.pos.z - lz) < 0.006 ? still + 1 : 0; lx = P.pos.x; lz = P.pos.z;
    return still < 25;
  });
  C.keys.w = false;
  return ok;
}
function goTo(x, z, near) {
  const L = C.navGrid.plan({ x: P.pos.x, z: P.pos.z }, { x, z }) || [];
  let ok = true;
  for (const q of L) if (hyp(q.x - x, q.z - z) > (near || 0.3)) ok = walk(q.x, q.z, 0.35) && ok;
  ok = walk(x, z, near); go(0.2);
  log("walks to", [r1(x), r1(z)], ok ? "there" : "stopped at", ok ? "" : [r1(P.pos.x), r1(P.pos.z)]);
  return ok;
}
const rows = (o, kinds) => { const L = []; for (const k of kinds) { try { L.push(...C.interactions.listOf({ t: o, d: 1.0, layers: [k], kind: k })); } catch (e) {} } return L; };
function press(o, kinds, id) {
  const L = rows(o, kinds), r = L.find((q) => q.opt.id === id);
  log(r ? "presses " + id : "NOT OFFERED: " + id + ", only " + L.map((q) => q.opt.id).join(" "));
  if (r) r.opt.onSelect(o);
  return !!r;
}
let shots = 0;
function see(name, o) {                                  // what the camera behind him sees
  if (!FILM) return;
  const c = C.camera, d = new W.THREE.Vector3(); c.getWorldDirection(d);
  const eye = o && o.eye || [c.position.x, c.position.y, c.position.z], at = o && o.at || [eye[0] + d.x * 4, eye[1] + d.y * 4, eye[2] + d.z * 4];
  shoot({ THREE: W.THREE, CBZ: C }, { eye, at, fov: (o && o.fov) || c.fov || 60, w: 800, h: 450, far: 60, inside: true, file: path.join(FILM, String(shots++).padStart(2, "0") + "-" + name + ".png") });
}
const during = (sec, name, at, each) => { let k = 0; go(sec, (s) => { if (each) each(s); if (k < at.length && s >= at[k]) { see(name + k); k++; } }); };

/* ---- the place ---- */
const V = C.cityVaults().find((v) => v.lot.building.name === "Meridian Trust"), B = V.lot.building, D = B.door, ix = D.nx || 0, iz = D.nz || 0;      // (n: into the building)
const holds = (o) => C.cityTill.holds(V.lot, o || {}).amount;
P.pos.set(D.x - ix * 90, 0.2, D.z - iz * 90); go(3);
P.pos.set(D.x - ix * 5, C.floorAt(D.x - ix * 5, D.z - iz * 5) + 0.05, D.z - iz * 5); go(4);
const staff = C.cityPeds.filter((p) => p && !p.dead && p._vaultStaff === V.id);
log("staff", staff.map((p) => [p.name, p.job, r1(p.pos.x), r1(p.pos.z)]));
assert.ok(staff.some((p) => /teller/.test(p.job)) && staff.some((p) => /manager/.test(p.job)), "the branch is manned");
const men = [];
for (const p of C.cityPeds.filter((p) => p && !p.dead && p.kind === "civilian" && !p.child && !p.vendor && !p.gang && !p._venueStaff && !p.staffPost && !p._deskAnchor && !p.vehicle && !p.inCar && p.char && p.gender !== "f").sort((a, b) => hyp(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - hyp(b.pos.x - P.pos.x, b.pos.z - P.pos.z))) {
  if (men.length >= 2) break;
  if (C.cityRecruit(p)) men.push(p);
}
assert.equal(men.length, 2, "two of yours");
men.forEach((m, i) => { m.pos.set(P.pos.x - ix * 0.6 - iz * (i ? 1.4 : -1.4), P.pos.y, P.pos.z - iz * 0.6 + ix * (i ? 1.4 : -1.4)); m.group.position.copy(m.pos); m.armed = true; m.weapon = "Pistol"; });
const car = C.cityAddParkedCar(D.x - ix * 7.5 - iz * 3, D.z - iz * 7.5 + ix * 3, Math.atan2(-iz, ix), { modelName: arg("--car") || "Bison Vista" });
car.owned = true; go(1);
log("men", men.map((m) => [m.name, r1(m.pos.x), r1(m.pos.z)]), "car", [r1(car.pos.x), r1(car.pos.z)], C.carTrunk.of(car) && C.carTrunk.of(car).kind);
const money0 = holds({ point: "vault" }), wallet0 = G.cash || 0;
const T = staff.filter((p) => /teller/.test(p.job)).sort((a, b) => Math.abs(a.pos.z - D.z) - Math.abs(b.pos.z - D.z))[0];
const dr = C.cityBankDrawers().filter((d) => d.lot === V.lot).sort((a, b) => hyp(a.drawerPos.x - T.pos.x, a.drawerPos.z - T.pos.z) - hyp(b.drawerPos.x - T.pos.x, b.drawerPos.z - T.pos.z))[0];
const drawer0 = C.cityTill.holds(dr, {}).amount;
const count = () => { const L = C.cashBags.list(), bags = L.reduce((n, b) => n + b.amount, 0); return { bags, hands: C.moneyWork.held(), wallet: Math.round((G.cash || 0) - wallet0), vault: holds({ point: "vault" }), drawer: C.cityTill.holds(dr, {}).amount }; };
const whole = (why) => { const c = count(), s = c.bags + c.hands + c.wallet + c.vault + c.drawer; assert.equal(s, money0 + drawer0, why + ": every dollar " + JSON.stringify(c)); return c; };
log("vault $" + money0, "drawer $" + drawer0);
see("street", { eye: [D.x - ix * 11 + iz * 2, 3, D.z - iz * 11 - ix * 2], at: [D.x, 1.2, D.z] });

/* ---- in, and up to the window ---- */
walk(D.x - ix * 1.4, D.z - iz * 1.4); walk(D.x + ix * 2.4, D.z + iz * 2.4);
const side = { x: dr.drawerPos.x - dr.drawerPos.outX * 1.15, z: dr.drawerPos.z - dr.drawerPos.outZ * 1.15 };
goTo(side.x, side.z, 0.35); turn(T.pos.x, T.pos.z, 0.16); go(0.4); see("window");
assert.ok(hyp(P.pos.x - side.x, P.pos.z - side.z) < 0.7, "he gets to the window");
const done = (s) => { if (UNTIL === s) { log(whole(s)); console.log("as far as the " + s); process.exit(0); } };
done("window");

/* ---- the gun ---- */
const room = () => C.cityPeds.filter((p) => p && !p.dead && !men.includes(p) && Math.abs(p.pos.x - V.lot.cx) < B.w / 2 && Math.abs(p.pos.z - V.lot.cz) < B.d / 2 && Math.abs((p.pos.y || 0) - P.pos.y) < 2);
const how = (p) => { const h = C.heldRoom && C.heldRoom.of && C.heldRoom.of(p); return p.surrender ? "hands up" : h ? h.how || "held" : p.state; };
C.unlockWeapon("sidearm", { select: true }); G.cityHolstered = false; C.playerHolster(false);
const aim = () => { turn(T.pos.x, T.pos.z); C.fpsSetAim(true); };
during(2.6, "gun", [0.35, 0.9, 1.6, 2.4], aim);
log("gun", C.playerArmed(), "ads", C.isADS(), "| room", room().map((p) => p.name + ": " + how(p)).join(", "));
assert.ok(T.surrender || how(T) !== T.state, "the teller has her hands up");
done("demand");

/* ---- the drawer ---- */
assert.ok(press(T, ["ped:civ"], "keep-drawer"), "she can be told to empty it");
during(5.4, "drawer", [0.5, 1.2, 2.0, 3.0, 4.2, 5.2], aim);
const pile = C.cashBags.list().find((b) => b.style === "loose" && hyp(b.x - side.x, b.z - side.z) < 1.8);
log("on the counter", pile && [pile.amount, r1(pile.x), r1(pile.z)], whole("the drawer"));
assert.ok(pile && C.cityTill.holds(dr, {}).amount === 0, "it is on the counter");
C.fpsSetAim(false); G.cityHolstered = true; C.playerHolster(true);
C.cashBags.pickup(pile); during(2.4, "sweep", [0.5, 1.1, 1.8]);
log("and off it", whole("the counter"));
done("drawer");
log("card", C.interactions.rowsFor().map((q) => q.id));
process.exit(0);
