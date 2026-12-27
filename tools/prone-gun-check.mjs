/* tools/prone-gun-check.mjs — A MAN LYING BEHIND HIS GUN, in plain Node.
   The real rig, the real guns, the hold everybody shares (systems/actorweapons.js
   levelGun): is the barrel on the line and out of the ground, are his elbows on it
   and not in it, and does it get there without a jump? Before 2026-12-22 the
   barrel pointed 81 degrees into the earth.
     node tools/prone-gun-check.mjs     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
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
const p = new T.Vector3(), d = new T.Vector3(), q = new T.Quaternion();
let bad = 0;
const low = (root, skip) => { let y = 9; root.traverse((o) => { for (let u = o; u; u = u.parent) if (u === skip || u.visible === false) return; const P = o.isMesh && o.geometry && o.geometry.attributes.position; if (P) for (let i = 0; i < P.count; i += 2) y = Math.min(y, p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).y); }); return y; };
for (const id of ["Carbine", "AK-47", "Sniper", "Shotgun", "SMG", "LMG", "Sidearm"]) for (const mode of ["aims", "aims up", "rests", "stands"]) {
  const ch = CBZ.makeCharacter({ skin: 0xc89070, legs: 0x444444, torso: 0x445544, arms: 0x445544, shoes: 0x222222, hair: 0x221100 }), g = ch.group;
  const a = { char: ch, armed: true, weapon: id, group: g, pos: g.position }, prop = CBZ.syncActorWeapon(a);
  if (!prop) { console.log("FAIL no " + id); bad++; continue; }
  const lies = mode !== "stands", mark = { pos: new T.Vector3(0, mode === "aims up" ? 12 : 0, 30), aimY: 0.6 };
  ch.pronePose = lies;
  let was = null, jump = 0;
  for (let i = 0; i < 150; i++) {
    CBZ.now += 1000 / 60; CBZ.animChar(ch, 0, 1 / 60);
    if (mode === "rests") CBZ.gunHold.lowReady(ch, prop); else CBZ.actorAimAt(a, mark, 1 / 60);
    g.updateMatrixWorld(true); d.set(0, 0, -1).applyQuaternion(prop.getWorldQuaternion(q));
    if (was && i > 1) jump = Math.max(jump, was.angleTo(d)); was = (was || new T.Vector3()).copy(d);
  }
  const pitch = Math.asin(d.y) * 57.3, yaw = Math.abs(Math.atan2(d.x, d.z)) * 57.3, want = mode === "aims up" ? Math.atan(12.3 / 30) * 57.3 : mode === "aims" ? 1 : mode === "stands" ? 0 : 3;
  const gun = low(prop, null), body = low(g, prop), pistol = id === "Sidearm" && mode === "rests";      // (a pistol nobody points hangs in the hand)
  const ok = pistol ? true : Math.abs(pitch - want) < 6 && yaw < 5 && (!lies || (gun > 0 && body > -0.05)) && jump < 0.25;
  if (!ok) bad++;
  console.log((ok ? "ok   " : "FAIL ") + id.padEnd(8), mode.padEnd(8), "barrel " + pitch.toFixed(0).padStart(3) + " deg (wanted " + want.toFixed(0) + "), " + yaw.toFixed(0) + " off the front; gun " + (gun * 100).toFixed(0) + " cm up, lowest of him " + (body * 100).toFixed(0) + " cm; biggest turn in one frame " + (jump * 57.3).toFixed(0) + " deg");
}
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok"); process.exit(bad ? 1 : 0);
