// Restore a real wall on a late stream, then hit it again after the cut settles.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const code = readFileSync(new URL('../src/city/collapse.js', import.meta.url), 'utf8');
for (const deviceClass of ['phone', 'desktop']) {
  const events = [], pos = new THREE.Vector3(4, 0, 6.8);
  const C = {
    CONFIG: {}, deviceClass, game: {mode: 'city'}, scene: new THREE.Scene(),
    colliders: [], platforms: [], city: {arena: {lots: []}},
    player: {pos}, cityPeds: [{pos}], cityCars: [{pos, group: new THREE.Group()}],
    cityDustKick: () => events.push('dust'),
    cityHurtPlayer: () => events.push('player'), cityKillPed: () => events.push('ped'),
    overrun: {fall() { events.push('car'); return true; }},
    crowds: {crush: () => events.push('crowd')},
    debris: {disturb: () => events.push('disturb'), chips: () => events.push('chips')}
  };
  const warnings = [];
  runInNewContext(code, {window: {CBZ: C}, THREE, performance, Float32Array, Int8Array, Int16Array, Uint8Array, Uint16Array,
    console: {...console, warn: (...args) => warnings.push(args.join(' '))}});
  const group = new THREE.Group(), mat = new THREE.MeshLambertMaterial();
  C.scene.add(group);
  const b = {group, ox: 0, oz: 0, w: 18, d: 14, storeys: 8, FH: 3.2, h: 25.6,
    colliders: [], windows: [], platforms: [], wallColor: 0xae7643};
  group.userData.bld = b;
  C.city.arena.lots.push({building: b, cx: 0, cz: 0});
  function panel(x, y, z, w, h, d) {
    const ref = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    ref.position.set(x, y, z);
    group.add(ref);
    const col = {minX:x-w/2, maxX:x+w/2, minZ:z-d/2, maxZ:z+d/2, y0:y-h/2, y1:y+h/2, ref};
    b.colliders.push(col);
    C.colliders.push(col);
  }
  for (let l = 0; l < b.storeys; l++) {
    for (const s of [-1, 1]) {
      panel(0, l*3.2+1.6, 6.85*s, 18, 3.2, .3);
      panel(8.85*s, l*3.2+1.6, 0, .3, 3.2, 14);
    }
    panel(0, (l+1)*3.2-.1, 0, 18, .2, 14);
  }
  const K = C.collapse, dir = {x: 0, y: 0, z: 1};
  const cut = (x, y, r, e, o) => K.damage(b, {x, y, z: 7}, r, e, dir, o);
  function settle() {
    for (let i = 0; i < 180; i++) K.update(.05);
    assert.deepEqual(warnings, []);
  }
  function wall(x, y, solid) {
    const blocked = C.colliders.some(c => c.minX <= x && c.maxX >= x &&
      c.minZ <= 6.85 && c.maxZ >= 6.85 && c.y0 < y && c.y1 > y);
    assert.equal(blocked, solid, 'collision at '+x+','+y);
    C.scene.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(x,y,8), new THREE.Vector3(0,0,-1), 0, 1.5);
    const visible = [];
    C.scene.traverseVisible(m => { if (m.isMesh) visible.push(m); });
    assert.equal(ray.intersectObjects(visible, false).length > 0, solid, 'mesh at '+x+','+y);
  }
  wall(-4, 2, true);
  assert.ok(cut(-4, 2, 1, 5, {historical:true, direct:true, W:2}).queued);
  assert.equal(C.scene.getObjectByName('collapseCard'), undefined);
  settle();
  wall(-4, 2, false);
  wall(4, 2, true);
  cut(-4, 24, 1, 5, {historical:true, direct:true, W:2});
  settle();
  wall(-4, 24, false);
  assert.ok(K.stats().refines > 0);
  cut(4, 2, 5, 600, {historical:true, direct:true, W:10});
  settle();
  wall(4, 2, false);
  assert.ok(K.stats(b).standingMass < 1);
  const S = b.colliders[0]._cbzS;
  assert.equal(S.active, 0);
  assert.equal(S.acts.length, 0);
  cut(0, 4, 2, 30, {historical:true});
  cut(1, 4, 2, 1.1, {historical:true, frac:true});
  settle();
  assert.equal(K.active(), 0);
  assert.equal(K.stats().bodiesMade, 0);
  assert.equal(K.stats().pieces, 0);
  assert.equal(S.active, 0);
  assert.deepEqual(events, []);
  // One profile stays in the original shell, one streams out and reloads.
  if (deviceClass === 'desktop') {
    group.userData._cbzFreed = true;
    C.scene.remove(group);
    K.update(.05);
    assert.equal(K.stats().structures, 0);
    C.camera = {position: pos};
    b.group = new THREE.Group();
    b.group.userData.bld = b;
    for (const c of b.colliders) b.group.add(c.ref);
    C.scene.add(b.group);
    C.colliders = b.colliders.slice();
    settle();
    assert.ok(K.isFractured(b));
    assert.deepEqual(events, []);
    wall(-4, 2, false);
    wall(-4, 24, false);
    wall(4, 2, false);
    assert.equal(K.stats().bodiesMade, 0);
  }
  // The next live hit must still drive the ordinary load solver and debris.
  cut(0, 2, 10, 1500, {direct:true, W:10});
  settle();
  assert.ok(K.stats().blasted > 0);
  assert.ok(K.stats().bodiesMade > 0);
  for (const event of ['disturb', 'crowd', 'ped', 'player', 'car']) {
    assert.ok(events.includes(event), deviceClass+' missing live '+event);
  }
  console.log('PASS', deviceClass, 'historical holes and silent physics, fresh hit removed', K.stats().blasted, 'cells');
}
