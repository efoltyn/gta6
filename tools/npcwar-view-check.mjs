/* tools/npcwar-view-check.mjs — WHAT HE SEES OF HIMSELF, in plain Node.
   The real man, his kit and his real rifle, drawn by a small software renderer
   through the ride's own eye (camera/ride.js rideLens, its own numbers), in every
   pose the battle can put him in. A ride filmed on 2026-12-22 had the sight on
   the side of the gun and his own sleeve over half the picture for seven seconds;
   the check it had passed asked only whether some of the rifle was in shot.
     cover   % of the picture that is his own body and gun (limit 25)
     up      degrees between the sight's up and the lens's up (limit 20)
     body    % that is his body without the hands and forearms (limit 6)
     near    how close his gun or body comes to the lens inside the picture (cm)
     node tools/npcwar-view-check.mjs [--png <dir>] [--only prone]     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const verbose = process.argv.includes("--verbose");
// a seeded Math.random: bodies are built with random variety, and a check
// that measures them must say the same thing twice (GHC_SEED to vary it)
let seed = (+process.env.GHC_SEED || 20260928) >>> 0;
const M = Object.create(Math);
M.random = function () {
  seed = (seed + 0x6D2B79F5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ctx = vm.createContext({ console, Math: M, performance, setTimeout });
ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument();
ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const hooks = { always: [], update: [] };
ctx.CBZ = { CONFIG: {}, onAlways(o, f) { hooks.always.push([o, f]); }, onUpdate(o, f) { hooks.update.push([o, f]); }, on() {} };
const APPEAR = ["sidearm", "shotgun", "carbine", "smg", "taser", "bazooka", "glauncher", "ak47", "revolver", "deagle", "uzi", "sniper", "lmg", "shank"];
for (const f of ["src/vendor/three.r187.js", "src/world/materials.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js",
  "src/entities/gait.js", "src/entities/soldier.js", "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", ...APPEAR.map((n) => `src/weapons/appearances/${n}.js`),
  "src/systems/actorweapons.js", "src/systems/holsterprops.js", "src/systems/gunhands.js"]) {
  vm.runInContext(read(f), ctx, { filename: f });
}
// the city's armour kit (a plate carrier on the chest the arms must clear)
{
  const nA = hooks.always.length, nU = hooks.update.length;       // (the dressers only: their game loops stay out)
  for (const f of ["src/city/clothes.js", "src/city/outfits.js", "src/city/armor.js"]) {
    try { vm.runInContext(read(f), ctx, { filename: f }); } catch (e) { console.log("  note: " + f + " did not load (" + e.message + ")"); }
  }
  hooks.always.length = nA; hooks.update.length = nU;
}

const { THREE: T, CBZ } = ctx; CBZ.game = { mode: "battle", state: "playing" }; CBZ.now = 0;
const tk = read("src/battle/tick.js"), i0 = tk.indexOf("const PH = {"), src = tk.slice(i0, tk.indexOf("/* FROM ONE POSE INTO ANOTHER"));
const proneHold = new Function("THREE", "HOST", "CBZ", src + "; return proneHold;")(T, { groundAt: () => 0 }, CBZ);

import { writeFileSync, mkdirSync } from "node:fs"; import zlib from "node:zlib";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const PNG = arg("png", ""), ONLY = arg("only", ""), W = PNG ? 480 : 128, H = PNG ? 270 : 72, NEAR = 0.12;
if (PNG) mkdirSync(PNG, { recursive: true });
const V = (x, y, z) => new T.Vector3(x, y, z), fails = [], rows = [];
/* the ride's lens for a man facing +z: camera/ride.js, by its own functions */
const rd = read("src/battle/camera/ride.js"), i1 = rd.indexOf("/* THE LENS IN HIS HEAD"), i2 = rd.indexOf("/* END OF THE LENS */");
const LENS = i1 > 0 && i2 > i1 ? new Function("THREE", "CBZ", rd.slice(i1, i2) + "; return { rideHold, rideLens, rideBody };")(T, CBZ) : null;
function lens(a, look, ads) {
  const wide = Math.max(46, Math.min(66, 2 * Math.atan(0.86 / (16 / 9)) * 57.3)), o = {};
  const L = { yaw: look.yaw || 0, pitch: look.pitch || 0, fov: (wide - ads * 16) / 57.3, gun: false };
  if (LENS) { LENS.rideBody(a, true); if (LENS.rideHold(a, L.yaw, L.pitch) && LENS.rideLens(a, L.yaw, L.pitch, ads, o)) { L.gun = true; Object.assign(L, o); return L; } }
  const e = a.char.head.matrixWorld.elements, l = Math.hypot(e[8], e[9], e[10]) || 1;
  return Object.assign(L, { x: e[12] + e[8] / l * 0.1, y: e[13] + e[9] / l * 0.1 + 0.03, z: e[14] + e[10] / l * 0.1 });
}
function shoot(a, prop, L, file) {
  const g = a.group, cy = Math.cos(L.yaw), sy = Math.sin(L.yaw), cp = Math.cos(L.pitch), sp = Math.sin(L.pitch);
  const F = V(sy * cp, sp, cy * cp), R = V(-cy, 0, sy), U = new T.Vector3().crossVectors(R, F).multiplyScalar(1); if (U.y < 0) U.negate();
  const f = (H / 2) / Math.tan(L.fov / 2), Z = new Float32Array(W * H).fill(1e9), K = new Uint8Array(W * H), S = PNG ? new Uint8Array(W * H) : null, v = V(0, 0, 0);
  let near = 9;
  const kindOf = (o) => { for (let u = o; u && u !== g; u = u.parent) { if (u === prop) return 1; } const P = a.char.parts, J = a.char.low || {}; for (let u = o; u && u !== g; u = u.parent) { if (u === J.ra || u === J.la) return 2; if (u === P.ra || u === P.la) return 3; } return 4; };
  g.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; for (let u = o; u; u = u.parent) if (u.visible === false) return; if (!(o.layers.mask & 1)) return;
    const k = kindOf(o), P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, C = [];
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); v.x -= L.x; v.y -= L.y; v.z -= L.z; C.push([v.dot(R), v.dot(U), v.dot(F)]); }
    for (let i = 0; i + 2 < n; i += 3) {
      let T3 = [C[I ? I.getX(i) : i], C[I ? I.getX(i + 1) : i + 1], C[I ? I.getX(i + 2) : i + 2]];
      const out = []; for (let j = 0; j < 3; j++) { const p0 = T3[j], p1 = T3[(j + 1) % 3]; if (p0[2] >= NEAR) out.push(p0); if ((p0[2] >= NEAR) !== (p1[2] >= NEAR)) { const t = (NEAR - p0[2]) / (p1[2] - p0[2]); out.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, NEAR]); } }
      const nx = (T3[1][1] - T3[0][1]) * (T3[2][2] - T3[0][2]) - (T3[1][2] - T3[0][2]) * (T3[2][1] - T3[0][1]), ny = (T3[1][2] - T3[0][2]) * (T3[2][0] - T3[0][0]) - (T3[1][0] - T3[0][0]) * (T3[2][2] - T3[0][2]), nz = (T3[1][0] - T3[0][0]) * (T3[2][1] - T3[0][1]) - (T3[1][1] - T3[0][1]) * (T3[2][0] - T3[0][0]), nl = Math.hypot(nx, ny, nz) || 1, sh = 70 + 150 * Math.abs(0.5 * ny - 0.6 * nz + 0.4 * nx) / nl;
      for (let j = 1; j + 1 < out.length; j++) {
        const q = [out[0], out[j], out[j + 1]].map((c) => [W / 2 + c[0] / c[2] * f, H / 2 - c[1] / c[2] * f, c[2]]);
        const x0 = Math.max(0, Math.floor(Math.min(q[0][0], q[1][0], q[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0][0], q[1][0], q[2][0]))), y0 = Math.max(0, Math.floor(Math.min(q[0][1], q[1][1], q[2][1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1])));
        const D = (q[1][1] - q[2][1]) * (q[0][0] - q[2][0]) + (q[2][0] - q[1][0]) * (q[0][1] - q[2][1]); if (Math.abs(D) < 1e-6) continue;
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const l0 = ((q[1][1] - q[2][1]) * (x + 0.5 - q[2][0]) + (q[2][0] - q[1][0]) * (y + 0.5 - q[2][1])) / D, l1 = ((q[2][1] - q[0][1]) * (x + 0.5 - q[2][0]) + (q[0][0] - q[2][0]) * (y + 0.5 - q[2][1])) / D, l2 = 1 - l0 - l1; if (l0 < 0 || l1 < 0 || l2 < 0) continue; const z = 1 / (l0 / q[0][2] + l1 / q[1][2] + l2 / q[2][2]), m = y * W + x; if (z < Z[m]) { Z[m] = z; K[m] = k; if (S) S[m] = sh; if (z < near) near = z; } }
      }
    }
  });
  const N = [0, 0, 0, 0, 0]; for (let i = 0; i < K.length; i++) N[K[i]]++;
  // the sight's up against the lens's, round the barrel
  let roll = null;
  // (a gun that is not in the picture is not upside down)
  if (prop && prop.visible && prop.parent && N[1]) { const q = new T.Quaternion(); prop.getWorldQuaternion(q); roll = Math.acos(Math.max(-1, Math.min(1, V(0, 1, 0).applyQuaternion(q).dot(U)))) * 57.3; }
  if (file) { const C = [[176, 190, 205], [70, 74, 82], [120, 140, 84], [150, 160, 92], [190, 90, 70]], raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const m = y * W + x, c = C[K[m]], s = K[m] ? S[m] / 170 : y > H / 2 ? 0.92 : 1.05; for (let b = 0; b < 3; b++) raw[y * (W * 3 + 1) + 1 + x * 3 + b] = Math.max(0, Math.min(255, c[b] * s)); }
    const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; } const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }, ck = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }; const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
    writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ck("IHDR", ih), ck("IDAT", zlib.deflateSync(raw)), ck("IEND", Buffer.alloc(0))])); }
  const pc = (x) => 100 * x / (W * H);
  return { cover: pc(N[1] + N[2] + N[3] + N[4]), gun: pc(N[1]), fore: pc(N[2]), body: pc(N[3] + N[4]), near: near < 9 ? near * 100 : null, roll };
}
const POSES = [];
for (const st of ["stand", "crouch", "prone", "rush"]) for (const act of ["ready", "aim", "aimup", "aimdown", "run", "hit", "throw", "reload", "peek", "tall", "blind", "down"]) {
  if (st === "prone" && (act === "run" || act === "peek" || act === "tall" || act === "blind")) continue;
  if (st === "rush" && act !== "run" && act !== "hit") continue;
  POSES.push([st, act]);
}
for (const id of ["Carbine", "AK-47", "LMG", "Sniper"]) for (const [st, act] of POSES) {
  if (ONLY && !(id + " " + st + " " + act).includes(ONLY)) continue;
  const ch = CBZ.makeCharacter({ skin: 0xc89070, legs: 0x444444, torso: 0x445544, soldier: true }), g = ch.group, a = { char: ch, armed: true, weapon: id, group: g, pos: g.position, yaw: 0, _carry: "high", _lieK: st === "prone" ? 1 : 0, stance: st };
  const prop = CBZ.syncActorWeapon(a); if (!prop) { fails.push("no " + id); continue; }
  if (ch.neck) ch.neck.visible = false;
  const cov = act === "peek" ? { low: true, side: 1, peek: 1, blind: false } : act === "tall" ? { low: false, side: 1, peek: 1, blind: false } : act === "blind" ? { low: true, side: 1, peek: 0, blind: true } : null;
  const aim = act === "aim" || act === "aimup" || act === "aimdown", tgt = { pos: V(0, act === "aimup" ? 8 : act === "aimdown" ? -8 : 0, 30), aimY: 1.1 }, spd = act === "run" ? (st === "rush" ? 5 : 3.4) : 0;
  ch.soldier = { carry: "high", stance: st, cover: cov }; a.tgt = aim ? tgt : null; a.sees = aim;
  const step = () => { CBZ.now += 1000 / 60; if (a._rideQ) { g.quaternion.copy(a._rideQ); a._rideQ = null; g.rotation.y = 0; } CBZ.animChar(ch, spd, 1 / 60); if (aim) CBZ.actorAimAt(a, tgt, 1 / 60); if (st === "prone") proneHold(a); };
  for (let i = 0; i < 150; i++) step();
  if (act === "down") a.downed = true;                          // (shot down: nothing of him in front of his own lens)
  if (act === "hit") CBZ.soldier.hit(ch, { sev: 0.6, dirX: 0, dirZ: -1, zone: "torso" }); if (act === "throw") CBZ.soldier.throwGrenade(ch, { dur: 1.25 }); if (act === "reload") CBZ.soldier.reload(ch, { dur: 2.3 });
  const N = act === "ready" || aim ? 1 : act === "run" ? 40 : act === "reload" ? 130 : 75, A = []; let worst = null;
  for (let i = 0; i < N; i++) { step(); if (i % 6 && N > 1) continue; g.updateMatrixWorld(true); const L = lens(a, { yaw: 0, pitch: aim ? Math.atan2(tgt.pos.y + tgt.aimY - 1.5, 30) : 0 }, aim ? 1 : 0), r = shoot(a, prop, L); r.L = L; A.push(r); if (!worst || r.cover > worst.cover) { worst = r; if (PNG) shoot(a, prop, L, `${PNG}/${id}-${st}-${act}.png`.replace("AK-47", "AK47")); } }
  const mx = (k) => Math.max(...A.map((r) => Math.abs(r[k] ?? 0))), bad = []; if (mx("cover") > 25) bad.push("cover"); if (mx("roll") > 20) bad.push("roll"); if (mx("body") > 6) bad.push("body");
  console.log(`${id.padEnd(8)} ${st.padEnd(6)} ${act.padEnd(8)} cover ${mx("cover").toFixed(0).padStart(3)}%  gun ${mx("gun").toFixed(0).padStart(3)}  forearms ${mx("fore").toFixed(0).padStart(3)}  body ${mx("body").toFixed(0).padStart(3)}  up off ${mx("roll").toFixed(0).padStart(4)} deg  nearest ${(worst.near || 0).toFixed(0).padStart(3)} cm${worst.L.gun ? "" : "  (no gun up: his head's lens)"}${bad.length ? "   FAIL " + bad.join(", ") : ""}`);
  if (bad.length) fails.push(id + " " + st + " " + act + ": " + bad.join("+"));
}
console.log(fails.length ? `npcwar-view: FAIL ${fails.length} poses` : "npcwar-view: ok"); process.exit(fails.length ? 1 : 0);
