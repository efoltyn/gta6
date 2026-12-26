// node tools/test-street-window.mjs [Frontier] [--desktop]
import { loadGame } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const frontier = process.argv.includes('Frontier'), device = process.argv.includes('--desktop') ? 'desktop' : 'phone';
const { CBZ:C, THREE:T, print } = loadGame({ frontier, device });
Object.assign(C.game, {mode:'city', state:'playing'});
const root = new T.Group();
C.scene.add(root); C.city.arena = {root, lots:[], roads:[], groundHeightAt:()=>0};
C.player.pos.set(6, .2, 5); C.camera.position.copy(C.player.pos); C.cityWorldEnsure();
const car = (name, x=2, heading=0) => C.cityMakeCar(x, 5, heading, false, C.cityEcon.carByName(name), .6);
const rig = c => c.group.userData.carVisual._cbzDoorRig;
const glass = (c, id) => C.carDoorGroup(c,id).children.find(o => o.userData.carGlass);
const update = C.updaters.find(u=>u.order===38.43).fn;
const occupants = C.updaters.find(u=>u.order===38 && String(u.fn).includes("syncOccupants")).fn;
const advance = n => { for (let i=0;i<n;i++) update(1/60); };
function top(m) {
  const p = m.geometry.attributes.position;
  let y = -Infinity;
  for (let i=0;i<p.count;i++) y = Math.max(y, p.getY(i));
  return y;
}
const a = car('Bison Vista'), b = car('Bison Vista', -4, Math.PI/2);
const r = rig(a);
assert.ok(C.cityDriverWindowAvailable(a));
assert.equal(r._made, false, 'candidate check must not allocate live doors');
assert.equal(C.cityDriverWindowAvailable(car('Falcone Lido', -10)), false);
assert.equal(C.cityDriverWindowAvailable(car('Metro Cab', -15)), false);
const m = glass(a,'FL'), opposite = glass(a,'FR'), original = m.geometry, upper = top(m);
assert.equal(glass(b,'FL').geometry,original);
const ray = (dy,side=1) => C.carGlassRay(a,a.pos.x+side*3,a.pos.y+dy,a.pos.z+.14,-side,0,0,0);
const before = ray(1.18);
assert.equal(before?.paneIn, 'door_FL'); assert.equal(before.brokenIn,false);
assert.ok(C.cityDriverWindow(a,true));
assert.ok(C.cityDriverWindow(a,true));
assert.ok(r.split && r.shut.every(m=>!m.visible));
const seat = a.occ.seats[0], driver = seat.ped;
assert.ok(driver && driver.inCar===a && driver.group.parent===a.group.userData.carVisual);
assert.equal(Number(!!driver.group.visible) + Number(!!seat.blob.visible),1);
occupants(1/60);
assert.equal(Number(!!driver.group.visible) + Number(!!seat.blob.visible),1);
driver._tailorJ?.finish();
occupants(1/60);
assert.ok(driver.group.visible && !driver._spawnHidden && driver.char.sitting && !seat.blob.visible);
const heights = [upper]; let peak = 0;
for (let i=1; i<=65; i++) {
  C.npcLife.syncAttached(driver,1/60);
  advance(1);
  peak = Math.max(peak,driver.char.neck.rotation.y);
  if (i%10===0 && i<=40) heights.push(top(m));
  if (i===28) {
    assert.equal(ray(1.18).brokenIn,true);
    assert.equal(ray(1.07).brokenIn,false);
  }
}
assert.ok(heights.every((y,i)=>i===0 || y<heights[i-1]));
assert.ok(peak>.8 && driver.char.neck.rotation.x>.08);
assert.ok(!m.visible && opposite.visible && top(glass(b,'FL'))===upper && !rig(b).split);
assert.ok(ray(1.18).brokenIn && !ray(1.18).brokenOut);
assert.ok(ray(1.18,-1).brokenOut && !ray(1.18,-1).brokenIn);
assert.equal(C.carGlass.isBroken(a,'door_FL'),false);
assert.ok(C.cityDriverWindow(a,false));
advance(25); assert.ok(m.visible && top(m)<upper);
advance(36); assert.equal(m.geometry,original); assert.ok(!r.split && r.shut.every(m=>m.visible));
assert.equal(driver.char.neck.rotation.y,0); assert.equal(ray(1.18).brokenIn,false);
// Heading is +X. The other car at +Z sees the passenger side.
assert.ok(C.cityDriverWindow(b,true,{pos:{x:b.pos.x,z:b.pos.z+3}}));
advance(22);
assert.ok(top(glass(b,'FR'))<upper && top(glass(b,'FL'))===upper);
assert.ok(b.npcDriver.char.neck.rotation.y<-.6);
assert.ok(C.cityDriverWindow(b,false)); advance(30); assert.ok(!rig(b).split);
// A hinge opening while the glass is moving must keep the doors live.
assert.ok(C.cityDriverWindow(a,true)); advance(18);
C.carDoorPose(a,'FL',.45); advance(30); assert.ok(r.split && m.visible && m.geometry===original);
C.carDoorPose(a,'FL',0); assert.ok(!r.split);
// Breaking the pane mid-stroke cancels the motor and never resurrects glass.
assert.ok(C.cityDriverWindow(a,true)); advance(17);
assert.ok(C.carGlass.hit(a,{pane:'door_FL',forceShatter:true}).broken);
advance(1); assert.equal(C.cityDriverWindowAvailable(a),false);
assert.ok(r.split && !m.visible && m.geometry===original);
C.carGlass.resetCar(a); assert.ok(C.cityDriverWindowAvailable(a));
assert.ok(C.cityDriverWindow(a,true)); advance(36);
root.remove(a.group); advance(1);
assert.ok(!r.split && m.visible && m.geometry===original);
print({frontier, device, heights, peak, driver:driver.name, glass:'both sides, rays, cancel, break, repair'});
