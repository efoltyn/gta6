// Stationary players still own their clothing. A finished surface index
// must give the same hits as a cold one and keep real scenery in the way.
import assert from "node:assert/strict";
import { loadGame } from "./lib/city-node.mjs";

const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const { CBZ:C, THREE:T, print, errors } = loadGame({ device, frontier });
C.loopHold = true;
Object.assign(C.game, { mode:"city", state:"playing", elapsed:30 });
const root = new T.Group();
C.scene.add(root);
C.city.arena = { root, lots:[], roads:[], shopLots:[], center:{x:0,z:0}, groundHeightAt:()=>0 };
C.registerGroundBase("city", () => 0);
C.losBlockers = [];
const N = C.net;
N.active = true;
N.id = N.hostId = 1;
N.players.set(2, { id:2, name:"Target" });
let hits = 0;
N.send = m => { if (m.e === "pvp") { assert.equal(m.to,2); hits++; } };
// Keep repeated samples on an unchanged outfit and wall.
C.bodyWound = C.bulletHole = C.bulletImpact = C.roundStreak = null;

// The seven-metre lane where shots began disappearing after the first
// few rounds. Use the network's own character, wardrobe and pose updates.
const from = new T.Vector3(38.1989,160,-760.275);
const to = new T.Vector3(31.32492,160,-761.5965);
C.player.pos.copy(from);
C.camera.position.copy(from);
C.camera.position.y += 1.55;
const state = N._handlers.state.find(fn => fn.toString().includes("getR("));
const tick = C.always.find(a => a.order === 46.2).fn;
const random = Math.random;
try {
  Math.random = () => .5;
  for (let i=1; i<=30; i++) {
    C.now = i*1000/60;
    state({ id:2, n:C.now, p:to.toArray(), s:0, h:1.38, hp:200 });
    C.netRemoteActor(2).clock.time = () => C.now;
    tick(1/60);
  }
} finally { Math.random = random; }
const peer = C.netRemoteActor(2);
assert.equal(peer.group.parent,root);
assert(N.targetList().includes(peer));
const forward = to.clone().sub(from).normalize();
const side = new T.Vector3(forward.z,0,-forward.x);
const muzzle = from.clone().addScaledVector(forward,.44).addScaledVector(side,.17);
muzzle.y += 1.31;
const rays = [];
for (let y=-8; y<=8; y++) for (let x=-8; x<=8; x++) {
  const aim = to.clone().addScaledVector(side,.015*x);
  aim.y += 1.17 + .015*y;
  rays.push([...muzzle.toArray(), ...aim.sub(muzzle).normalize().toArray()]);
}
function fire(ray) {
  return C.fpsTraceShot("sidearm", ...ray, { reach:9, dt:1/30 });
}
C.scene.updateMatrixWorld(true);
C.surfaceIndexReset();
const cold = rays.map(fire);
assert.equal(hits,rays.length);
C.surfaceIndexBuildNow();
hits = 0;
const warm = rays.map(fire);
assert.equal(hits,rays.length,"a remote player's mesh stopped a live shot as scenery");
assert.deepEqual(warm,cold);

// The line extends behind the gun, the round does not. Put a synced
// pedestrian on that line and verify who actually receives each hit.
const center = Math.floor(rays.length / 2);
const direction = new T.Vector3(...rays[center].slice(3));
const group = new T.Group();
const head = new T.Group();
head.position.y = .95;
group.add(head);
const npc = { group, pos:group.position, hp:200, netKind:"ped", nid:77 };
root.add(group);
C.cityPeds.push(npc);
const send = N.send;
let npcHits = 0;
N.send = m => { if (m.e === "hit") { assert.equal(m.nid,npc.nid); npcHits++; } else send(m); };
for (const seated of [false,true]) {
  npc._npcAttached = seated ? { anchor:{} } : null;
  npc.char = seated ? { head } : null;
  const pistol = C.weaponById("sidearm");
  const radius = seated ? pistol.headRadius : pistol.bodyRadius;
  // A centre behind the muzzle can still contain it. Keep a true
  // point-blank hit at zero and the first two centimetres of travel.
  for (const distance of [-1,-1.5,-2,1,1.5,2,radius+.02,-radius/2]) {
    npc.pos.copy(muzzle).addScaledVector(direction,distance);
    npc.pos.y -= seated ? .95 : 1;
    group.updateMatrixWorld(true);
    hits = npcHits = 0;
    const hit = fire(rays[center]);
    const label = (seated ? "seated" : "standing") + " NPC at " + distance + " m";
    const behind = distance < -radius;
    assert.deepEqual([hits,npcHits],behind ? [1,0] : [0,1],label);
    if (behind) assert.deepEqual(hit,cold[center],label);
    else assert(Math.abs(hit.dist - Math.max(0,distance - radius)) < .001,label);
  }
}
N.send = send;
C.cityPeds.pop();
root.remove(group);

// The barrel check runs from camera to muzzle. A first-person weapon
// on that line cannot obstruct itself. The same mesh in the world can.
const gun = new T.Group();
const slide = new T.Mesh(new T.BoxGeometry(.08,.08,.08),new T.MeshBasicMaterial());
slide.name = "part_slide";
gun.add(slide);
const eye = C.camera.position;
const bore = muzzle.clone().sub(eye);
const barrel = [...eye.toArray(), ...bore.clone().normalize().toArray(), bore.length()];
gun.position.lerpVectors(eye,muzzle,.5);
root.add(gun);
C.scene.updateMatrixWorld(true);
C.surfaceIndexBuildNow();
assert.equal(C.surfaceHit(...barrel)?.object,slide);
if (!C.camera.parent) C.scene.add(C.camera);
C.camera.attach(gun);
C.scene.updateMatrixWorld(true);
C.surfaceIndexBuildNow();
assert.equal(C.surfaceHit(...barrel),null,"the weapon on the camera obstructed its own muzzle");

// First a visible prop known only to surfaceHit. Then the same panel
// as opaque LOS cover, with the surface index disabled.
const wall = new T.Mesh(new T.BoxGeometry(1,3,4),new T.MeshBasicMaterial());
wall.position.lerpVectors(from,to,.5);
wall.position.y += 1;
root.add(wall);
wall.updateMatrixWorld(true);
C.surfaceIndexBuildNow();
assert.equal(C.surfaceHit(...rays[center],9)?.object,wall);
hits = 0;
for (const los of [false,true]) {
  if (los) { C.surfaceIndexReset(); C.losBlockers.push(wall); }
  for (const ray of rays) {
    const hit = fire(ray);
    assert.equal(hit.kind,"surface");
    assert(hit.dist > 2 && hit.dist < 3);
  }
  assert.equal(hits,0);
}
assert.deepEqual(errors,[]);
print("PASS", { frontier, device, playerHits:rays.length, propStops:rays.length, wallStops:rays.length });
