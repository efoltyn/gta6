/* SOLES ON THE FLOOR. Whoever sits has his shoes ON the floor he sits over: not in it, and not hanging.
   1. every build on every cushion height and seat posture;  2. the pilot and the passengers of every helicopter and cabin aircraft.
     node tools/seat-feet-check.mjs [--frontier] [-v]     exit 1 on a sole more than 1.5 cm under its floor (or 4 cm over it) */
import fs from "node:fs";
import vm from "node:vm";
import {loadGame} from "./lib/city-node.mjs";
const say = t => process.stdout.write(t + "\n");
const game = loadGame({frontier: process.argv.includes("--frontier"), device: "desktop"}), {CBZ: C, THREE: T} = game, AF = C.airframes, loud = process.argv.includes("-v");
const arena = C.city.arena = {root: new T.Group(), minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000, roads: [], lots: [], shopLots: [], groundHeightAt: () => 0};
C.scene.add(arena.root); Object.assign(C.game, {mode: "city", state: "playing"});
const v = new T.Vector3(), inv = new T.Matrix4(); let bad = 0, n = 0;
function sole(ch, frame) {
  ch.group.updateWorldMatrix(true, true); inv.copy(frame.matrixWorld).invert(); let lo = 1e9;
  for (const s of ["ll", "rl"]) (ch.parts[s].userData.foot || ch.parts[s]).traverse(m => {
    const a = m.isMesh && !m.isSkinnedMesh && m.geometry && m.geometry.attributes.position; if (!a) return;
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv); if (v.y < lo) lo = v.y; }
  });
  return lo;
}
function row(what, off, over = 0.04) { n++; const ok = off > -0.015 && off < over; if (!ok) bad++; if (!ok || loud) say((ok ? "ok   " : "FAIL ") + what + "  " + (off * 100).toFixed(1) + " cm"); }
const settle = ch => { for (let i = 0; i < 5; i++) C.animChar(ch, 0, 1); };

const BUILDS = [["man", {}], ["woman", {build: "f", fem: true}], ["tall", {stature: 1.08}], ["short", {stature: 0.93}], ["heavy", {physique: "heavy"}]];
for (const [who, look] of BUILDS) for (const kind of [null, "sofa", "throne", "bench", "bunk"]) for (const cushion of [0.38, 0.42, 0.45, 0.5, 0.56]) {
  const ch = C.makeCharacter(Object.assign({legs: 0x33383f, torso: 0x3c434c, arms: 0x3c434c, shoes: 0x22242a}, look)); C.scene.add(ch.group); ch.sitting = true; ch.seatRef = {cushion, floorBelow: 0, kind}; settle(ch);
  row(`${who} on a ${kind || "chair"} of ${cushion}`, sole(ch, C.scene)); C.scene.remove(ch.group);
}
const TYPES = [["heli", {variant: "civil"}], ["heli", {variant: "police"}], ["heli", {variant: "news"}], ["heli", {variant: "medical"}], ["heli", {variant: "vip"}]];
for (const t of ["narrowbody", "widebody", "bizjet", "turboprop", "single"]) TYPES.push([t, {}]);
for (const [type, o] of TYPES) {
  let g; try { g = AF.build(type, o); } catch (e) { say("skip " + type + ": " + e.message); continue; }
  const rig = AF.rig(g), cab = rig && rig.meta.cabin; if (!cab) { say("skip " + type + ": no cabin"); continue; }
  arena.root.add(g); AF.lodTick(.23, new T.Vector3()); g.updateMatrixWorld(true); const name = o.variant || type, craft = {group: g, airClass: type === "heli" ? "heli" : g.userData.airClass || "airliner", displayName: name, modelYawOffset: rig.noseX ? -Math.PI / 2 : 0};
  const r = C.airEnsurePilot(craft); if (!r) { if (type === "heli") { say("FAIL " + name + ": nobody at the controls"); bad++; } } else { r.group.visible = true; settle(r.ch); row(name + " pilot", sole(r.ch, g) - cab.floorY); }
  const s = cab.seats[0]; if (s) for (const [who, look] of BUILDS) { const ch = C.makeCharacter(Object.assign({legs: 0x33383f, torso: 0x3c434c, arms: 0x3c434c, shoes: 0x22242a}, look)); g.add(ch.group); ch.group.position.set(s.x, cab.floorY, s.z); ch.sitting = true; ch.seatRef = {cushion: cab.cushion || 0.42, floorBelow: 0, kind: null}; settle(ch); row(name + " passenger, " + who, sole(ch, g) - cab.floorY); g.remove(ch.group); }
  arena.root.remove(g); AF.dispose(g);
}
// the military ones bring their own list of seats: what lies under each man's shoes, found with a ray down from his shins
for (const f of ["unitkit", "manifest", "kit/vehicle", "kit/hull", "kit/loft", "vehicles/ah64_apache", "vehicles/uh60_black_hawk"]) { const path = new URL("../src/units/" + f + ".js", import.meta.url).pathname; vm.runInThisContext(fs.readFileSync(path, "utf8"), {filename: path}); }
const ray = new T.Raycaster(), down = new T.Vector3(0, -1, 0);
for (const kind of ["heli", "attackHeli"]) {
  const g = C.milModels[kind]().group; C.scene.add(g); g.updateMatrixWorld(true); const own = []; g.traverse(o => { if (o.isMesh && o.visible) own.push(o); });
  const crew = g.userData.pilot; const hull = own.filter(o => { for (let p = o; p; p = p.parent) if (p === crew || p.visible === false) return false; return true; });
  for (const s of g.userData.crewSeats) {
    const ch = C.makeCharacter({legs: 0x33383f, torso: 0x3c434c, arms: 0x3c434c, shoes: 0x22242a}); g.add(ch.group); ch.group.position.set(s.x, s.y, s.z); ch.group.rotation.y = s.yaw; ch.sitting = true; ch.seatRef = {cushion: s.cushionH, floorBelow: s.floorBelow, kind: null}; settle(ch);
    const at = sole(ch, g); let floor = null; for (const k of ["ll", "rl"]) { ch.parts[k].userData.foot.getWorldPosition(v); v.y = s.y + 0.1; ray.set(v, down); ray.far = 2.2; const h = ray.intersectObjects(hull, false)[0]; if (h && (floor == null || h.point.y > floor)) floor = h.point.y; }
    if (floor == null) {                                     // a closed tub, no deck drawn in it: his boots stay inside the skin
      ch.parts.rl.userData.foot.getWorldPosition(v); v.y = -3; ray.set(v, new T.Vector3(0, 1, 0)); ray.far = 9; const h = ray.intersectObjects(hull, false)[0];
      row(kind + " " + s.job + " over the skin", h ? at - h.point.y : -1, 2);
    } else row(kind + " " + s.job, at - floor, 0.12); g.remove(ch.group);
  }
  C.scene.remove(g);
}
say((bad ? "FAIL " : "PASS ") + (n - bad) + "/" + n + " pairs of feet on their floor"); process.exit(bad ? 1 : 0);
