/* tools/net/truths.mjs: what truth.mjs asks. help: small words every question has in the page.
   A does it, B has it done to him; what a truth returns is said behind its ok. */
export const help = `
  const C = CBZ, P = C.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 5000) => { const t = performance.now(); let r; while (!(r = f()) && performance.now() - t < ms) await wait(50); return r; };
  const him = () => C.netRemoteActor([...C.net.players.keys()][0]);
  const chest = (R) => { const v = new THREE.Vector3(), h = R.char && R.char.head; if (h && !R.fly && (R._npcAttached || R.group.visible)) { R.group.updateWorldMatrix(true, true); h.getWorldPosition(v); v.y -= R._npcAttached ? 0 : 0.4; return v; } return v.set(R.at.x, R.at.y + 1, R.at.z); };
  const heal = () => { C.vitals.reset(P); if (C.city.playerActor && C.city.playerActor !== P) C.vitals.reset(C.city.playerActor); P.hp = 200; };
  // rounds at him from d metres off, going round him until one meets him
  const shoot = (R, o = {}) => { let him_ = 0; const say = C.net.sendEv; C.net.sendEv = function (m) { if (m.e === "pvp" || m.e === "airhit") him_++; return say.apply(this, arguments); }; const met = [], c = o.at ? new THREE.Vector3(...o.at) : chest(R); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, d = o.d || 5, e = c.clone().add(new THREE.Vector3(Math.sin(a) * d, o.up ?? 0.3, Math.cos(a) * d)), v = c.clone().sub(e); const r = C.fpsTraceShot(o.gun || "ak47", e.x, e.y, e.z, v.x, v.y, v.z); met.push(r && r.kind + "@" + r.dist.toFixed(1)); if (him_) break; } C.net.sendEv = say; return met; };
  const put = (x, y, z) => { if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); P.pos.set(x, y, z); P.vy = 0; if (P.vel) P.vel.set?.(0, 0, 0); P.grounded = true; };
  const up = () => until(() => P.dead ? (C.cityRespawnNow(), false) : !(C.game.invuln > 0), 12000);
  const ground = (x, z) => C.floorAt(x, z) || 0;
  // deep water, as near as there is any; a house of some storeys he can stand on
  const SEA = async () => { if (window.__sea) return window.__sea; const A = C.city.arena; for (let r = 100; r < 6000; r += 60) for (let a = 0; a < 6.28; a += 0.2) { const x = A.center.x + Math.cos(a) * r, z = A.center.z + Math.sin(a) * r, w = (x, z) => C.cityWaterAt(x, z) && C.citySeaBedDepthAt(x, z) > 3; if (w(x, z) && w(x + 40, z) && w(x - 40, z) && w(x, z + 40) && w(x, z - 40)) return window.__sea = [x, 0, z]; } return null; };
  const ROOF = (n = 0) => C.city.arena.lots.filter((l) => l.building && l.building.h > 9 && l.building.h < 40 && !l.demolished && !l.building._tornDown)[n];
`;
const must = (x, why) => { if (!x) throw new Error(why); return x; };

/* a road with nothing on it, near the middle of the town: the same for both */
async function street(W) {
  return W.spot || (W.spot = await W.ask(W.host, `const A = C.city.arena; let best = null, bd = 1e9; for (const r of A.roads) { const x = r.x ?? (r.x0 + r.x1) / 2, z = r.z ?? (r.z0 + r.z1) / 2; if (!Number.isFinite(x + z)) continue; const d = Math.hypot(x - A.center.x, z - A.center.z); if (d < bd) { bd = d; best = [x, ground(x, z), z]; } } return best;`));
}
// both on the street, healthy, five metres apart
async function meet(W, A, B, gap = 6) {
  const s = await street(W);
  await W.ask(A, `await up(); C.cityWantedReset?.(); put(V[0], V[1], V[2]); heal();`, s);       // (what was shot here before is forgiven, or he is in prison before the next question)
  await W.ask(B, `await up(); C.cityWantedReset?.(); put(V[0] + ${gap}, V[1], V[2]); heal();`, s);
  await W.wait(700);
  return s;
}
// A shoots B, and B is hurt by it
async function hurts(W, A, B, o = {}) {
  const hp = o.air ? "C.cityPlayerAircraftHp()" : "P.hp";
  await W.ask(B, "heal()"); let before = await W.ask(B, hp); before = before && before.hp != null ? before.hp : before;
  const met = await W.ask(A, `const R = him(); if (!R || !R.at) return "not there"; return shoot(R, V);`, o);
  const after = await W.until(B, `const q = ${hp}, h = q && q.hp != null ? q.hp : q; return h < V && h`, 2500, before) || before;
  must(after < before, "not hurt: the rounds met " + JSON.stringify(met));
  return before + " to " + Math.round(after) + " hp";
}
// B sits or stands somewhere (js, which may say where from A shall shoot), and A shoots him there
const shotAt = (name, js, o = {}) => ({ name: "shot " + name, run: async (W, A, B) => {
  await meet(W, A, B, 14);
  const at = js ? await W.ask(B, js + ";") : null;
  try {
    must(at !== false, "he could not get there");
    if (at && at.gone) { await W.ask(A, "put(V[0], V[1], V[2])", at.gone); await W.wait(1500); }
    return await hurts(W, A, B, o);
  } finally { await W.ask(B, "try { C.seatExit?.(); } catch (e) {} if (P._aircraft) C.cityPlayerAircraftExit?.(); if (P.driving) C.cityExitVehicle(); P._onLift = null; await until(() => !P.driving && !P._aircraft); await wait(1500);"); }
} });
// how many of the people the guest sees round him move in 2.5 s, and of how many
async function moving(W, B) {
  return W.ask(B, `const L = () => { const m = new Map(); for (const q of [...(C.cityPeds || []), ...C.netPuppetList([])]) if (q.group && !q.dead && Math.hypot(q.group.position.x - P.pos.x, q.group.position.z - P.pos.z) < 160) m.set(q, [q.group.position.x, q.group.position.z]); return m; }; const a = L(); await wait(2500); let n = 0; for (const [q, p] of a) if (Math.hypot(q.group.position.x - p[0], q.group.position.z - p[1]) > 0.3) n++; return [n, a.size]`);
}
// both in one room, and each sees the other within a step of where he is
async function together(W, A, B, ms) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    try {
      const [a, b] = await Promise.all([A, B].map((P) => W.ask(P, "const R = him(); return { me: [P.pos.x, P.pos.z], him: R && R.at && !R.loading ? [R.at.x, R.at.z] : null, on: C.net.active, s: C.game.state }")));
      if (a.on && b.on && a.him && b.him && Math.hypot(a.me[0] - b.him[0], a.me[1] - b.him[1]) < 3 && Math.hypot(b.me[0] - a.him[0], b.me[1] - a.him[1]) < 3) return true;
    } catch (e) {} await W.wait(500);
  }
  return false;
}
const car = (name) => `const c = C.citySpawnOwnedCar(P.pos.x, P.pos.z, ${JSON.stringify(name || "")}); if (!C.cityEnterVehicle(c, { instant: true })) return false; await wait(1500);`;
export const truths = [
  shotAt("on foot", ""),
  shotAt("at the wheel", car()),
  shotAt("as passenger", car() + ` C.citySeatShift({ to: "passenger", quiet: true }); await wait(1200); return C.carPlayerSeat(c).id !== "driver";`),
  shotAt("on a motorcycle", car("Street Bike")),
  shotAt("in a helicopter", `const c = C.airParkFlyable({ x: P.pos.x, y: P.pos.y, z: P.pos.z }); C.airBoard(c); await until(() => P._aircraft); if (!P._aircraft) return false; await wait(1500);`, { d: 12, up: 1, air: 1 }),
  shotAt("on a boat", `const w = C.city.arena, at = await SEA(); put(at[0], at[1] + 1, at[2]); const c = C.citySpawnOwnedCar(at[0], at[2], "Speedboat"); if (!C.cityEnterVehicle(c, { instant: true })) return false; await wait(1500); return { gone: [at[0] + 12, at[1] + 0.5, at[2]] };`),
  shotAt("swimming", `const at = await SEA(); put(at[0], at[1] + 0.5, at[2]); await until(() => P._swim, 4000); if (!P._swim) return false; await wait(600); return { gone: [at[0] + 8, at[1] + 1, at[2]] };`, { d: 4, up: 1.8 }),
  shotAt("on a roof", `const l = ROOF(); const y = l.building.gy + 0; put(l.cx, (C.surfaceTopAt(l.cx, l.cz, 400, 0) || 30) + 0.1, l.cz); await wait(900); return { gone: [l.cx + 40, ground(l.cx + 40, l.cz) + 0.1, l.cz] };`),
  shotAt("on the ski lift", `const F = C.frontier; if (F && F.skiHills) { let i = 0; while (i < F.places.length && !F.layoutOf(i)?.def?.ski) i++; if (i === F.places.length) return false; const L = F.liftLine(i); put(L.a[0] + 3, F.height(L.a[0] + 3, L.a[1]) + .1, L.a[1]); const H = await until(() => F.skiHills.find((q) => q.i === i && q.A === C.city.arena), 20000); if (!H) return false; put(H.base[0], F.height(...H.base) + .1, H.base[1]); await wait(400); C.game.cash = Math.max(C.game.cash, 50); F.liftBoard(H); if (!await until(() => F.lift.state === "ride", 14000)) return false; await wait(4000); return { gone: [P.pos.x + 9, F.height(P.pos.x + 9, P.pos.z) + .1, P.pos.z] }; } const l = C.mercyLift; if (!l) return false; put(l.baseX, ground(l.baseX, l.baseZ) + 0.1, l.baseZ); await wait(500); window.__ride = setInterval(() => { const f = 0.5; P._onLift = l; P.pos.set(l.baseX + (l.topX - l.baseX) * f, l.cableAt(f) - 1.6, l.baseZ + (l.topZ - l.baseZ) * f); P.vy = 0; P.grounded = true; }, 5); await wait(1200); setTimeout(() => clearInterval(window.__ride), 9000); return { gone: [l.baseX + (l.topX - l.baseX) * .5 + 12, ground(l.baseX + (l.topX - l.baseX) * .5 + 12, l.baseZ + (l.topZ - l.baseZ) * .5) + .1, l.baseZ + (l.topZ - l.baseZ) * .5] };`),
  { name: "one chairlift", both: false, max: 100, run: async (W, A, B) => {
    const t = async (P) => { const q = await W.ask(P, "return [Date.now(), C.ropeTime()]"); return q[1] - q[0] / 1000; };
    let off = 9; for (let i = 0; i < 20 && Math.abs(off) > 0.25; i++) { off = await t(A) - await t(B); await W.wait(300); } must(Math.abs(off) <= 0.25, "the chairs are " + off.toFixed(2) + " s apart"); return "the same to " + Math.abs(off * 5.6).toFixed(2) + " m of cable";
  } },
  { name: "shot car", max: 100, run: async (W, A, B) => {
    await meet(W, A, B, 14); must(await W.ask(B, car("Bison Stampede") + " return true"), "he could not get in"); await W.wait(1200);
    // from beside it, in the car's own terms: where the round starts, where it goes
    const at = (from, to) => W.ask(A, `const c = him()._carProxy; if (!c) return "no car"; c.group.updateWorldMatrix(true, true); const m = c.group.matrixWorld, a = new THREE.Vector3(...V[0]).applyMatrix4(m), b = new THREE.Vector3(...V[1]).applyMatrix4(m).sub(a); let hurt = 0; const say = C.net.sendEv; C.net.sendEv = function (q) { if (q.e === "pvp") hurt++; return say.apply(this, arguments); }; const r = C.fpsTraceShot("ak47", a.x, a.y, a.z, b.x, b.y, b.z); C.net.sendEv = say; return [r && r.kind, r && +r.dist.toFixed(1), hurt]`, [from, to]);
    const MINE = `const c = P._vehicle; `, HIS = `const c = him()._carProxy; `, tell = `if (!c) return null; const S = C.carGlass.state(c) || {}; return { hp: Math.ceil(c.engineHp ?? 100), flats: c._flats | 0, glass: Object.keys(S).sort().join(), fire: !!c._onFire, dead: !!c.dead }`;
    const agree = async (f, why) => { let a, b; for (let i = 0; i < 30; i++) { [b, a] = await Promise.all([W.ask(B, MINE + tell), W.ask(A, HIS + tell)]); if (a && b && f(b) && JSON.stringify(a) === JSON.stringify(b)) return b; await W.wait(100); } throw new Error(why + ": his " + JSON.stringify(b) + ", seen " + JSON.stringify(a)); };
    const D = await W.ask(A, `const d = him()._carProxy.dims; return [d.width, d.height, d.length, d.wheelbase || 2.7]`), hp = await W.ask(B, "heal(); return P.hp"), met = [];
    met.push(await at([2.2, 0.8, 0], [0, 0.6, 0])); const body = await agree((q) => q.hp < 100, "the door, met " + met); const hp2 = await W.ask(B, "P.hp"); must(hp2 >= hp && !met[0][2], "the door did not cover him: " + hp + " to " + hp2);
    met.push(await at([2.2, 0.35, D[3] / 2], [0, 0.35, D[3] / 2])); const tyre = await agree((q) => q.flats, "the tyre, met " + met + ", the car at " + await W.ask(B, "const c = P._vehicle; return c && [c.group.position.x, c.group.position.y, c.group.position.z, c.v].map((q) => +q.toFixed(2))"));
    met.push(await at([0, D[1] * 0.8, -D[2] / 2 - 1.2], [0, D[1] * 0.8, 0])); const glass = await agree((q) => q.glass, "the rear window, met " + met);
    // (it burns for some two seconds and goes up: each page watches for itself)
    const watch = (P, js) => W.ask(P, `const t0 = performance.now(); let f = 0, x = 0, c = null; while (performance.now() - t0 < 25000 && !x) { ${js} if (c && c._onFire && !f) f = 1; if (c && (c.dead || c._husk)) x = 1; if (window.__blew && f) x = 1; await wait(30); } return [f, x]`);
    for (const P of [A, B]) await W.ask(P, `window.__blew = 0; if (!C._heard) { C._heard = 1; const d = C.detonate; C.detonate = function (x, y, z, k) { if (/car/.test(k)) window.__blew = 1; return d.apply(this, arguments); }; } return 1`);
    const eyes = Promise.all([watch(A, "c = him()._carProxy || c;"), watch(B, "c = P._vehicle || c;")]);
    for (let i = 0; i < 18; i++) { const r = await at([0.3, 0.8, D[2] / 2 + 1.2], [0.3, 0.7, 0]); if (r === "no car" || await W.ask(B, "return !P._vehicle || !!P._vehicle._onFire")) break; await W.wait(120); }
    const [a, b] = await eyes; must(b[0] && b[1], "his own never burnt: " + b); must(a[0] && a[1], "the other did not see it: " + a);
    await W.ask(B, "if (P.driving) C.cityExitVehicle(); return 1"); await W.wait(2500);
    return `door ${body.hp} hp, he is whole; flats ${tyre.flats}; glass ${glass.glass}; burnt and blew up on both`;
  } },
  { name: "shot inside a house the other never loaded", run: async (W, A, B) => {
    await meet(W, A, B); const at = await W.ask(B, `const s = [P.pos.x, P.pos.z], L = C.city.arena.lots.filter((l) => l.building && l.building.w > 9 && l.building.d > 9 && !l.demolished && !l.building._tornDown && Math.hypot(l.cx - s[0], l.cz - s[1]) > 300); const l = L[${W.houses = (W.houses || 0) + 1} * 3 % L.length], b = l.building; put(b.ox, (b.gy || 0) + 0.25, b.oz); await wait(3000); put(b.ox, (b.gy || 0) + 0.25, b.oz); await wait(300); return [P.pos.x, P.pos.y, P.pos.z]`);
    // the other is there in one step and fires at once: nothing of that house stands on his page yet
    await W.ask(A, "put(V[0] + 1.5, V[1], V[2] + 1.5); return 1", at); return await hurts(W, A, B, { d: 1.2 });
  } },
  { name: "both shoot in one instant", both: false, run: async (W, A, B) => {
    await meet(W, A, B); const go = `heal(); P.hp = 12; await wait(400); const R = him(); return shoot(R, { d: 4 });`;
    await Promise.all([W.ask(A, go), W.ask(B, go)]);
    // (a round that would kill puts him on the floor first, at one hp and bleeding: systems/vitals.js)
    const dead = await Promise.all([A, B].map((P) => W.until(P, "P.dead || P.hp <= 1", 4000)));
    const sees = await Promise.all([A, B].map((P) => W.until(P, "him().dead || him().hp <= 1", 4000)));
    must(dead[0] && dead[1], "fell: " + dead); must(sees[0] && sees[1], "seen to fall: " + sees); return "both fell, and each saw it";
  } },
  { name: "death and coming back", run: async (W, A, B) => {
    await meet(W, A, B); await W.ask(B, `C.cityHurtPlayer(9999, P.pos.x + 3, P.pos.z, "crushed", false); return 1`); must(await W.until(B, "P.dead", 3000), "he lives");
    must(await W.until(A, "him().dead", 4000), "not seen to fall"); await W.wait(1500);
    must(await W.until(B, "P.dead ? (C.cityRespawnNow(), false) : true", 15000), "does not come back");
    const p = await W.ask(B, "[P.pos.x, P.pos.z, P.hp]");
    must(await W.until(A, "!him().dead && Math.hypot(him().at.x - V[0], him().at.z - V[1]) < 4", 6000, p), "the other does not see him where he woke");
    return "woke " + Math.round(p[2]) + " hp, seen there";
  } },
  { name: "arrest, prison and back", max: 150, run: async (W, A, B) => {
    await meet(W, A, B); await W.ask(B, `C.game.cityWorld || C.cityWorldCommit?.(); C.cityBust({ bigLabel: "BUSTED" }); return 1`);
    must(await W.until(B, "C.game.busted || C.cityArrestActive?.()", 4000), "not taken");
    must(await W.until(B, `C.game.mode === "escape" && C.game.state === "playing"`, 60000), "never in a cell"); await W.wait(9000);
    const st = await W.ask(A, `C.game.state + " " + C.game.mode`), k = await moving(W, A); must(st === "playing city" && k[0] >= 3, "the other: " + st + ", " + k[0] + " of " + k[1] + " people round him moved");
    must(await W.ask(A, "!him() || him().loading || him().group?.visible === false"), "he still stands in the street");
    await W.ask(B, `C.cityJailRelease("served"); return 1`); must(await W.until(B, `C.game.mode === "city" && C.game.state === "playing" && !C.cardUp`, 60000), "not let out");
    must(await together(W, A, B, 60000), "they do not find each other again"); return `the town went on (${k[0]}/${k[1]} moved), and he came back into it`;
  } },
  { name: "one seat", both: false, run: async (W, A, B) => {
    const s = await meet(W, A, B, 3); await W.ask(A, `const c = window.__one = C.cityMakeCar(V[0] + 1.5, V[2] + 1.5, 0, false, C.cityEcon.carByName("Bison Stampede"), 0, 0xff2200); c.ai = false; c.v = 0; return 1`, s);
    must(await W.until(A, "window.__one.nid", 4000), "no such car");
    const nid = await W.ask(A, "window.__one.nid");
    must(await W.until(B, `(C.cityCars.some((c) => c._netNid === V) || !!C.net.carLook(V))`, 6000, nid), "the guest never got the car"); await W.wait(600);
    const take = `const c = C.cityCars.find((c) => c.nid === V || c._netNid === V); if (c) return !!C.cityEnterVehicle(c, { instant: true }); dispatchEvent(new KeyboardEvent("keydown", { key: "f", code: "KeyF" })); return "asked"`;
    const t = await Promise.all([W.ask(A, take, nid), W.ask(B, take, nid)]); await W.wait(3500);
    const in_ = await Promise.all([A, B].map((P) => W.ask(P, "!!P.driving"))), see = await Promise.all([A, B].map((P) => W.ask(P, "!!him().driving")));
    await Promise.all([A, B].map((P) => W.ask(P, "if (P.driving) C.cityExitVehicle(); return 1")));
    must(in_[0] !== in_[1], "at the wheel: " + in_ + " (" + t + ")"); must(see[0] === in_[1] && see[1] === in_[0], "each sees: " + see); return (in_[0] ? "the host" : "the guest") + " has it, both agree";
  } },
  { name: "one gun", both: false, run: async (W, A, B) => {
    const s = await meet(W, A, B, 10);
    for (const P of [A, B]) await W.ask(P, `const i = C.cityGunIdOf("SMG"); if (C.hasWeapon(i)) C.lockWeapon(i); return 1`);
    await W.ask(A, `C.cityDropWeapon(V[0] + 5, V[2], "SMG", 7); return 1`, s); await W.wait(1500);
    await Promise.all([A, B].map((P, i) => W.ask(P, `put(V[0] + 5 + ${i ? 0.6 : -0.6}, V[1], V[2]); await wait(2500); return 1`, s)));
    const got = await Promise.all([A, B].map((P) => W.ask(P, `C.hasWeapon(C.cityGunIdOf("SMG"))`)));
    must(got[0] !== got[1], "has it: " + got); return (got[0] ? "the host" : "the guest") + " has it";
  } },
  { name: "one shop's loot", both: false, run: async (W, A, B) => {
    const key = "1.0,2.0,3.0,ring"; // two hands to one piece, then to one drawer
    const r = await Promise.all([A, B].map((P) => W.ask(P, `const a = C.net.goods.reach("jewel", V); await wait(700); return a && C.net.goods.got("jewel", V)`, key)));
    must(r[0] !== r[1], "one ring, got: " + r);
    const lot = await W.ask(A, `const l = C.city.arena.lots.find((l) => l.building && C.cityTill.holds(l, { point: "register" }).amount > 40); return l && [l.cx, l.cz]`); must(lot, "no till with money");
    const L = "const l = C.city.arena.lots.find((l) => l.cx === V[0] && l.cz === V[1]);";
    const had = await W.ask(B, L + `return C.cityTill.holds(l, { point: "register" }).amount`, lot);
    const took = await W.ask(A, L + `return C.cityTill.take(l, { point: "register", frac: 1, by: "player", rob: true }).taken`, lot); await W.wait(500);
    const left = await W.ask(B, L + `return C.cityTill.holds(l, { point: "register" }).amount`, lot);
    must(took > 0 && left < 5, `he took $${took}; the other's drawer had $${had} and still has $${left}`); return `one ring; $${took} out of the till for both`;
  } },
  { name: "broken where the other cannot see", run: async (W, A, B) => {
    await meet(W, A, B); const at = await W.ask(A, `const l = ROOF(${W.broke = (W.broke || 1) + 1}), b = l.building; return [l.cx, l.cz, b.w, b.d, b.ox, b.oz]`);
    await W.ask(B, "put(V[0] + 900, ground(V[0] + 900, V[1]) + .1, V[1]); return 1", at);
    await W.ask(A, "const z = V[1] + V[3] / 2 + 7; put(V[0], ground(V[0], z) + .1, z); return 1", at); await W.wait(2500);
    const count = `const g = C.cityGlassRecs.filter((q) => Math.hypot(q.x - V[0], q.z - V[1]) < 30), l = C.city.arena.lots.find((l) => l.cx === V[0] && l.cz === V[1]); return { panes: g.filter((q) => q.shattered).map((q) => [q.x, q.y, q.z].map((v) => v.toFixed(1)).join()).sort(), all: g.length, blows: C.net.houseBlows().filter((q) => Math.abs(q[0] - V[4]) < .6 && Math.abs(q[1] - V[5]) < .6).map((q) => String(q[9])).sort(), down: !!(l.demolished || l.building._tornDown), doors: C.cityDoorsGet().filter((d) => d._broken && Math.hypot(d.wx - V[0], d.wz - V[1]) < 30).length }`;
    await W.ask(A, `const g = C.cityGlassRecs.filter((q) => Math.hypot(q.x - V[0], q.z - V[1]) < 30).slice(0, 5); for (const q of g) C.cityBreakPane(q, null); await wait(300);
      const s = C.structure.lotAt ? null : null; C.detonate(V[4], 1.6, V[5] + V[3] / 2 + .1, "rpg", { byPlayer: true, dirz: -1 }); return g.length`, at);
    await W.wait(3500); let a = await W.ask(A, count, at);
    await W.ask(B, "const z = V[1] + V[3] / 2 + 9; put(V[0] + 4, ground(V[0] + 4, z) + .1, z); return 1", at);
    let b; for (let i = 0; i < 20; i++) { await W.wait(500); b = await W.ask(B, count, at); if (a.panes.every((q) => b.panes.includes(q)) && a.blows.join() === b.blows.join()) break; a = await W.ask(A, count, at); }
    const miss = a.panes.filter((q) => !b.panes.includes(q)).length;
    must(a.panes.length && a.blows.length, "nothing broke"); must(!miss && b.blows.join() === a.blows.join() && b.down === a.down && b.doors === a.doors, `panes ${a.panes.length}, ${miss} still whole for the other; cuts ${a.blows}/${b.blows} (shot by, number), down ${a.down}/${b.down}, doors ${a.doors}/${b.doors}`);
    return `${a.panes.length} panes, ${a.blows.length} cut, ${a.doors} doors the same for both`;
  } },
  { name: "police and crowds far from the host", both: false, max: 130, run: async (W, A, B) => {
    const s = await meet(W, A, B); const far = await W.ask(B, `const A = C.city.arena; let best = null, bd = 0; for (const r of A.roads) { const x = r.x ?? (r.x0 + r.x1) / 2, z = r.z ?? (r.z0 + r.z1) / 2, d = Math.hypot(x - V[0], z - V[2]); if (Number.isFinite(d) && d > bd && d < 700 && A.lots.filter((l) => l.building && Math.hypot(l.cx - x, l.cz - z) < 90).length >= 6) { bd = d; best = [x, ground(x, z) + .1, z]; } } put(...best); return best`, s);
    const near = `let n = 0; for (const q of [...(C.cityPeds || []), ...C.netPuppetList([])]) if (q.pos && !q.dead && Math.hypot(q.pos.x - V[0], q.pos.z - V[2]) < 180) n++; return n`;
    await W.ask(B, `C.cityCrime(400, { x: P.pos.x, z: P.pos.z, type: "murder", seen: true }); return 1`);
    let crowd = 0, cops = 0, d = 0;
    for (let i = 0; i < 90 && !(cops && crowd >= 3); i++) {
      await W.wait(1000); await W.ask(B, "C.game.wanted = Math.max(C.game.wanted, 3); C.game.heat = Math.max(C.game.heat, 700); heal(); return 1");
      crowd = Math.max(crowd, await W.ask(A, near, far));
      [cops, d] = await W.ask(A, `let n = 0, b = 1e9; for (const q of [...C.cityCops, ...C.cityCars.filter((k) => k._unitResp)]) if (!q.dead && q.pos) { const d = Math.hypot(q.pos.x - V[0], q.pos.z - V[2]); if (d < b) b = d; if (d < 60) n++; } return [n, Math.round(b)]`, far);
    }
    await W.ask(B, "C.cityWantedReset?.(); return 1"); must(crowd >= 3 && cops, crowd + " people near him, " + cops + " police, the nearest " + d + " m off"); return crowd + " people, " + cops + " police round him";
  } },
  { name: "the host opens pause, settings, the map", both: false, run: async (W, A, B) => {
    await meet(W, A, B, 10); const out = [];
    for (const [n, on, off] of [["pause", `C.setState("paused")`, `C.setState("playing")`], ["map", "C.fullMap.toggle()", "C.fullMap.toggle()"], ["settings", `C.setState("paused"); document.querySelector("#settingsBtn, [data-settings], #pauseSettings")?.click()`, `document.querySelector("#settingsClose, #settingsPanel .close")?.click(); C.setState("playing")`]]) {
      await W.ask(A, on + "; return 1"); await W.wait(400); const k = await moving(W, B); const g = await W.ask(A, "C.game.state"); await W.ask(A, off + "; return 1"); await W.wait(300);
      must(k[0] >= 3, n + ": of " + k[1] + " people round him " + k[0] + " moved, the host is " + g); out.push(n + " " + k[0] + "/" + k[1]);
    } return "moved round the guest: " + out.join(", ");
  } },
  { name: "the host hides the tab", both: false, run: async (W, A, B) => {
    await meet(W, A, B, 10); await W.ask(A, `window.__raf = requestAnimationFrame; window.requestAnimationFrame = () => 0; Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); return 1`);
    let k; try { await W.wait(1000); k = await moving(W, B); } finally { await W.ask(A, `window.requestAnimationFrame = window.__raf; delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); return 1`); }
    must(k[0] >= 3, "of " + k[1] + " people round him " + k[0] + " moved"); return k[0] + "/" + k[1] + " moved with the tab hidden and no frame drawn";
  } },
  { name: "the host locks his phone", both: false, max: 120, run: async (W, A, B) => {
    await meet(W, A, B, 10); const cdp = await A.x.newCDPSession(A.p);
    await W.ask(A, `Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); return 1`); await W.wait(400);
    await cdp.send("Emulation.setScriptExecutionDisabled", { value: false }).catch(() => {}); await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
    let k, at; try { await W.wait(9000); k = await moving(W, B); at = await W.ask(B, "[C.game.state, P.pos.x, P.pos.z, !!P.dead]"); } finally { await cdp.send("Page.setWebLifecycleState", { state: "active" }); await W.ask(A, `delete document.hidden; document.dispatchEvent(new Event("visibilitychange")); return 1`); }
    must(at[0] === "playing" && k[0] >= 3, "the guest is " + at[0] + ", " + k + " people moved round him");
    must(await together(W, A, B, 45000), "they do not find each other again"); return k[0] + "/" + k[1] + " moved while it was locked, then both in one room again";
  } },
  { name: "20 s of dead line", max: 120, run: async (W, A, B) => {
    await meet(W, A, B, 10); await W.ask(B, "window.__cut = 1; return 1"); await W.wait(20000);
    const st = await Promise.all([A, B].map((P) => W.ask(P, "C.game.state"))); await W.ask(B, "window.__cut = 0; return 1");
    must(st[0] === "playing" && st[1] === "playing", "while it was dead: " + st); await W.ask(B, "put(P.pos.x + 5, P.pos.y, P.pos.z); return 1"); must(await together(W, A, B, 40000), "they do not find each other again");
    return "both played on, and met again; " + await hurts(W, A, B);
  } },
  { name: "a crash and back", max: 200, run: async (W, A, B) => {
    await meet(W, A, B, 10); const was = await W.ask(B, `C.cityEcon.add?.("Diamond Ring", 1); C.game.cash = 4321; await wait(7000); return [P.pos.x, P.pos.z, C.game.cash]`);
    await W.R.crash(B); await W.wait(2000); const st = await W.ask(A, "[C.game.state, !!P.dead]"); must(st[0] === "playing", "the other is " + st[0]);
    await W.R.ready(B.p); await W.R.playing(B); must(await together(W, A, B, 60000), "they do not find each other again");
    const now = await W.ask(B, "[P.pos.x, P.pos.z, C.game.cash]"), n = await Promise.all([A, B].map((P) => W.ask(P, "C.net.players.size - (C.net.players.has(C.net.id) ? 1 : 0)")));
    must(Math.hypot(now[0] - was[0], now[1] - was[1]) < 15, "he was at " + was + " and is at " + now); must(now[2] === was[2], "money " + was[2] + " and now " + now[2]); must(n[0] === 1 && n[1] === 1, "others in the room, each: " + n);
    return "same place, same money, one of each";
  } },
  { name: "a third joins in a fight", both: false, max: 200, run: async (W, A, B) => {
    await meet(W, A, B, 10); if (!W.third) W.third = await W.R.open("Cid", W.device); const C3 = W.third;
    const fight = setInterval(() => { W.ask(A, "heal(); shoot(him(), { d: 4 }); return 1").catch(() => {}); }, 700);
    try { const r = await W.R.join(C3, { url: "room:" + W.code }); must(/^ok/.test(r), r); await W.R.playing(C3); await W.ask(B, "heal(); return 1");
      const see = await W.until(C3, "C.net.players.size - (C.net.players.has(C.net.id) ? 1 : 0) === 2 && [...C.net.players.keys()].filter((k) => k !== C.net.id).every((k) => C.netRemoteActor(k)?.at)", 15000); must(see, "he does not see both");
      const a = await Promise.all([A, B].map((P) => W.until(P, "C.net.players.size - (C.net.players.has(C.net.id) ? 1 : 0) === 2", 8000))); must(a[0] && a[1], "seen by: " + a); return "three, each sees the other two";
    } finally { clearInterval(fight); await C3.b.close().catch(() => {}); W.third = null; await W.until(A, "C.net.players.size - (C.net.players.has(C.net.id) ? 1 : 0) < 2", 20000); }
  } },
  { name: "armory", both: false, max: 100, run: async (W, A, B) => {
    await meet(W, A, B, 6);
    for (const P of [A, B]) await W.ask(P, `const r = C.presidency.site().rect; put((r.minX + r.maxX) / 2 + ${P === A ? 0 : 5}, 0.3, r.maxZ - 14); C.whArmoury.want(120); return 1`);
    for (const P of [A, B]) must(await W.until(P, "C.whArmoury.state().built", 40000), P.name + " has no armory");
    // one of the crowd, with nothing, before both of them; then a rifle and a vest off the wall on the host's machine
    const nid = await W.until(A, `if (!window.__arm) { const p = window.__arm = C.cityMakePed(P.pos.x + 3, P.pos.z + 2, Math.random, { allowVisibleSpawn: true, armed: false }); C.cityPeds.includes(p) || C.cityPeds.push(p); p.controlled = true; } return window.__arm.nid`, 8000); must(nid, "he never got a number");
    const his = `const p = C.netPuppetByNid(V); return p && { gun: p.weapon, hand: p.armed && p._weaponProp && p._weaponProp.visible ? p._weaponProp.userData.weaponId || "something" : null, kit: p.kit || [], worn: (p.kitForm && p.kitForm._armorMeshes || []).length }`;
    must(await W.until(B, his, 10000, nid), "the guest never saw him"); await W.wait(1500);
    const took = await W.ask(A, `const p = window.__arm, M = C.whArmoury, a = M.state().slots.find((s) => s.kit && !s.gone).id, g = M.claim(p, false); if (!g || !M.loot(g, p)) return "no gun"; await wait(1500); const k = M.claim(p, true); if (!k || !M.loot(k, p)) return "no vest"; return [g.id, k.id, p.weapon, k.kit]`);
    must(Array.isArray(took), took); const ok = await W.until(B, his.replace("return p &&", "const q = p &&") + `; return q && q.gun && q.hand && q.worn ? q : null`, 8000, nid); must(ok, "seen: " + JSON.stringify(await W.ask(B, his, nid)) + ", took " + took);
    must(ok.gun === took[2] && ok.kit.includes(took[3]), "he took " + took + ", seen " + JSON.stringify(ok));
    must(await W.until(B, "C.whArmoury.state().slots.filter((s) => V.includes(s.id)).every((s) => s.gone)", 4000, took), "they still hang on the guest's wall");
    // and held the same: where the gun is, from his feet, on both pages
    await W.wait(1500); const held = (who) => `const p = ${who}, w = p && p._weaponProp; if (!w) return null; p.group.updateWorldMatrix(true, true); const g = w.getWorldPosition(new THREE.Vector3()); p.group.worldToLocal(g); return [g.x, g.y, g.z]`;
    const h = [await W.ask(A, held("window.__arm")), await W.ask(B, held("C.netPuppetByNid(V)"), nid)], off = h[0] && h[1] ? Math.hypot(...h[0].map((v, i) => v - h[1][i])) : 9;
    must(off < 0.2, "the gun is " + off.toFixed(2) + " m from where the host has it: " + JSON.stringify(h));
    return "a " + ok.gun + " and a " + took[3] + ", off both walls, on him for both, the gun in the same place to " + Math.round(off * 100) + " cm";
  } },
];

export async function run(W, want) {
  const out = [];
  for (const T of truths) {
    if (want && !want.some((w) => T.name.startsWith(w))) continue;
    for (const swap of T.both === false ? [false] : [false, true]) {
      // (a prison or a crash hands the room on: whoever holds it now is the host)
      const holds = await Promise.all([W.host, W.guest].map((P) => W.ask(P, "C.net.isHost()").catch(() => null)));
      if (holds[1] === true && holds[0] !== true) [W.host, W.guest] = [W.guest, W.host];
      const A = swap ? W.guest : W.host, B = swap ? W.host : W.guest, t = Date.now(), max = T.max || 60;
      const who = T.both === false ? "" : swap ? " (guest to host)" : " (host to guest)";
      let r, ok = true;
      try { r = await Promise.race([T.run(W, A, B), new Promise((_, no) => setTimeout(() => no(new Error("no answer in " + max + " s")), max * 1000))]); }
      catch (e) { ok = false; r = String(e.message || e).split("\n")[0].slice(0, 400); }
      const s = (ok ? "ok      " : "FAILED  ") + T.name + who + (r ? ": " + (typeof r === "string" ? r : JSON.stringify(r)) : "") + "  [" + ((Date.now() - t) / 1000).toFixed(1) + " s]";
      out.push({ ok, s }); console.log(s);
    }
  }
  return out;
}
