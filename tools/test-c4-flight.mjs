// Real C4 prop, inventory actions, input timing, preview, projectile and vehicle meshes.
import assert from "node:assert/strict";
import { carWorld } from "./lib/car-node.mjs";

const near = (a, b, tolerance = 1e-5) => assert.ok(Math.abs(a-b) <= tolerance, a + " vs " + b);
const wall = z => ({ minX: -5, maxX: 5, minZ: z - .012, maxZ: z, y0: 0, y1: 3 });
for (const phone of [true, false]) {
  const W = carWorld({ phone }), { CBZ: C, THREE: T } = W;
  const updates = new Map(), blasts = [], actors = [];
  let bag, spent, notes = 0;
  C.onAlways = (n,f) => updates.set(n,f);
  C.city = { note() { notes++; } };
  C.cityEcon.count = () => bag;
  C.cityEcon.take = (name,n) => {
    assert.equal(name, "C4 Charge"); assert.equal(n,1);
    if (!bag) return false;
    bag--; spent++; return true;
  };
  C.contactBreach = (x,y,z,opts) => blasts.push({x,y,z,opts});
  C.cityDamageCar = C.cityCarImpact = C.cityShatter = C.cityCrime = C.cityAlarm = null;
  C.worldActors = () => actors;
  C.player.pos = new T.Vector3();
  C.camera.position.set(0, 1.45, 0);
  C.cam = {yaw:0,pitch:0};
  C.floorAt = () => 0;
  C.colliders = [];
  for (const f of ["core/losgrid", "systems/surfacehit", "systems/helditem_model", "weapons/appearances/c4", "weapons/munitions", "city/explosives", "systems/helditems"]) W.load("src/" + f + ".js");
  const H = C.heldItem, step = dt => { C.game.elapsed += dt; updates.get(51.9)(dt); updates.get(53.7)(dt); };
  C.game.elapsed = 1;
  step(.01);
  function reset(n = 1) {
    H.clear(); C.cityClearC4(); bag = n; spent = 0;
    blasts.length = actors.length = C.colliders.length = 0;
    C.cam.pitch = C.cam.yaw = 0; C.fps = null; C.player.pos.set(0,0,0);
    C.camera.position.set(0,1.45,0); C.camera.rotation.set(0,0,0);
  }
  function brick() {
    let found;
    C.scene.traverse(o => { if (o.name === "c4_brick" && o.userData.c4Placed) found = o; });
    assert.ok(found, "missing charge");
    return found;
  }
  const world = m => m.getWorldPosition(new T.Vector3());
  const normal = m => new T.Vector3(0,1,0).applyQuaternion(m.getWorldQuaternion(new T.Quaternion()));
  // A tap with a valid ghost used to vanish. Hold must consume the same
  // input only once, even on a frame boundary and with multiple charges.
  for (const hold of [false, true]) {
    reset(2); C.colliders.push(wall(-.32));
    assert.ok(H.select("c4")); step(.01); assert.equal(H.ghost()?.kind, "wall");
    H.use(true); step(hold ? .51 : .03); H.use(false);
    if (!hold) { step(.05); assert.equal(spent,0); }
    for (let i = 0; i < 70; i++) step(1/60);
    assert.equal(spent,1); assert.equal(C.cityC4Planted(),1);
    near(world(brick()).z, -.32 + .038); near(normal(brick()).z,1);
  }
  assert.equal(notes,1);
  const landings = [];
  for (const hz of [12, 24, 30, 60, 120]) {
    reset(); assert.ok(H.select("c4"));
    H.use(true); H.use(false);
    for (let i = 0; i < hz; i++) step(1/hz);
    assert.equal(spent, 1); assert.equal(H.current(), "detonator");
    const p = world(brick()); near(p.y,.038,.001);
    near(p.z, -.55 - 13 * (2.2 + Math.sqrt(2.2**2 + 36*1.45)) / 18, .012);
    landings.push(+(-p.z).toFixed(3));
    H.use(true); H.use(false); step(.12); step(.12);
    assert.equal(C.cityC4Planted(),0); assert.equal(blasts.length,1); assert.equal(blasts[0].opts.contact, false);
    reset(); C.colliders.push(wall(-3.45));
    const group = new T.Group(); group.position.z = -3.8; C.scene.add(group); actors.push({ group });
    assert.ok(C.cityC4Throw());
    for (let i = 0; i < hz; i++) step(1/hz);
    near(world(brick()).z,-3.45 + .038); near(normal(brick()).z,1);
    assert.equal(brick().parent,C.scene);
    C.cityC4Detonate(); step(.1);
    assert.equal(blasts[0].opts.contact,true); near(blasts[0].opts.normal.z,1);
    C.scene.remove(group);
  }
  // Crossing a doorway and hitting its leaf beats an actor just behind it.
  reset();
  const door = { pivot: new T.Group(), wx:0, wz:-3.4, w:1.2, inx:0, inz:-1 };
  C.colliders.push({ ...wall(-3.4), _street: door });
  C.cityC4Throw(); step(.4);
  assert.equal(door._charge,true);
  C.cityC4Detonate(); step(.07);
  assert.equal(door._charge,false); assert.equal(door.demolished,true);
  assert.equal(blasts[0].opts.door,true);
  // A body contact keeps the outward normal when its owner turns.
  reset();
  const person = new T.Group(); C.scene.add(person); person.position.z = -4;
  actors.push({ group:person }); C.cityC4Throw(); step(.4);
  assert.equal(brick().parent,person); near(normal(brick()).z,1);
  person.rotation.y = Math.PI/2; person.position.x = 3; step(.02);
  near(normal(brick()).x,1); near(world(brick()).x, 3+.24+.038);
  C.cityClearC4(); C.scene.remove(person);
  // A mesh-only obstruction is closer than the broad collider behind it.
  reset();
  C.colliders.push(wall(-4));
  const thin = new T.Mesh(new T.BoxGeometry(4,4,.012), new T.MeshLambertMaterial());
  thin.position.set(0,1,-2.006); C.scene.add(thin);
  C.cityC4Throw(); C.scene.updateMatrixWorld(true);
  assert.equal(C.surfaceIndexBuildNow(),1, "only the thin wall belongs in the static index");
  step(.4); near(world(brick()).z,-2+.038);
  C.scene.remove(thin); C.surfaceIndexReset();
  // Camera pitch shortens horizontal speed. Running carries through the release.
  for (const fp of [true, false]) {
    reset(); C.fps = {active:fp, fp:.65}; C.cam.pitch = fp ? 0 : -.65;
    C.player.vel = { vx: 4, vz: -2 };
    C.cityC4Throw(); step(.1); const p = world(brick());
    near(p.x,.24); near(p.z,-.55 - (13*Math.cos(.65)+1.2)*.1);
    near(p.y,1.45 + (13*Math.sin(.65)+2.2)*.1 - .09);
    C.player.vel = null;
  }
  // A moving, turned vehicle gets the brick on its mesh, follows turns
  // and translation, and reports exactly one blast from the new position.
  for (const hz of [15,60,120]) {
    reset(); const car = W.make(W.models.find(m => m.style === "vista"), -1.9,-5);
    car.heading = car.group.rotation.y = Math.PI/2; car.vx = 6;
    C.cam.pitch = .15;
    assert.ok(C.cityC4Throw());
    for (let i=0; i<hz; i++) { car.pos.x += car.vx/hz; step(1/hz); }
    const m = brick(); assert.equal(m.parent,car.group);
    const local = m.position.clone();
    assert.ok(Math.abs(local.x) > .55 && Math.abs(local.x) < 1.1);
    car.pos.set(4,.3,-9); car.group.rotation.set(.12,-.6,.25); step(.02);
    const p = car.group.localToWorld(local);
    near(p.distanceTo(world(m)),0);
    C.cityC4Detonate(); step(.08);
    assert.equal(blasts.length,1); assert.equal(blasts[0].opts.contact,true);
    for (const axis of ["x","y","z"]) near(blasts[0][axis],p[axis]);
    assert.equal(m.parent,null); W.scrap(car);
  }
  // A wing crossing the throw has no solid below it, despite a broad
  // walking blocker. Take its velocity from the flight controller.
  for (const hz of [15,60,120]) {
    reset();
    const group=new T.Group(); group.position.set(-1.5,0,-4); C.scene.add(group);
    const plate=new T.Mesh(new T.BoxGeometry(3,.55,.05),new T.MeshBasicMaterial());
    plate.position.y=1.2; group.add(plate);
    const collider={...wall(-1),veh:group};
    C.colliders.push(collider);
    const host={kind:"plane",group,pos:group.position,collider,footW:8,footL:14};
    C.cityMilitaryVehicles=[host];
    const craft=group.userData.craft={vx:6,vy:.6,vz:0};
    assert.equal(H.surface({x:0,y:.55,z:0},{x:0,y:0,z:-1},6),null);
    assert.ok(C.cityC4Throw());
    for(let i=0;i<hz;i++){group.position.x+=6/hz; group.position.y+=.6/hz; step(1/hz);}
    const charge=brick();
    assert.equal(charge.parent,group);
    near(charge.position.z,.025+.038);
    let hits=0;
    C.airCraftDamage=(target)=>{assert.equal(target,craft);hits++;};
    C.cityC4Detonate(); step(.1);
    assert.equal(hits,1); assert.equal(blasts.length,1);
    C.airCraftDamage=null; C.cityMilitaryVehicles=[]; group.removeFromParent();
  }
  // Hovering over an empty roof-height box would miss this bonnet by ~50 cm.
  reset(); const car = W.make(W.models[3],0,-2.8);
  C.camera.rotation.x = -.64;
  H.select("c4"); step(.02); const pl = H.ghost();
  assert.equal(pl?.ref,car); assert.ok(pl.pos.y < 1.22);
  H.use(true); step(.51); H.use(false); const m = brick();
  near(world(m).distanceTo(new T.Vector3().copy(pl.pos)),0);
  near(normal(m).dot(pl.normal),1);
  const heldAt = world(m);
  car.group.remove(m); W.scrap(car); car.group = null; step(.01);
  near(world(m).distanceTo(heldAt),0);
  for(let i=0;i<60;i++) step(1/60);
  near(world(m).y,.038,.001);
  // A long empty-air release throws. Losing a held item cancels pending windup.
  reset(2); H.select("c4"); H.use(true); step(.56); H.use(false); step(.14); assert.equal(spent,1);
  step(.5); H.use(true); H.use(false); H.clear(); step(.14); assert.equal(spent,1);
  // The held prop leaves the hand on the release frame. The throw
  // animation keeps the hand open without showing a duplicate charge.
  for (const fp of [true, false]) {
    reset(); const arm = [], hand = {};
    C.fps = {active:fp}; C.playerChar = { group:new T.Group(), body:new T.Group() };
    C.carry = Object.assign((ch,obj) => { hand.obj = obj; return hand; }, { has:(ch,o) => hand.obj === o, of:() => null, busy:() => false, toward:() => true, drop:() => { hand.obj = null; } });
    C.charArmTo = (ch,p) => arm.push(p.clone());
    H.select("c4"); H.use(true); H.use(false); step(.03); const held = hand.obj;
    assert.equal(held.visible,true);
    step(.13);
    assert.equal(held.visible,false);
    assert.equal(spent,1); assert.equal(hand.pose,"relaxed");
    if (fp) assert.ok(hand.move && !arm.length);
    else assert.ok(arm.length >= 2 && arm[1].distanceTo(arm[0]) > .1);
    H.clear(); step(.01); assert.equal(hand.obj,null);
    C.playerChar = C.charArmTo = C.carry = null;
  }
  // A remote pulse does not interrupt the flight until the blast frame.
  reset(); C.cityC4Throw(); step(.1);
  const before = world(brick()).z;
  C.cityC4Detonate(); step(.12); near(blasts[0].z, before - .65);
  reset(6); for(let i=0;i<5;i++) assert.ok(C.cityC4Throw());
  assert.equal(C.cityC4Throw(),false); assert.equal(spent,5);
  C.game.elapsed=0; step(.01); assert.equal(C.cityC4Planted(),0);
  console.log(phone ? "phone" : "desktop", { landings, passed: true });
}
