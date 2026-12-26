#!/usr/bin/env node
// Run with --phone and/or --frontier to exercise the deferred build and both games.
// No browser, fixture meshes, screenshot comparisons or simulated flight inputs.
import assert from 'node:assert/strict';
import { loadGame } from './lib/city-node.mjs';

const device = process.argv.includes('--phone') ? 'phone' : 'desktop';
const frontier = process.argv.includes('--frontier');
const { CBZ: C, THREE: T, print } = loadGame({ device, frontier });
const AF = C.airframes, K = C.airportKit;
const near = (a, b, tolerance = 1e-5) => Math.abs(a - b) < tolerance;
const v = (...p) => new T.Vector3(...p);
const forward = v(0, 0, 1), above = v(0, 1, 0), down = v(0, -1, 0), aft = v(0, 0, -1);
const ray = (meshes, start, dir, distance) => new T.Raycaster(start, dir, 0.001, distance).intersectObjects(meshes, false)[0];
const ids = ['narrowbody', 'widebody', 'turboprop', 'bizjet', 'single'];
print(frontier ? 'Frontier' : 'Gang City', device);
for (const id of ids) {
  const g = AF.build(id);
  C.scene.add(g);
  AF.lodTick(0.4, v(0, 0, 0));
  g.updateMatrixWorld(true);
  const rig = AF.rig(g), cabin = AF.cabin(g), floor = cabin.floorTop;
  const hull = rig.meta.body;
  // A double-sided test would hide an inside-out nacelle. Leave materials
  // at their actual runtime side and probe each outer shell from outside.
  const radius = {bizjet:.56,narrowbody:.98,widebody:1.52}[id];
  if (radius) {
    assert.equal(rig.fans.length,2);
    const paint=[], blades=[];
    g.traverseVisible(o=>{
      if (!o.isMesh) return;
      if (o.userData.mk==='paint') paint.push(o);
      if (o.userData.mk==='blade') blades.push(o);
    });
    for (const fan of rig.fans) {
      const at = fan.getWorldPosition(v());
      const sign = Math.sign(at.x);
      for(const station of [0,.9,1.85,2.53]) for(const dy of [-.54,0,.54]){
        const origin=at.clone().addScaledVector(v(2*sign,dy,-station),radius);
        const hit=ray(paint,origin,v(-sign,0,0),1.35*radius);
        assert.ok(hit && hit.face.normal.x*sign>.5,id+' exposed core at '+station);
      }
      const face=ray(blades,at.clone().addScaledVector(v(.05,0,2),radius),aft,2.25*radius);
      assert.ok(face && face.distance<2*radius,id+' missing spinner');
    }
    print(id,'both nacelles passed 24 exterior rays and two front spinner checks');
  }
  let previous = Infinity;
  for (let i = 0; i <= hull.last * 60; i++) {
    const z = hull.st(i / 60).z;
    assert(z < previous, id + ' reversed fuselage segment');
    assert(near(hull.st(hull.uOfZ(z)).z, z, 0.005), id + ' hull lookup drift');
    previous = z;
  }
  if (id === 'single') {
    AF.hideDeck(g, true);
    const cockpit = [], pilot = cabin.pilots[0];
    g.traverseVisible(o => { if (o.isMesh && o.userData.mk !== 'glass') cockpit.push(o); });
    const eye = v(pilot.x, pilot.y + 0.72, pilot.z + 0.1);
    const towardSpinner = v(0, 1.26, hull.z0 + 0.1).sub(eye).normalize();
    const hit = ray(cockpit, eye, towardSpinner, 2.4);
    assert.equal(hit?.object.name, 'af:mesh:int:panel', 'pilot sees spinner through cowling');
    AF.hideDeck(g, false);
  }
  const meshes = [], sides = new Map();
  let bytes = 0, count = 0;
  g.traverse(o => {
    if (!o.isMesh) return;
    count++;
    bytes += o.geometry.index?.array.byteLength || 0;
    for (const a of Object.values(o.geometry.attributes)) bytes += a.array.byteLength;
  });
  g.traverseVisible(o => {
    if (!o.isMesh) return;
    // Count back faces too. Seeing open sky from OUTSIDE the canopy
    // is not a usable result even though the ray hits no opaque wall.
    if (!sides.has(o.material)) sides.set(o.material, o.material.side);
    o.material.side = T.DoubleSide;
    meshes.push(o);
  });
  assert(count <= 66, id + ' draw budget');
  const dist = [];
  for (const pilot of cabin.pilots) {
    const eye = v(pilot.x, pilot.y + 0.72, pilot.z + 0.1);
    const view = ray(meshes, eye, forward, 3), roof = ray(meshes, eye, above, 2);
    assert.equal(view?.object.userData.mk, 'glass', id + ' pilot behind windshield');
    const approach = v(0, -Math.tan(5 * Math.PI / 180), 1).normalize();
    const path = new T.Raycaster(eye, approach, 0.001, id === 'single' ? 2.2 : 5).intersectObjects(meshes, false);
    assert(path.length && path.every(hit => hit.object.userData.mk === 'glass'), id + ' obstructed approach view');
    assert(view.distance > 0.18 && roof?.distance > 0.18, id + ' pilot clearance');
    dist.push(+view.distance.toFixed(2));
  }
  const pads = meshes.filter(o => o.userData.mk === 'fabric' || o.userData.mk === 'leather');
  for (const seat of cabin.seats) {
    const contact = ray(pads, v(seat.x, seat.y + 0.03, seat.z), down, 0.055);
    assert(contact && near(contact.point.y, seat.y, 0.013), id + ' unsupported seat ' + JSON.stringify(seat));
  }
  if (cabin.walk) {
    const { aisles, wall, aft: end, sections } = cabin.walk;
    for (const lane of aisles) {
      for (const offset of [-0.2, 0, 0.2]) for (const y of [0.58, cabin.walk.cameraTop || 1.62]) {
        const hit = ray(meshes, v(lane + offset, floor + y, wall - 0.31), aft, wall - end - 0.64);
        assert(!hit, id + ' obstructed aisle ' + [lane, offset, y, hit?.object.name, hit?.point.z]);
      }
    }
    if (id === 'widebody') {
      assert.equal(aisles.length, 2);
      assert.equal(sections.length, 3);
      for (const d of [20.2, 38.1]) {
        const z = rig.meta.body.z0 - d;
        assert(!ray(meshes, v(-2.25, floor + 0.67, z), v(1, 0, 0), 4.5), 'blocked exit at ' + d);
      }
    }
    if (id === 'bizjet') {
      for (const seat of cabin.seats) {
        if (seat.z < 1) assert(Math.sin(seat.heading) > 0.99, 'divan faces outboard');
        else assert(Math.cos(seat.heading) * (3.21 - seat.z) > 0, 'club seat faces away from table');
      }
    }
  }
  for (const [key, door] of Object.entries(rig.doors)) {
    const { spec, node } = door;
    const leaf = spec.kind === 'plug' ? node.children[0] : node;
    const bounds = () => new T.Box3().setFromObject(leaf, true);
    const closed = bounds();
    AF.poseDoor(g, key, 1);
    g.updateMatrixWorld(true);
    const opened = bounds();
    if (spec.kind === 'plug') {
      assert(opened.min.z > spec.z + spec.w / 2, id + ' L1 leaf still blocks the door');
    } else if (spec.kind === 'airstair') {
      assert(opened.min.y >= 0 && opened.min.y < 0.06, id + ' stair/apron contact');
      const levels = new Set();
      node.traverse(o => {
        if (!o.isMesh || o.userData.mk !== 'dark') return;
        const { position, normal } = o.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
          if (v().fromBufferAttribute(normal, i).transformDirection(o.matrixWorld).y < 0.999) continue;
          levels.add(v().fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).y.toFixed(2));
        }
      });
      assert(levels.size >= 5, id + ' horizontal treads');
    } else {
      assert((spec.side > 0 ? opened.max.x - closed.max.x : closed.min.x - opened.min.x) > 0.45, id + ' door opens inward');
    }
    for (const h of spec.kind === 'car' ? [0.52, 0.7] : [0.36, 0.8, 1.18]) {
      const start = v(spec.side * (Math.abs(spec.skinX) - 0.29), spec.sillY + h, spec.z);
      const wall = ray(meshes, start, v(spec.side, 0, 0), 0.56);
      assert(!wall, id + ' door blocked by ' + wall?.object.name + ' at ' + h);
    }
    AF.poseDoor(g, key, 0);
    g.updateMatrixWorld(true);
    assert(bounds().min.distanceTo(closed.min) < 1e-5, id + ' door slipped on return');
  }
  for (const [material, side] of sides) material.side = side;
  print(id, { seats: cabin.seats.length, windshieldMetres: dist, meshes: count, bytes });
  AF.dispose(g);
  g.removeFromParent();
}

// Exercise the actual +X airport wrapper and interaction callback. The middle
// block must stop a player, each aisle must work, and crossing is possible at L2.
C.game.mode = 'city';
const g = K.widebody(0, 0, 0), cab = g.userData.cabin;
K.boardable(g, 0, 0, 0, 6, 62, 'Airliner');
const rec = K.record(g);
const tick = C.updaters.find(x => x.order === 55.2 && x.fn.toString().includes('cabinZones')).fn;
let board;
C.interactions.register = (_, action) => { if (action.id === 'airliner_board') board = action; };
tick(1 / 60);
assert(board.onSelect(rec));
for (let i = 0; i < 45; i++) tick(1 / 60);
assert(C.cityCabinAboard(rec));
const walk = (steps, dx, dz) => {
  for (let i = 0; i < steps; i++) {
    C.player.pos.x += dx;
    C.player.pos.z += dz;
    tick(1 / 60);
  }
  return C.cityCabinPlace(rec);
};
const begin = cab.walk.sections[0];
assert(near(walk(12, -0.1, 0).x, begin.b), 'walked through middle seats');
walk(6, 0, -0.1);
assert(walk(20, -0.1, 0).x < begin.b - 1.9, 'port aisle blocked');
assert(walk(15, 0, 0.1).z < -0.8, 'crossed centre bank');
const gap = walk(76, -0.1, 0);
assert(gap.x < begin.a && gap.x > cab.walk.sections[1].b);
assert(walk(18, 0, 0.1).z > 0.8, 'cross aisle blocked');
assert(walk(48, -0.1, 0).x < cab.walk.sections[1].b - 1, 'starboard aisle blocked');
print('PASS: physical seating, pilot views, doors, boarding, both aisles and L2 crossover');
