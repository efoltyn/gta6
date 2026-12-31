/* tools/test-net-shot-driver.mjs: another player at the wheel of a moving car can be shot where he is seen to sit.
   Real rigs, real seats, the real ray. No browser. --frontier: the other world. --desktop. */
import assert from "node:assert/strict"; import vm from "node:vm"; import { loadGame } from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--desktop") ? "desktop" : "phone", run = vm.runInThisContext;
let G; try { vm.runInThisContext = (s, o) => run(String(s).replace("  function resolveShot(", "  CBZ.testShot = resolveShot;\n  function resolveShot("), o); G = loadGame({ frontier, device }); } finally { vm.runInThisContext = run; }
const { CBZ: C, THREE: T } = G, N = C.net, root = new T.Group(), sent = [];
C.scene.add(root); C.city.arena = { root, lots: [], roads: [], shopLots: [], center: { x: 0, z: 0 }, groundHeightAt: () => 0 };
Object.assign(C.game, { mode: "city", state: "playing", elapsed: 35 }); C.player.pos.set(0, 0, 0); C.camera.position.set(0, 2, 0); C.cityPeds = []; C.cityCops = []; C.cityCars = [];
N.active = true; N.id = N.hostId = 1; N.feat = []; N.send = N.sendEv = (m) => sent.push(m); N.players.set(2, { id: 2, name: "Twin" });
const tick = (o, dt) => { G.clock.skew += dt * 1000; C.now = performance.now(); C.wallDt = dt; for (const u of C.always) if (u.order === o) u.fn(dt); };
const model = N.carModel(C.cityEcon.carByName("Bison Vista"));
let R; const drive = (n, x) => { for (const f of N._handlers.state) f({ t: "state", id: 2, n, p: [x, 0, 12], h: Math.PI / 2, s: 0, hp: 200, w: 0, car: [model.name || model, x, 12, Math.PI / 2, 15, 0], cm: model, cp: 0x123456 }); };
for (let i = 0; i < 40; i++) { drive(1000 + i * 33, i * 0.5 - 10); tick(46.2, 0.033); } R = C.netRemoteActor(2);
assert(R._npcAttached, "he does not sit in it"); R.carVis.updateMatrixWorld(true); C.npcLife.updateAttached?.(0);
const head = R.char.head.getWorldPosition(new T.Vector3()), eye = new T.Vector3(head.x, 1.7, 0), dir = head.clone().sub(eye).normalize(), gun = C.FPS_WEAPONS.find((w) => !w.melee && w.damage > 0);
const hit = C.testShot(gun, dir, eye, 60, true); G.print("aimed at his head:", hit && hit.actor === R ? "hit him at " + hit.dist.toFixed(1) + " m, head " + !!hit.head : "through him");
assert.equal(hit?.actor, R); N.localGunHit(R, hit, gun); const said = sent.find((m) => m.e === "pvp"); assert(said && said.to === 2 && said.dmg > 0); assert(!said.p, "a mark in the car's own measures");
assert.notEqual(C.testShot(gun, new T.Vector3(0, 0, -1), eye, 60, true)?.actor, R);
const near = []; C.netRemoteTargets(near); assert.equal(near.length, 0, "a fist and a door do not reach into the car");
process.exit(0);
