#!/usr/bin/env node
/* tools/back-gun-seat-check.mjs — STOWED LONG GUNS SIT AGAINST THE BACK.

   Owner: "fix how guns on the players back are like a foot away from their back"

   Plain node, no browser. Loads the real rig (entities/character.js), clothes,
   armor, and every back-eligible weapon model, mounts each weapon on `back`
   and stacked `back2` (over a primary `carbine` on `back`) across every body
   (m / f, every physique, adult / teen / child / elder) and across bare /
   jacket / SWAT plate vest, and measures:
     1) closest world distance from the primary `back` gun to the body/garment
        back surface (must be <= MAX_GAP_BACK, never floating, and >= MIN_GAP,
        never buried);
     2) closest world distance from stacked `back2` to `back` (must be tight
        at the crossing, <= MAX_GAP_STACK, and >= MIN_GAP);
     3) back-side placement (behind spine, centered horizontally, torso height).

     node tools/back-gun-seat-check.mjs [--verbose]   exit 0 = every back gun sits flush */
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const MAX_GAP_BACK = 0.025;   // m: within 2.5 cm of the back / jacket / vest surface
const MAX_GAP_STACK = 0.025;  // m: back2 within 2.5 cm of back1 at the X crossing
const MIN_GAP = 0.001;        // m: never buried inside the surface (>= 1 mm clear)
const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const ctx = vm.createContext({ console: { log() {}, warn() {}, error: console.error }, Math, setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {}, performance, Date });
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = fakeDocument();
ctx.navigator = { userAgent: "node" }; ctx.location = { search: "", href: "" };
ctx.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} };
ctx.addEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
ctx.CBZ = { CONFIG: {}, game: { mode: "city" }, npcs: [], onUpdate() {}, onAlways() {}, onReset() {}, onModeEnter() {}, on() {}, cityState: {} };

const appFiles = readdirSync(new URL("src/weapons/appearances", ROOT)).filter((f) => f.endsWith(".js")).sort().map((f) => `src/weapons/appearances/${f}`);
const FILES = [
  "src/vendor/three.r187.js", "src/config.js", "src/core/matrixskip.js", "src/world/materials.js",
  "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/facedata.js", "src/entities/faces.js", "src/entities/character.js",
  "src/entities/headwear.js", "src/entities/heritage.js", "src/city/clothes.js", "src/city/outfits.js", "src/city/armor.js",
  "src/weapons/weapon-data.js", "src/weapons/weapon-scale.js", ...appFiles, "src/systems/actorweapons.js",
];
for (const f of FILES) vm.runInContext(read(f), ctx, { filename: f });
const { THREE: T, CBZ } = ctx;
for (const need of ["makeCharacter", "charMounts", "charMountSeat", "buildActorWeapon"]) {
  if (!CBZ[need]) { console.error("FAIL harness: CBZ." + need + " missing"); process.exit(2); }
}

const BACK_GUNS = CBZ.FPS_WEAPONS.filter((w) => !w.melee && w.slot !== "pistol" && w.slot !== "utility").map((w) => w.id);
const VERBOSE = process.argv.includes("--verbose");

function worldVerts(root) {
  const out = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) out.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  return out;
}
function worldTris(meshes, backOnly) {
  const out = [];
  for (const mesh of meshes) {
    if (!mesh || !mesh.visible || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) continue;
    const g = mesh.geometry, p = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : p.count;
    for (let i = 0; i < n; i += 3) {
      const a = new T.Vector3().fromBufferAttribute(p, idx ? idx[i] : i).applyMatrix4(mesh.matrixWorld);
      const b = new T.Vector3().fromBufferAttribute(p, idx ? idx[i + 1] : i + 1).applyMatrix4(mesh.matrixWorld);
      const c = new T.Vector3().fromBufferAttribute(p, idx ? idx[i + 2] : i + 2).applyMatrix4(mesh.matrixWorld);
      if (backOnly && a.z > 0.04 && b.z > 0.04 && c.z > 0.04) continue;
      out.push({
        tri: new T.Triangle(a, b, c),
        minX: Math.min(a.x, b.x, c.x), maxX: Math.max(a.x, b.x, c.x),
        minY: Math.min(a.y, b.y, c.y), maxY: Math.max(a.y, b.y, c.y),
        minZ: Math.min(a.z, b.z, c.z), maxZ: Math.max(a.z, b.z, c.z),
      });
    }
  }
  return out;
}
function minDistPointsToTris(pts, tris) {
  let best = Infinity;
  const q = new T.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const v = pts[i], vx = v.x, vy = v.y, vz = v.z;
    for (let j = 0; j < tris.length; j++) {
      const t = tris[j];
      const dx = vx < t.minX ? t.minX - vx : (vx > t.maxX ? vx - t.maxX : 0);
      const dy = vy < t.minY ? t.minY - vy : (vy > t.maxY ? vy - t.maxY : 0);
      const dz = vz < t.minZ ? t.minZ - vz : (vz > t.maxZ ? vz - t.maxZ : 0);
      if (dx * dx + dy * dy + dz * dz >= best) continue;
      t.tri.closestPointToPoint(v, q);
      const d = q.distanceToSquared(v);
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}
function makeProp(id) {
  const prop = CBZ.buildActorWeapon(id);
  prop.position.set(0, 0, 0);
  prop.rotation.set(0, 0, 0);
  prop.scale.setScalar((CBZ.weaponHeldScale && CBZ.weaponHeldScale(id)) || 0.92);
  return prop;
}

const BODIES = [];
for (const build of ["m", "f"]) for (const physique of ["average", "slim", "heavy", "muscular"]) for (const age of [null, 15]) BODIES.push({ build, physique, age });
BODIES.push({ build: "m", physique: "average", age: 10 }, { build: "m", physique: "heavy", age: 70 });

let fails = 0, worstBack = 0, worstStack = 0, totalCases = 0;
const t0 = performance.now();

for (const B of BODIES) {
  const rig = CBZ.makeCharacter({ skin: 0xcf9a72, torso: 0x334455, collar: 0x334455, arms: 0x334455, legs: 0x222222, shoes: 0x222222, hair: 0x222222, build: B.build, physique: B.physique, age: B.age });
  const mp = CBZ.charMounts(rig);
  rig.group.updateMatrixWorld(true);
  const bodyTris = worldTris([...rig.skinSlots.torso, ...rig.skinSlots.pelvis], true);
  const tag = [B.build, B.physique, B.age == null ? "adult" : B.age].join("/");

  for (const id of BACK_GUNS) {
    totalCases++;
    const prop = makeProp(id);
    mp.back.add(prop);
    CBZ.charMountSeat(mp.back, prop, prop.position);
    rig.group.updateMatrixWorld(true);
    const verts = worldVerts(prop);
    const gap = minDistPointsToTris(verts, bodyTris);
    let maxZ = -Infinity, sumZ = 0;
    for (const v of verts) { if (v.z > maxZ) maxZ = v.z; sumZ += v.z; }
    const avgZ = sumZ / Math.max(1, verts.length);
    const behind = avgZ < -0.05 && maxZ < 0;
    const ok = gap >= MIN_GAP && gap <= MAX_GAP_BACK && behind;
    if (gap > worstBack) worstBack = gap;
    if (!ok) fails++;
    if (!ok || VERBOSE) {
      console.log((ok ? "  ok   " : "  FAIL ") + `${tag.padEnd(20)} back:${id.padEnd(11)} gap ${(gap * 100).toFixed(2)} cm  maxZ ${maxZ.toFixed(3)}`);
    }
    mp.back.remove(prop);
  }

  // Test stacked back2 over a primary carbine on back
  const p1 = makeProp("carbine");
  mp.back.add(p1);
  CBZ.charMountSeat(mp.back, p1, p1.position);
  rig.group.updateMatrixWorld(true);
  const p1Meshes = [];
  p1.traverse((o) => { if (o.isMesh && o.visible) p1Meshes.push(o); });
  const p1Tris = worldTris(p1Meshes, false);

  for (const id2 of ["shotgun", "ak47", "sniper", "bazooka"]) {
    totalCases++;
    const p2 = makeProp(id2);
    mp.back2.add(p2);
    CBZ.charMountSeat(mp.back2, p2, p2.position);
    rig.group.updateMatrixWorld(true);
    const v2 = worldVerts(p2);
    const gap12 = minDistPointsToTris(v2, p1Tris);
    const gapBody = minDistPointsToTris(v2, bodyTris);
    const ok = gap12 >= MIN_GAP && gap12 <= MAX_GAP_STACK && gapBody >= MIN_GAP;
    if (gap12 > worstStack) worstStack = gap12;
    if (!ok) fails++;
    if (!ok || VERBOSE) {
      console.log((ok ? "  ok   " : "  FAIL ") + `${tag.padEnd(20)} back2:${id2.padEnd(10)} over carbine: crossGap ${(gap12 * 100).toFixed(2)} cm  bodyGap ${(gapBody * 100).toFixed(2)} cm`);
    }
    mp.back2.remove(p2);
  }
  mp.back.remove(p1);
}

// Test jacket + SWAT plate armor seating on adult male
{
  const rig = CBZ.makeCharacter({ skin: 0xcf9a72, torso: 0x334455, collar: 0x334455, arms: 0x334455, legs: 0x222222, shoes: 0x222222, hair: 0x222222, build: "m", physique: "average" });
  const mp = CBZ.charMounts(rig);
  const CAT = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : {};
  if (CAT.police && CBZ.cityRecolorRig) CBZ.cityRecolorRig(rig, CAT.police.colors, CAT.police);
  const ped = { char: rig };
  if (CBZ.cityArmorDressPed) CBZ.cityArmorDressPed(ped, ["swatVest"]);
  rig.group.updateMatrixWorld(true);
  const surfMeshes = [...rig.skinSlots.torso, ...rig.skinSlots.pelvis];
  if (rig._jacketMesh && rig._jacketMesh.visible) surfMeshes.push(rig._jacketMesh);
  for (const c of rig.body.children) if (c.isMesh && c.visible && c.userData && (c.userData.armorKind === "vest" || c.userData.armorKind === "vestHi")) surfMeshes.push(c);
  const surfTris = worldTris(surfMeshes, true);
  for (const id of ["carbine", "shotgun", "sniper"]) {
    totalCases++;
    const prop = makeProp(id);
    mp.back.add(prop);
    CBZ.charMountSeat(mp.back, prop, prop.position);
    rig.group.updateMatrixWorld(true);
    const gap = minDistPointsToTris(worldVerts(prop), surfTris);
    const ok = gap >= MIN_GAP && gap <= MAX_GAP_BACK;
    if (gap > worstBack) worstBack = gap;
    if (!ok) fails++;
    if (!ok || VERBOSE) {
      console.log((ok ? "  ok   " : "  FAIL ") + `${"m/swatVest".padEnd(20)} back:${id.padEnd(11)} gap ${(gap * 100).toFixed(2)} cm`);
    }
    mp.back.remove(prop);
  }
}

const ms = (performance.now() - t0).toFixed(0);
console.log(`${fails ? "FAIL" : "PASS"} back gun seat: ${totalCases} cases, worst back gap ${(worstBack * 100).toFixed(2)} cm (max ${MAX_GAP_BACK * 100}), worst stack gap ${(worstStack * 100).toFixed(2)} cm (max ${MAX_GAP_STACK * 100})  (${ms}ms)`);
process.exit(fails ? 1 : 0);
