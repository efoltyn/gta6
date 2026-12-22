/* tools/npcwar-prone-check.mjs — A MAN LYING BEHIND HIS RIFLE, in plain Node.
   The real rig, the real rifle models, the battle's own proneGun (src/battle/
   tick.js): is the gun out of the ground and on the line? Before 2026-12-22 the
   barrel pointed 81 degrees down, the gun 60 cm under the sand and his hands 40.
     node tools/npcwar-prone-check.mjs     exit 0 = ok */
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
for (const f of ["src/vendor/three.r187.js", "src/world/materials.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/character.js",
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
const tk = read("src/battle/tick.js"), i0 = tk.indexOf("const PG = {"), src = tk.slice(i0, tk.indexOf("/* FROM ONE POSE INTO ANOTHER"));
const proneGun = new Function("THREE", "HOST", "CBZ", src + "; return proneGun;")(T, { groundAt: () => 0 }, CBZ);
const d2v = new T.Vector3(), p = new T.Vector3(), d = new T.Vector3(), q = new T.Quaternion();
const fails = [];
for (const id of ["Carbine", "AK-47", "LMG", "Sniper"]) for (const st of ["stand", "crouch", "prone"]) for (const mode of ["low", "high", "aim", "busy"]) {
  const ch = CBZ.makeCharacter({ skin: 0xc89070, legs: 0x444444, torso: 0x445544, soldier: true }), g = ch.group;
  const a = { char: ch, armed: true, weapon: id, group: g, pos: g.position };
  const prop = CBZ.syncActorWeapon(a); if (!prop) { console.log("no prop", id); continue; }
  if (mode === "high") ch._lieFlat = true;            // (camera/ride.js rideHead)
  ch.soldier = { carry: mode === "aim" ? null : mode === "high" ? "high" : "low", stance: st, cover: null };
  const tgt = { pos: new T.Vector3(0, 0, 30), aimY: 0.6 };
  for (let i = 0; i < 150; i++) { CBZ.now += 1000/60; CBZ.animChar(ch, 0, 1/60); if (mode === "aim") CBZ.actorAimAt(a, tgt, 1/60); }
  if (st === "prone") { a._lieK = 1; a.tgt = mode === "aim" ? tgt : null; a.sees = mode === "aim"; a.yaw = 0; a.reloadT = mode === "busy" ? 1 : 0; for (let i = 0; i < 60; i++) { if (a._pgOff) { a._pgOff = 0; g.rotation.y = a.yaw; } CBZ.now += 1000/60; CBZ.animChar(ch, 0, 1/60); if (mode === "aim") CBZ.actorAimAt(a, tgt, 1/60); proneGun(a, 1/60); } }
  g.updateMatrixWorld(true);
  let lo = 9, blo = 9; prop.traverse(o => { const P = o.isMesh && o.geometry && o.geometry.attributes.position; if (!P) return; for (let i = 0; i < P.count; i += 2) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); lo = Math.min(lo, p.y); } });
  g.traverse(o => { for (let u = o; u; u = u.parent) if (u === prop || u.visible === false) return; const P = o.isMesh && o.geometry && o.geometry.attributes.position; if (!P) return; for (let i = 0; i < P.count; i += 3) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); blo = Math.min(blo, p.y); } });
  prop.getWorldQuaternion(q); d.set(0, 0, -1).applyQuaternion(q); ch.head.getWorldPosition(p);
  // FROM HIS OWN EYE (camera/ride.js: a hand ahead of the middle of his head), looking at his front, the ride's lens on a 16:9 picture
  const eye = new T.Vector3(p.x, p.y + 0.03, p.z + 0.1), tan = 0.86 / (16 / 9); let inV = 0, all = 0;
  prop.traverse((o) => { const P = o.isMesh && o.geometry && o.geometry.attributes.position; if (!P) return; for (let i = 0; i < P.count; i += 2) { d2v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).sub(eye); all++; if (mode === "busy") { const L = st === "prone" ? -0.08 : 0.42, c = Math.cos(L), q = Math.sin(L), y0 = d2v.y, z0 = d2v.z; d2v.y = y0 * c + z0 * q; d2v.z = z0 * c - y0 * q; } const z = d2v.z;   // (changing magazines he looks down at it)
    if (z > 0.05 && Math.abs(d2v.y) < tan * z && Math.abs(d2v.x) < tan * z * 16 / 9) inV++; } });
  const seen = Math.round(100 * inV / all);
  const off = Math.abs(Math.atan2(d.x, d.z)) * 57.3, bad = st === "prone" && (lo < 0 || blo < -0.12 || (mode !== "busy" && (off > 6 || Math.abs(d.y) > 0.25)));
  // (his own view matters for the man the lens is in: high carry, and _lieFlat once the shared hold props the rest on their elbows)
  if (mode === "high" && !(seen >= 25)) fails.push(id + " " + st + " " + mode + " out of view");
  if (bad) fails.push(id + " " + mode);
  console.log(id.padEnd(8), st.padEnd(7), mode.padEnd(4), "barrel pitch", (Math.asin(d.y) * 57.3).toFixed(0).padStart(4), "deg, off the front", (Math.atan2(d.x, d.z) * 57.3).toFixed(0).padStart(4), "| gun lowest", (lo * 100).toFixed(0).padStart(4), "cm, body lowest", (blo * 100).toFixed(0).padStart(4), "cm, head", p.y.toFixed(2), "| in his own view", String(seen).padStart(3) + "%");
}
console.log(fails.length ? "npcwar-prone: FAIL " + fails.join(", ") : "npcwar-prone: ok"); process.exit(fails.length ? 1 : 0);
