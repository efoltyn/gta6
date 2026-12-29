// Exercise the real city aircraft entry, crash, death and replay callbacks.
// node tools/test-aircraft-replay.mjs [--frontier] [--heli]
import { loadGame, bootCity } from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const frontier=process.argv.includes('--frontier'), heli=process.argv.includes('--heli');
const G=loadGame({device:frontier?'phone':'desktop',frontier});
const {CBZ:C,THREE:T}=G, P=C.player,R=C.killReplay;
const type=heli?'ah64_apache':'b2_spirit';
const log=(...s)=>process.stdout.write(s.join(' ')+'\n');
C.studio ||= {}; C.studio.root='src/';
bootCity(G,{passes:false});
C.game.state='playing'; C.cityWorldEnsure();
C.loopHold=true;
const ready=C.milModels.load([type]);
for(let i=0;i<100&&!C.milModels.has(type);i++)await G.play(1);
await ready;
const tick=n=>C.always.find(a=>a.order===n).fn;
const record=tick(53.71), replay=tick(53.72),before=tick(-99.5);
const dt=1/30;
function step(){
  before(dt); record(dt); replay(dt);
  C.scene.onAfterRender?.(null,null,C.camera);
}
C.game.invuln=0;P.dead=false;P.driving=false;P.hp=1;P._armor=0;
C.camera.aspect=frontier?390/844:16/9;C.camera.fov=48;C.camera.updateProjectionMatrix();
const rec=C.citySpawnMilitaryUnit(type,0,-700,0,{y:0});
assert.ok(rec,'real model');
const craft=C.cityAirborneStart(rec,{x:0,z:-700,alt:175,speed:heli?41:153,heading:0,here:true});
assert.ok(craft && P._aircraft===craft,'at controls');
const root=craft.group,pilot=root.userData.pilot;
assert.ok(pilot,'seated pilot');
const parts=new Set();pilot.traverse(o=>parts.add(o));
let film;
const begin=R.begin;
R.begin=(f,...r)=>{film=f;return begin(f,...r);};
for(let i=0;i<=90;i++){
  craft.pos.set(0,175-1.9*i,-700+i*(heli?1:4));
  root.position.copy(craft.pos);
  root.rotation.set(.25,i*.002,.6*i/90,'YXZ');
  P.pos.copy(craft.pos); C.playerChar.group.position.copy(P.pos);
  step();
}
const at=craft.pos.clone();
const pose=root.matrixWorld.clone();
pilot.visible=false; // first person hides the pilot
craft.vy=-57;craft.vz=heli?30:120;craft.vx=0;
log('model',type,'dims',JSON.stringify(rec.aircraftDims),'meshes',root.children.length);
assert.ok(C.cityCrashPlayerAircraft({x:at.x,y:at.y,z:at.z}));
assert.ok(P.dead && R.active(),'the crash started a death replay');
const jet=film.cast.find(g=>g.hist?.root===root);
assert.ok(jet,'aircraft missing from replay');
assert.ok(jet.children.some(o=>parts.has(o._posePart)),'the actual seated pilot is in the replay');
assert.ok(film.lead>=2.5,'full approach');
step();
assert.ok(!film.body.visible && jet.visible,'no separate avatar before contact');
log('lead',film.lead,'meshes',jet.children.length,'start',jet.mid.toArray(),'range',C.camera.position.distanceTo(jet.mid));
const approach=jet.mid.clone();
assert.ok(approach.y>125,'fall begins above crash');
assert.ok(C.camera.position.distanceTo(jet.mid)>film.air.span*.55,'lens outside airframe');
const local=jet.children.find(m=>parts.has(m._posePart));
assert.ok(local._rel,'pilot is fixed to the airframe');
const current=new T.Matrix4(), expected=new T.Matrix4();
let seen=0;
while(film.t<film.launch-.04){
  step(); seen++;
  assert.ok(!film.body.visible && jet.visible,'pilot stays seated');
  jet.updateMatrixWorld(true);
  const actual=current.copy(local.matrixWorld);
  const xyz=new T.Vector3().setFromMatrixPosition(actual);
  assert.ok(xyz.distanceTo(jet.mid)<film.air.span*.65,'pilot moved with hull');
  assert.ok(jet.mid.y<approach.y+.1 && Number.isFinite(C.camera.position.length()));
}
assert.ok(seen>60);
replay(film.launch-film.t);
assert.ok(jet.visible && !film.body.visible);
jet.updateMatrixWorld(true);
expected.multiplyMatrices(pose,local._rel);
assert.ok(expected.elements.every((x,i)=>Math.abs(x-local.matrixWorld.elements[i])<.002),'bank and seat survive breakup');
assert.ok(jet.hist.ended && jet.mid.distanceTo(at)<1,'airframe ends at impact');
C.scene.onAfterRender?.(null,null,C.camera);
for(let i=0;i<16;i++)step();
assert.ok(!jet.visible && film.body.visible,'only post-impact body remains');
assert.ok(R.again());
step();
assert.ok(!film.body.visible&&jet.visible&&jet.mid.distanceTo(approach)<.05,'rewind matches first approach');
R.skip();step();
assert.ok(R.held()&&!jet.visible,'skip reaches wreckage');
R.stop(); assert.ok(!R.active()&&!film.root.parent);
P.dead=false;P.driving=false;P._aircraft=null;
C.playerChar.group.visible=true;
for(let i=0;i<30;i++)record(dt);
const next=R.capture(null,{},false);
assert.ok(!next.air&&next.had>.5,'no aircraft after exit');
log('PASS',frontier?'Frontier':'Gang City',type,seen,'approach frames, transition, rewind, skip, restore');
