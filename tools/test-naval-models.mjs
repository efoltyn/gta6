// node tools/test-naval-models.mjs [--desktop] [--frontier]
// True mesh measurements. No renderer or permanent scene needed.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const device=process.argv.includes('--desktop')?'desktop':'phone', frontier=process.argv.includes('--frontier');
const G=loadGame({device,frontier}), {CBZ:C,THREE:T}=G, H=C.marineHulls;
const rows=[];
const at=(o)=>o.getWorldPosition(new T.Vector3());
const close=(a,b,e=.001)=>assert(Math.abs(a-b)<e, a+' expected '+b);
for(const key of ['patrol','landing','cutter']){
  const r=H.get(key), spec=r.spec, b=H.build(key), clone=H.build(key);
  let meshes=0,tri=0,bytes=0;
  b.traverse(m=>{
    if (!m.isMesh)return;
    meshes++;
    const g=m.geometry;
    for(const a of Object.values(g.attributes)){
      assert(a.array.every(Number.isFinite), key+' invalid mesh'); bytes+=a.array.byteLength;
    }
    bytes+=g.index?.array.byteLength||0;
    tri+=(g.index?.count||g.attributes.position.count)/3;
  });
  b.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(b,true);
  const shell=b.getObjectByName('hull_surface');
  assert.equal(shell.geometry,clone.getObjectByName('hull_surface').geometry);
  const audit=C.hullLoft.audit(shell.geometry);
  assert.equal(audit.openEdges,0,key+' unsealed hull');
  assert.equal(audit.nonManifold,0,key+' nonmanifold hull');
  close(bounds.min.y,-spec.draft,.087);
  shell.geometry.computeBoundingBox();
  const box=shell.geometry.boundingBox;
  close(box.max.x-box.min.x,spec.beam,.025);
  close(box.max.z-box.min.z,spec.loa,.025);
  close(box.max.y,spec.deckY,.025);
  // Deck strips near the bow narrow faster than the midship floor.
  // Check both edges at each end, including the last supported step.
  for(const d of r.deck.decks){
    if(d.off || d.top!==spec.deckY || d.z < -.5*spec.loa)continue;
    for(const side of [-1,1])for(const end of [-1,1]){
      const x=d.x+side*(d.w*.5-.01),z=d.z+end*(d.d*.5-.01);
      const ray=new T.Raycaster(new T.Vector3(x,d.top+.04,z),new T.Vector3(0,-1,0),0,.08);
      assert(ray.intersectObject(shell,true).length, key+' unsupported corner '+x+','+z);
    }
  }
  const yaw=b.getObjectByName('deck_gun'),pitch=yaw.getObjectByName('deck_gun_elevation');
  const muzzle=pitch.getObjectByName('deck_gun_muzzle');
  const eye=new T.Vector3(spec.helm.x,spec.helm.y,spec.helm.z);
  const view=new T.Raycaster(eye,new T.Vector3(0,0,1),.01,spec.loa);
  const block=view.intersectObject(b,true).find(hit=>!hit.object.material.transparent);
  assert(!block,key+' blocked helm at '+block?.distance);
  const before=at(muzzle);
  yaw.rotation.y=.72;pitch.rotation.x=-.33;
  b.updateMatrixWorld(true);
  const after=at(muzzle);
  assert(after.x>before.x+1 && after.y>before.y+.4);
  assert(at(clone.getObjectByName('deck_gun_muzzle')).distanceTo(before)<.001);
  const seatHeights=[];
  for(const seat of spec.stab.seats){
    const hit=new T.Raycaster(new T.Vector3(seat.x,seat.y+.12,seat.z),new T.Vector3(0,-1,0),0,.23).intersectObject(b,true);
    assert(hit.length,key+' no seat '+JSON.stringify(seat));
    close(hit[0].point.y,seat.y,.1);
    seatHeights.push(+hit[0].point.y.toFixed(3));
  }
  if(key==='landing'){
    const gate=b.userData.ramp;
    assert.equal(gate,b.getObjectByName('landing_ramp'));
    const tip=()=>gate.localToWorld(new T.Vector3(0,0,4.4));
    close(tip().y,5.35); close(tip().z,11.8);
    gate.rotation.x=0;b.updateMatrixWorld(true);
    close(tip().y,.95);close(tip().z,16.2);
    close(clone.userData.ramp.rotation.x,-Math.PI/2);
    for(const x of [-1.86,0,1.86])for(const y of [1.14,1.76,2.8]){
      const ray=new T.Raycaster(new T.Vector3(x,y,16.3),new T.Vector3(0,0,-1),0,21.6);
      assert(!ray.intersectObject(b,true).length,'blocked tank route at '+x+' '+y);
    }
  }
  assert(meshes<=35&&tri<15000,key+' geometry budget');
  rows.push({key,meshes,tri,bytes,seatHeights,audit,profile:bounds.min.toArray().concat(bounds.max.toArray()).map(n=>+n.toFixed(3))});
}
G.print(JSON.stringify({device,frontier,rows},null,2));
