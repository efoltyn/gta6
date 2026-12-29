/* tools/lib/hunt-world.mjs — a small world for orders, arrests and hunts, in
   plain Node: the real systems/brain.js (eyes), aitactics.js, city/restrain.js,
   custody.js, orders.js, manhunt.js and (hunted: true) hunted.js; walls that
   block sight and legs, a nav grid round them, a light that can be turned down.
   A man in a rage walks at the man he rages at and shoots him when the line is
   clear, as in city/peds.js. Used by manhunt-check.mjs and hunted-check.mjs. */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const FILES = ["src/city/known.js", "src/city/hunted.js", "src/systems/brain.js", "src/systems/aitactics.js", "src/city/restrain.js", "src/city/custody.js", "src/systems/command.js", "src/city/orders.js", "src/city/manhunt.js"];
const SRC = {};
for (const f of FILES) { const p = path.join(ROOT, f); if (existsSync(p)) SRC[f] = readFileSync(p, "utf8"); }

class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }
export const hyp = (a, b) => Math.hypot((a.pos || a).x - (b.pos || b).x, (a.pos || a).z - (b.pos || b).z);

// walls are segments [x0, z0, x1, z1]
function cross(ax, az, bx, bz, w) {
  const d = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const a = d(ax, az, bx, bz, w[0], w[1]), b = d(ax, az, bx, bz, w[2], w[3]), c = d(w[0], w[1], w[2], w[3], ax, az), e = d(w[0], w[1], w[2], w[3], bx, bz);
  return a * b < 0 && c * e < 0;
}
// the one question before a trigger, out of the real city/peds.js (as tools/lane-check.mjs reads it)
function laneOf(CBZ) {
  const src = readFileSync(path.join(ROOT, "src/city/peds.js"), "utf8"), fn = (n) => { const a = src.indexOf("\n  function " + n + "("); if (a < 0) throw new Error("peds.js has no " + n); return src.slice(a, src.indexOf("\n  }\n", a) + 5); };
  const sb = vm.createContext({ CBZ, Math, rng: () => 0.5 }); vm.runInContext([fn("stateMan"), fn("sameSide"), fn("mateInLane"), fn("crossfire"), "this.f = mateInLane; this.x = crossfire;"].join("\n"), sb);
  // (every round here that CAN find somebody does: rng 0)
  return { lane: sb.f, stray: (a, t) => { let got = null; sb.rng = () => 0; sb.hurtActor = (_, p) => { got = got || p; }; sb.x(a, t, true); return got; } };
}
export function world(o) {
  o = o || {};
  const walls = o.walls || [];
  const W = { bus: {}, upd: [], said: [], acts: [], kills: [], left: [], clock: 0, light: 1, emits: [], loyal: o.loyal, day: o.day };
  const hit = (ax, az, bx, bz) => walls.some((w) => cross(ax, az, bx, bz, w));
  W.hit = hit;
  const P = W.P = { pos: new V3(0, 0, 0), dead: false, driving: false, _vehicle: null, isPlayer: true };
  const peds = W.peds = [];
  const root = { add() {}, remove() {} };
  const mkPed = W.mkPed = (name, x, z, extra) => {
    const pos = new V3(x, 0, z);
    const p = Object.assign({ name, pos, target: new V3(x, 0, z), group: { position: pos, rotation: { y: 0 }, parent: root, visible: true }, char: {}, dead: false, gender: "m",
      hp: 100, maxHp: 100, armed: false, weapon: null, job: "", state: "idle", rage: null, speed: 0, ko: 0, fear: 0, controlled: false, cash: 0 }, extra || {});
    peds.push(p);
    return p;
  };
  const legs = (p, x, z, spd, dt, stop) => {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    if (d <= (stop || 0.3)) { p.speed = 0; return d; }
    const s = Math.min(spd * dt, d), nx = p.pos.x + dx / d * s, nz = p.pos.z + dz / d * s;
    p.group.rotation.y = Math.atan2(dx, dz);
    if (!hit(p.pos.x, p.pos.z, nx, nz)) { p.pos.x = nx; p.pos.z = nz; p.speed = spd; } else p.speed = 0;
    return d;
  };
  const CBZ = W.CBZ = {
    game: { mode: "city" }, economyMode: () => true, player: P, CONFIG: {}, city: { playerActor: P },
    onUpdate: (ord, fn) => { W.upd.push({ o: ord, fn }); W.upd.sort((a, b) => a.o - b.o); },
    interactions: { register() {}, registerZone() {}, registerSource() {}, describe() {}, refresh() {} },
    cityPeds: peds, cityCops: [], cityCars: [],
    // (systems/speech.js: a voice carries 14 m unless it is raised; past that nobody hears it and it says so)
    citySay: (p, line) => { if (W.ears && p && p.pos && hyp(p, P) > 14) return false; W.said.push({ t: W.clock, by: p && p.name, line }); return true; },
    campaignUI: { state: () => ({ dialogue: W.dlg || null }), say: (who, text, list, meta) => { if (W.dlg) W.cut = (W.cut || 0) + 1; const d = W.dlg = { who, text, meta, choices: list, t: W.clock, fns: [] }; (W.asked = W.asked || []).push(d); return { then: (f) => { d.fns.push(f); } }; }, clearDialogue: () => { W.dlg = null; } },
    speech: { say: (p, line, q) => { if (W.ears && p && p.pos && hyp(p, P) > ((q && q.ear) || 14)) return false; W.said.push({ t: W.clock, by: p && p.name, line }); return true; }, phone: (line) => { W.said.push({ t: W.clock, by: "phone", line }); return true; } },
    worldDay: () => W.day || 3, nightTrack: () => 0.5 + 0.5 * W.light,
    presidentMeet: { memory: () => (W.memory = W.memory || o.memory || {}) },
    presidency: { seat: () => ({ id: "republic", kind: "country" }), emit: (k, d) => { W.emits.push({ k, d, t: W.clock }); (W.bus[k] || []).forEach((f) => f(d)); }, on: (k, f) => { (W.bus[k] = W.bus[k] || []).push(f); } },
    protection: { get: (id) => (id === "off_republic" ? { id, memberPedRefs: W.detail } : null), release(p) { p._mo = null; }, moveToward: (p, x, z, spd, dt) => { p.state = "walk"; legs(p, x, z, spd, dt, 0.3); } },
    politics: { act: (verb, a) => { W.acts.push({ t: W.clock, verb, target: a.target, by: a.by, witnesses: a.witnesses, quiet: a.quiet }); return { ok: true }; }, event: (k, x) => { (W.events = W.events || []).push(x); }, instLoyalty: W.loyal == null ? undefined : () => W.loyal },
    npcTransitionSafe: () => false,
    leave: { go: (b, q) => { W.left.push({ b, tag: q && q.tag }); return {}; }, unseen: () => false },
    cityKillPed: (p) => { if (!p.dead) { p.dead = true; p.hp = 0; W.kills.push({ p, t: W.clock }); } },
    cityUnpostNpc: () => false,
    clearLineOfFire: (ax, ay, az, bx, by, bz) => !hit(ax, az, bx, bz),
  };
  // systems/navgrid.js in effect: round the ends of the walls
  const nodes = []; for (const w of walls) for (const [x, z] of [[w[0], w[1]], [w[2], w[3]]]) for (const [a, b] of [[1.5, 1.5], [1.5, -1.5], [-1.5, 1.5], [-1.5, -1.5]]) nodes.push({ x: x + a, z: z + b });
  CBZ.navGrid = { ready: () => true, inWindow: () => true, standable: (x, z) => !(o.solid || []).some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3]), lineBlocked: (ax, az, bx, bz) => hit(ax, az, bx, bz),
    plan: (s, g) => { const N = nodes.concat([g]), best = new Map([[s, { d: 0, p: null }]]), done = new Set(); for (;;) { let u = null, bd = 1e9; for (const [k, v] of best) if (!done.has(k) && v.d < bd) { bd = v.d; u = k; } if (!u) return null; if (u === g) break; done.add(u); for (const n of N) if (!done.has(n) && !hit(u.x, u.z, n.x, n.z)) { const d = bd + Math.hypot(n.x - u.x, n.z - u.z), o = best.get(n); if (!o || d < o.d) best.set(n, { d, p: u }); } } const out = []; for (let k = g; k; k = best.get(k).p) out.unshift({ x: k.x, z: k.z }); return out; } };
  W.detail = [
    mkPed("Agent Cole", 2, 1, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 }),
    mkPed("Agent Ruiz", 3, -1, { job: "secret service", _protUnit: "off_republic", armed: true, weapon: "Pistol", ammo: 30 }),
  ];
  const sb = { window: null, CBZ, THREE: { Raycaster: class { set() {} intersectObjects() { return []; } }, Vector3: V3 }, console, Math, Object, Array, Set, Map, WeakMap, WeakSet, Float32Array, Int32Array, Uint8Array, JSON, isFinite, Number, String, Date, Infinity, NaN, parseInt, parseFloat, performance: { now: () => W.clock * 1000 }, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };
  sb.window = sb;
  vm.createContext(sb);
  // (as in index.html: presidency.js is parsed long after all of these)
  const late = CBZ.presidency; CBZ.presidency = undefined;
  for (const f of FILES) if (SRC[f] && !(f.endsWith("command.js") && !o.command) && !(f.endsWith("hunted.js") && !o.hunted) && !(f.endsWith("known.js") && !o.known)) vm.runInContext(SRC[f], sb, { filename: f });
  if (CBZ.brain && CBZ.brain.perception) CBZ.brain.perception.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz), "city"), CBZ.brain.perception.setOcclusion((ax, ay, az, bx, by, bz) => hit(ax, az, bx, bz));
  CBZ.presidency = late;
  if (CBZ.brain && CBZ.brain.perception) CBZ.brain.perception.setLight(() => W.light);
  const DT = 1 / 30, LANE = o.lane === false ? null : laneOf(CBZ);
  W.guns = o.guns !== false;                     // (false: they never fire, so a chase can be watched)
  W.step = (n) => { for (let i = 0; i < (n || 1); i++) {
    W.clock += DT;
    CBZ.now = W.clock * 1000;
    for (const u of W.upd) u.fn(DT);
    if (W.each) W.each(DT);
    // peds.js in effect: a rage walks at its man, and shoots down a clear line
    for (const p of peds) {
      if (p.dead) continue;
      if (p.rage && !p.rage.dead) {
        const t = p.rage; p.state = "fight";
        const clear = !hit(p.pos.x, p.pos.z, t.pos.x, t.pos.z);
        if (!clear || hyp(p, t) > 14) legs(p, t.pos.x, t.pos.z, 4.6, DT, 1);
        p._aim = clear && hyp(p, t) < 25 ? (p._aim || 0) + DT : 0;
        if (p.attackCD > 0) p.attackCD -= DT;
        /* NOT THROUGH HIS OWN PEOPLE (city/peds.js cityInLane: its real lines, read out
           of the file below): he does not fire, and steps off the line */
        if (W.guns && LANE && p._aim > 0.3) {
          const d = hyp(p, t), side = LANE.lane(p, t, d);
          if (side) { p.attackCD = 0.2; const nx = (t.pos.x - p.pos.x) / (d || 1), nz = (t.pos.z - p.pos.z) / (d || 1), s = -side * 2 * DT, x = p.pos.x + nz * s, z = p.pos.z - nx * s; if (!hit(p.pos.x, p.pos.z, x, z)) { p.pos.x = x; p.pos.z = z; } }
        }
        // (count: nobody dies, every round is written down; crossfire: the real one of
        // peds.js, and every round that can find somebody does)
        if (W.guns && !(p.attackCD > 0) && p._aim > (o.count ? 0.5 : 1.2)) {
          const got = o.crossfire && LANE ? LANE.stray(p, t) : null;
          if (o.count) { p._aim = 0; (W.rounds = W.rounds || []).push({ t: W.clock, by: p.name, at: t.name, hands: !!t.surrender, stray: got ? got.name : null }); }
          else CBZ.cityKillPed(got || t);
        }
      } else if (p.state === "flee" && !p.restraint) legs(p, p.target.x, p.target.z, p.flee || 4.6, DT, 0.5);
    }
  } };
  W.secs = (s) => W.step(Math.round(s * 30));
  W.until = (fn, maxS) => { for (let i = 0; i < Math.round((maxS || 60) * 30); i++) { if (fn()) return true; W.step(1); } return !!fn(); };
  // he walks a path, whatever is said to him
  W.walks = (p, pts, spd) => { let i = 0; const was = W.each; W.each = (dt) => { if (was) was(dt); if (p.dead || i >= pts.length) return; if (legs(p, pts[i][0], pts[i][1], spd, dt, 0.4) <= 0.5) i++; }; };
  W.answer = (id) => { const d = W.dlg; W.dlg = null; if (d) d.fns.forEach((f) => f(id)); return !!d; };
  W.order = (verb, t) => CBZ.cityOrders2.order({ by: "president", verb, target: t });
  return W;
}
