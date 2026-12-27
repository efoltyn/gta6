/* The first-person viewmodel in plain node: the game's own hands, bodies, guns,
   sights and reload table, and fpsmode.js's own blocks (the fists, fitOffHand,
   the ledge, poseFpArms), cut out of the file by their markers round a stub world.

     const V = loadViewmodel(ROOT);          V.T, V.CBZ, V.H (fpHands), V.F (the blocks)
     loadViewmodel(ROOT, { patch: (file, text) => text })      a number to try without touching the tree
     V.body({ build: "f" })                  the player's body from now on
     V.take("carbine")                       this gun in his hands
     V.pose("hip" | "sights" | 0..1)         held so (a number: that far into a reload)
     V.arm("r" | "l")                        what was drawn: { W, E, S, q, k, seen } in the lens' frame
     V.inLens(point, V.fov(at))              does the lens see this place (behind the gun or not) */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./fake-canvas.mjs";

export const APPEAR = ["sidearm", "shotgun", "carbine", "smg", "taser", "bazooka", "glauncher", "ak47", "revolver", "deagle", "uzi", "sniper", "lmg", "shank", "rifles", "range"];
export const GUNS = ["sidearm", "revolver", "deagle", "shotgun", "carbine", "ak47", "smg", "uzi", "sniper", "lmg", "bazooka", "glauncher", "taser", "tavor", "qbz95", "ak74m", "l85", "kestrel", "tempest", "ranger"];
const LOOK = { skin: 0xb87955, torso: 0x315f94, collar: 0x315f94, arms: 0x315f94, legs: 0x202c3c, shoes: 0x201a18, hair: 0x2b1b12 };

export function loadViewmodel(ROOT, opt) {
  opt = opt || {};
  const read = (f) => { const s = readFileSync(new URL(f, ROOT), "utf8"); return opt.patch ? opt.patch(f, s) : s; };
  const ctx = vm.createContext({ console, Math, performance, setTimeout: () => 0, clearTimeout() {} });
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument(); ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" }; ctx.innerWidth = 1280; ctx.innerHeight = 800;
  ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
  ctx.CBZ = { CONFIG: {}, game: { mode: "city", state: "playing" }, npcs: [], now: 0, tattoo: { lazy: false }, player: { hitT: 0 },
    onAlways() {}, onUpdate() {}, on() {}, onReset() {}, onModeEnter() {}, onThird() {} };
  for (const f of ["src/vendor/three.r187.js", "src/world/materials.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js",
    "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", "src/weapons/optics.js", ...APPEAR.map((n) => `src/weapons/appearances/${n}.js`),
    "src/systems/actorweapons.js", "src/systems/holsterprops.js", "src/systems/gunhands.js", "src/systems/sights.js", "src/entities/watch.js"])
    vm.runInContext(read(f), ctx, { filename: f });
  const { THREE: T, CBZ } = ctx, H = CBZ.fpHands;
  const FPS = read("src/systems/fpsmode.js");
  const cut = (from, to, src) => {
    src = src || FPS;
    const a = src.indexOf(from), b = src.indexOf(to, a + 1);
    if (a < 0 || b < a) throw new Error(`fpsmode.js: markers ${from} .. ${to}`);
    return src.slice(a, b);
  };
  const src = `const THREE = window.THREE, CBZ = window.CBZ;
    ${cut("  const WRIST_LIM = {", "  const weaponModels = new Array")}
    ${cut("  const lookMat = ", "  function box(parent")}
    const camera = new THREE.PerspectiveCamera(75, 1.6, 0.01, 100); CBZ.camera = camera;
    const vm = new THREE.Group(), gun = new THREE.Group(), weaponModels = []; camera.add(vm);
    const fps = { weapon: 0, reloading: 0, rounds: [1] }, WEAPONS = [], PUNCH_DUR = 0.26;
    let ddT = -1, punchT = 0, vmPunch = 0, sinceShot = 9, triggerHeld = false;
    ${cut("  const FPH = CBZ.fpHands || null;", "  /* EVERY GUN IS BUILT WHEN IT IS FIRST NEEDED")}
    ${cut("  const fists = new THREE.Group();", "  vm.add(gun, fists, fpArms);")}
    vm.add(gun, fists, fpArms); fists.visible = false;
    ${cut("  // ---- the fight state of the two hands ----", "  /* ---- HANDS ON THE LEDGE, DOWN THE LENS")}
    ${cut("  /* ---- HANDS ON THE LEDGE, DOWN THE LENS", "  let aimHeld = false;")}
    return { vm, camera, gun, fists, fistT, weaponModels, WEAPONS, fps, mat, fitOffHand, poseFpArms, armR, armL, handR, handL, wristOf, WRIST_LIM, HAND_PALM, HAND_K,
      animFists, triggerFistPunch, defaultPole, fpPlants, hipOf: (m, f, s) => fitHip(m, f, s),
      get guardK() { return guardK; }, guard(v) { guardHold = v; }, shoot(t) { sinceShot = t; }, dying(t) { ddT = t; } };`;
  const F = vm.runInContext("(function(){" + src + "})()", ctx, { filename: "fpsmode-blocks.js" });

  // what every arm was drawn from, in the lens' frame
  const drawArm = H.poseArm;
  H.poseArm = function (arm, W, E, S, q, k, sleeved) {
    F.vm.updateMatrix();
    const at = (p) => p.clone().applyMatrix4(F.vm.matrix);
    arm.userData.at = { W: at(W), E: at(E), S: at(S), q: F.vm.quaternion.clone().multiply(q), k };
    return drawArm.call(H, arm, W, E, S, q, k, sleeved);
  };
  const box = (parent, sx, sy, sz, m, x, y, z, rx, ry, rz) => { const o = new T.Mesh(new T.BoxGeometry(sx, sy, sz), m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(o); return o; };
  const cyl = (parent, r, len, m, x, y, z, rx, ry, rz) => { const o = new T.Mesh(new T.CylinderGeometry(r, r, len, 12), m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(o); return o; };
  let reloadP = -1, view = "hip";
  const scene = new T.Scene();
  CBZ.gunReloadPose = () => (reloadP >= 0 ? { active: true, p: reloadP } : { active: false });
  CBZ.isADS = () => view === "sights";

  const V = {
    ctx, T, CBZ, H, F, FPS, cut, read,
    body(o) {
      const ch = CBZ.makeCharacter(Object.assign({}, LOOK, o));
      scene.add(ch.group); ch.group.updateMatrixWorld(true);
      V.wear(ch);
      CBZ.wristwatch.wear(ch, "diver");
      return ch;
    },
    wear(ch) { CBZ.playerChar = CBZ.player.char = ch; },
    take(id) {
      const w = CBZ.weaponById(id) || { id, key: id, melee: id === "shank" };
      const model = CBZ.weaponAppearance[id]({ THREE: T, box, cyl, mat: F.mat });
      model.scale.setScalar(1.28);
      F.fitOffHand(model, w);
      F.WEAPONS[0] = w; F.weaponModels[0] = model;
      F.gun.children.slice().forEach((c) => F.gun.remove(c)); F.gun.add(model);
      F.gun.visible = F.vm.visible = true; F.fists.visible = false;
      return (V.model = model);
    },
    pose(at, frames) {
      reloadP = typeof at === "number" ? at : -1; view = at;
      F.fps.reloading = reloadP >= 0 ? 1 : 0;
      const o = { aim: at === "sights", dt: 1 / 30, recoil: 0, recoilSide: 0, punch: 0, reload: false, swap: false, bobX: 0, bobY: 0 };
      for (let f = frames || (at === "sights" ? 40 : 12); f > 0; f--) {
        F.vm.position.set(0.36, -0.34, -0.72); F.vm.rotation.set(-0.10, 0, 0);
        CBZ.sights.fpApply(F.vm, V.model, F.WEAPONS[0], o);
        F.poseFpArms(1 / 30);
      }
    },
    arm(side) { const a = side === "l" ? F.armL : F.armR; return a.visible ? Object.assign({ seen: true }, a.userData.at) : null; },
    inLens(p, fov) { const t = Math.tan(fov * Math.PI / 360); return p.z < -0.05 && Math.abs(p.y / p.z) < t && Math.abs(p.x / p.z) < t * 1.6; },
    fov: (at) => (at === "sights" ? CBZ.weaponAdsFov(F.WEAPONS[0], 75) || 63 : 75),
  };
  return V;
}
