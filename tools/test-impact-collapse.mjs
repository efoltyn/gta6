// Exercise the real city impact bus, mesh cutter and load solver without WebGL.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const C = { CONFIG:{CITY_DEMOLITION:true}, game:{mode:'city'}, scene:new THREE.Scene(),
  colliders:[], platforms:[], city:{arena:{lots:[]}} };
for (const module of ['weapons/munitiontable','systems/breach','city/collapse','city/structural','systems/impactbus']) {
  runInNewContext(readFileSync(new URL('../src/'+module+'.js',import.meta.url),'utf8'),
    {window:{CBZ:C}, THREE, performance, console}, {filename:module});
}
const group=new THREE.Group();
C.scene.add(group);
const b={group,ox:0,oz:0,w:18,d:14,storeys:4,FH:3.2,h:12.8,colliders:[],windows:[],platforms:[],wallColor:0xae7643};
group.userData.bld=b;
C.city.arena.lots.push({building:b,cx:0,cz:0});
const mat=new THREE.MeshLambertMaterial({color:b.wallColor});
function panel(x,y,z,w,h,d){
  const ref=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  ref.position.set(x,y,z);
  group.add(ref);
  const col={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,y0:y-h/2,y1:y+h/2,ref};
  b.colliders.push(col);C.colliders.push(col);
}
for(let level=0;level<4;level++){
  for(const sign of [-1,1]){
    panel(0,level*3.2+1.6,6.85*sign,18,3.2,.3);
    panel(8.85*sign,level*3.2+1.6,0,.3,3.2,14);
  }
  panel(0,(level+1)*3.2-.1,0,18,.2,14);
}
let fx;
C.cityExplosion=C.cityAirstrikeExplosion=(x,z,o)=>{fx=o;};
const tick=()=>{for(let i=0;i<60;i++) C.collapse.update(.05);};
C.detonate(0,2,7,'shell',{noDamage:true});
C.detonate(0,2,7,'missile',{airburst:true,noDamage:true});
assert.equal(C.collapse.stats(b),null);
assert.equal(C.structure.impactSurface(0,30,7,1,{}),null);
assert.equal(C.structure.impactSurface(30,1,7,1,{}),null);
C.detonate(-4,2,7,'shell',{});
assert.ok(fx.noWallCarve && fx.surfNormal.z===1);
tick();
const first=C.collapse.stats(b);
assert.ok(first.ready && first.blasted>0 && first.standingMass>.5);
const blocked=x=>C.colliders.some(c=>c.minX<=x && c.maxX>=x && c.minZ<=6.85 && c.maxZ>=6.85 && c.y0<2 && c.y1>2);
assert.equal(blocked(-4),false);
assert.equal(blocked(6),true);
C.detonate(6,2,7,'missile',{});
tick();
const second=C.collapse.stats(b);
assert.ok(second.standingMass<first.standingMass && second.blasted>first.blasted);
assert.equal(blocked(6),false);
assert.equal(C.collapse.stats().cuts,1);
console.log('PASS • shell then missile',first.blasted,second.blasted,'cells lost',first.standingMass,second.standingMass,'mass remaining');

// The same blast above a crate should miss it. A low hit should hand the
// original instance to the debris system and remove it only once.
runInNewContext(readFileSync(new URL('../src/city/props.js',import.meta.url),'utf8'),
  {window:{CBZ:C, THREE},console, performance},{filename:'city/props'});
const crate=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat);
const item={x:0,y:0.5,z:0,sy:1};
let gone=false, fragments=0;
C.detailKit={
  instancesNear:()=>gone?[]:[{batch:{geo:crate.geometry},item,d:0,name:'crate',i:0}],
  instanceMesh:()=>crate, hideInstance:()=>{gone=true;}
};
C.debris={shatter:g=>{if(g.children[0]===crate) fragments++;}};
assert.equal(C.cityPropsBlast(0,30,0,10,2).broken,0);
assert.equal(C.cityPropsBlast(0,1,0,10,2).broken,1);
assert.equal(C.cityPropsBlast(0,1,0,10,2).broken,0);
assert.equal(fragments,1);
console.log('PASS • elevated miss and direct crate break');

// Use the actual segment test with a thin partition between two samples.
// The nearest surviving box wins even if the grid returns it last.
const aircraft=readFileSync(new URL('../src/city/aircraft.js',import.meta.url),'utf8');
const world={colliders:[{minX:-1,maxX:1,minZ:1,maxZ:1.2},{minX:-1,maxX:1,minZ:4,maxZ:4.1}]};
const sweep=runInNewContext(aircraft.slice(aircraft.indexOf('  const _sl ='),aircraft.indexOf('  // the first building or the ground'))+
 aircraft.slice(aircraft.indexOf('  function firstBlocker('),aircraft.indexOf('  const _tmpBox =',aircraft.indexOf('  function firstBlocker(')))+
 '\nfirstBlocker',{CBZ:world});
assert.ok(Math.abs(sweep(0,1,5,0,1,0)-.18)<1e-8);
world.colliders[1]._cbzGone=true;
assert.ok(Math.abs(sweep(0,1,5,0,1,0)-.76)<1e-8);
assert.equal(sweep(2,1,5,2,1,0),Infinity);
console.log('PASS • thin partition, open breach and clear path');

// Optionally gate the live report too. A zero ledger value alone missed a
// visible five-storey shell of window interiors in the first captures.
if (process.argv[2]) {
  const report=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const shots={};
  for (const {id,before,after} of report.captures) {
    assert.ok(before.ok && after.ok,id);
    assert.deepEqual(after.cam,before.cam);
    assert.deepEqual(after.lot,before.lot);
    shots[id]=after;
  }
  const {opening,missile,settled}=shots;
  assert.equal(opening.hits[0][3],'shell');
  assert.equal(missile.hits[1][3],'hellfire');
  for(const [x,y,z] of missile.hits.slice(0,2)) {
    assert.ok(Math.abs(x-opening.lot[0])<=opening.lot[2]/2 && y>0 && y<4);
    assert.ok(Math.abs(z-opening.lot[1]-opening.lot[3]/2)<0.5);
  }
  assert.ok(opening.metrics.standing>50 && opening.metrics.standing<100);
  assert.ok(missile.metrics.standing<opening.metrics.standing);
  assert.ok(settled.metrics.standing<3 && settled.metrics.pieces>0);
  // A zero ledger value alone cannot prove that visible geometry fell.
  const falling=[shots.fall,shots.drop];
  assert.ok(falling.some(a=>a.bodies.some(body=>body.vy < -1)), 'No downward motion');
  assert.ok(falling.some(a=>a.remnants.some(box=>box[1]>8)), 'No elevated sections');
  assert.equal(shots.breach.rooms,0);
  assert.equal(settled.rooms,0);
  assert.equal(settled.farCopy,false,'An intact distance model covers the rubble');
  assert.equal(settled.unsupported,0);
  assert.deepEqual(settled.prop,{type:'lamp',missed:true,broken:true});
  console.log('PASS • street lamp survives elevated blast and breaks on direct hit');
  const top=Math.max(0,...settled.remnants.map(a=>a[1]));
  assert.ok(top>0,'No settled structural geometry');
  assert.ok(top<settled.lot[4]*3.2*.5,'Detached geometry still stacked to '+top+' m');
  console.log('PASS • matched city frames, two projectile contacts, rubble height',top.toFixed(2),'m');
}
