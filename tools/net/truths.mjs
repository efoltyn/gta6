/* tools/net/truths.mjs: what truth.mjs asks. help: small words every question has in the page.
   A does it, B has it done to him; what a truth returns is said behind its ok. */
export const help = `
  const C = CBZ, P = C.player, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, ms = 5000) => { const t = performance.now(); let r; while (!(r = f()) && performance.now() - t < ms) await wait(50); return r; };
  const him = () => C.netRemoteActor([...C.net.players.keys()][0]);
  const chest = (R) => { const v = new THREE.Vector3(), h = R.char && R.char.head; if (h && !R.fly && (R._npcAttached || R.group.visible)) { R.group.updateWorldMatrix(true, true); h.getWorldPosition(v); v.y -= R._npcAttached ? 0 : 0.4; return v; } return v.set(R.at.x, R.at.y + 1, R.at.z); };
  const heal = () => { P.hp = C.PLAYER_MAX_HP || 200; };
  // rounds at him from d metres off, going round him until one meets him
  const shoot = (R, o = {}) => { const met = [], c = o.at ? new THREE.Vector3(...o.at) : chest(R); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, d = o.d || 5, e = c.clone().add(new THREE.Vector3(Math.sin(a) * d, o.up ?? 0.3, Math.cos(a) * d)), v = c.clone().sub(e); const r = C.fpsTraceShot(o.gun || "ak47", e.x, e.y, e.z, v.x, v.y, v.z); met.push(r && r.kind + "@" + r.dist.toFixed(1)); if (r && (r.actor || r.kind === "aircraft")) break; } return met; };
  const put = (x, y, z) => { if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); P.pos.set(x, y, z); P.vy = 0; if (P.vel) P.vel.set?.(0, 0, 0); P.grounded = true; };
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
  await W.ask(A, `P.dead && C.cityRespawn?.(); put(V[0], V[1], V[2]); heal();`, s);
  await W.ask(B, `P.dead && C.cityRespawn?.(); put(V[0] + ${gap}, V[1], V[2]); heal();`, s);
  await W.wait(700);
  return s;
}
// A shoots B, and B is hurt by it
async function hurts(W, A, B, o = {}) {
  await W.ask(B, "heal()"); const before = await W.ask(B, "P.hp");
  const met = await W.ask(A, `const R = him(); if (!R || !R.at) return "not there"; return shoot(R, V);`, o);
  const after = await W.until(B, `P.hp < V && P.hp`, 2500, before) || await W.ask(B, "P.hp");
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
  } finally { await W.ask(B, "try { C.seatExit?.(); } catch (e) {} if (P._aircraft) C.cityPlayerAircraftExit?.(); if (P.driving) C.cityExitVehicle(); P._onLift = null; await wait(300);"); }
} });
const car = (name) => `const c = C.citySpawnOwnedCar(P.pos.x, P.pos.z, ${JSON.stringify(name || "")}); if (!C.cityEnterVehicle(c, { instant: true })) return false; await wait(1500);`;
export const truths = [
  shotAt("on foot", ""),
  shotAt("at the wheel", car()),
  shotAt("as passenger", car() + ` C.citySeatShift({ to: "passenger", quiet: true }); await wait(1200); return C.carPlayerSeat(c).id !== "driver";`),
  shotAt("on a motorcycle", car("Street Bike")),
  shotAt("in a helicopter", `const c = C.airParkFlyable({ x: P.pos.x, y: P.pos.y, z: P.pos.z }); C.airBoard(c); await until(() => P._aircraft); if (!P._aircraft) return false; window.__fly = setInterval(() => { c.pos.y = Math.max(c.pos.y, V0 + 40); }, 10); const V0 = c.pos.y; await wait(1500); clearInterval(window.__fly);`, { d: 25, up: 1, air: 1 }),
  shotAt("on a boat", `const w = C.city.arena, at = await SEA(); put(at[0], at[1] + 1, at[2]); const c = C.citySpawnOwnedCar(at[0], at[2], "Speedboat"); if (!C.cityEnterVehicle(c, { instant: true })) return false; await wait(1500); return { gone: [at[0] + 12, at[1] + 0.5, at[2]] };`),
  shotAt("swimming", `const at = await SEA(); put(at[0], at[1] + 0.5, at[2]); await until(() => P._swim, 4000); if (!P._swim) return false; await wait(600); return { gone: [at[0] + 8, at[1] + 1, at[2]] };`),
  shotAt("on a roof", `const l = ROOF(); const y = l.building.gy + 0; put(l.cx, (C.surfaceTopAt(l.cx, l.cz, 400, 0) || 30) + 0.1, l.cz); await wait(900); return { gone: [l.cx + 40, ground(l.cx + 40, l.cz) + 0.1, l.cz] };`),
  shotAt("on the ski lift", `const l = C.mercyLift; if (!l) return false; put(l.baseX, ground(l.baseX, l.baseZ) + 0.1, l.baseZ); await wait(500); window.__ride = setInterval(() => { const f = 0.5; P._onLift = l; P.pos.set(l.baseX + (l.topX - l.baseX) * f, l.cableAt(f) - 1.6, l.baseZ + (l.topZ - l.baseZ) * f); P.vy = 0; P.grounded = true; }, 5); await wait(1200); setTimeout(() => clearInterval(window.__ride), 9000); return { gone: [l.baseX + (l.topX - l.baseX) * .5 + 12, ground(l.baseX + (l.topX - l.baseX) * .5 + 12, l.baseZ + (l.topZ - l.baseZ) * .5) + .1, l.baseZ + (l.topZ - l.baseZ) * .5] };`),
];

export async function run(W, want) {
  const out = [];
  for (const T of truths) {
    if (want && !want.some((w) => T.name.startsWith(w))) continue;
    for (const swap of T.both === false ? [false] : [false, true]) {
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
