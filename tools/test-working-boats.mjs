// Node model and integration checks. --world runs the traffic build and the
// actual Frontier timetable. --frontier, --desktop select the game profile.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const flag=n=>process.argv.includes('--'+n), frontier=flag('frontier'), device=flag('desktop')?'desktop':'phone';
const G=loadGame({device,frontier,search:'seed=90210'}), {CBZ:C,THREE:T}=G, H=C.marineHulls;
Object.assign(C.game,{mode:'city',cityOrigin:'exec',cityOriginPicked:true});
const out={frontier,device,boats:[]};
if(flag('world')){
  C.city.build();C.game.state='playing';C.spawnCityTraffic(0);
  if(frontier){
    const lane=C.frontier.boats.list.find(b=>b.kind==='freighter');
    const u=C.updaters.find(a=>a.order===38.4&&String(a.fn).includes('BOATS'));
    assert(lane&&u);
    for(let j=0;j<48&&!lane.car;j++)u.fn(.51);
    assert(lane.car,'no lane freighter');
  }
  const ships=C.cityCars.filter(c=>c.model?.detailStyle==='freighter');
  assert.equal(ships.length,1,'one feeder in traffic');
  const c=ships[0];
  const deferred=!!c._deferred;
  C.cityWakeCar(c);
  const surface=c.group.getObjectByName('hull_surface');
  out.world={name:c.model.name,key:c.detailStyle,deferred,heading:c.heading,ship:!!surface,
    pos:[c.pos.x,c.pos.z], water:!!C.cityWaterAt(c.pos.x,c.pos.z),depth:C.citySeaBedDepth(c.pos.x,c.pos.z)};
  assert(c.group.getObjectByName('cargo_stacks')?.userData.containers>70,'active cargo missing');
  assert(surface,'active hull absent');
  assert.equal(C.marineHulls.specFor(c).loa,140);
  if(frontier)assert.equal(c._route.kind,'freighter');
  if(!frontier)assert(out.world.water && out.world.depth>=8);
}
for(const key of ['pirate_skiff','skiff','freighter']){
  const spec=H.spec(key),b=H.build(key), copy=H.build(key);
  b.updateMatrixWorld(true);
  let meshes=0,tri=0,bytes=0;
  b.traverse(m=>{
    if(!m.isMesh)return;
    meshes++;
    const g=m.geometry;
    tri+=(g.index?.count||g.attributes.position.count)/3;
    bytes+=g.index?.array.byteLength||0;
    for(const a of Object.values(g.attributes)){
      assert(a.array.every(Number.isFinite),key+' nonfinite geometry');bytes+=a.array.byteLength;
    }
  });
  const far=Buffer.from(C.farBoatShapes[key][1],'base64').length/20;
  assert(far>0&&far<tri/4);
  assert(meshes<= (key==='freighter'?30:15));
  assert.equal(b.getObjectByName('hull_surface').geometry,copy.getObjectByName('hull_surface').geometry);
  if(key==='freighter'){
    const boxes=b.getObjectByName('cargo_stacks');
    out.containers=boxes.userData.containers;
    assert(boxes.material.vertexColors);
    assert(boxes.material.map);
    assert.equal(boxes.geometry.index.count,36*out.containers);
    assert.equal(boxes.geometry,copy.getObjectByName('cargo_stacks').geometry);
  }else if(key==='pirate_skiff'){
    assert.equal(spec.topKts,36);assert.equal(spec.cruiseKts,22);
  }
  if(key!=='pirate_skiff'){
    const post=C.cityStaffPost, posts=[];
    C.cityStaffPost=p=>{posts.push(p);return p;};
    try{
      const fake={pos:new T.Vector3(),group:copy};
      C.seaCrew.crew(fake,key);
      assert.equal(posts.length,1);
      const char=C.makeCharacter({});
      const ped={group:char.group,char,pos:new T.Vector3()};
      assert(posts[0].attach(ped));
      const first=spec.stab.seats[0];
      assert(Math.abs(ped.group.position.y-(first.floor??spec.deckY))<.001);
      assert.equal(ped.group.position.z,first.z);
      assert.equal(ped.char.sitting,key==='skiff');
      C.npcLife.detach(ped,{parent:C.scene});
    }finally{ C.cityStaffPost=post; }
  }
  assert(b.userData.boatProp&&b.userData.boatProp!==copy.userData.boatProp);
  assert.equal(b.userData.marineRigAudit.gaps,0);
  const cast=(a,d,far)=>new T.Raycaster(new T.Vector3(...a),new T.Vector3(...d),.001,far)
    .intersectObject(b,true).filter(h=>!h.object.material.transparent);
  const eye=spec.helm;
  const blocked=cast([eye.x,eye.y,eye.z],[0,0,1],key==='freighter'?4:spec.loa);
  const hits=[];
  for(const s of spec.stab.seats) {
    const floor=s.floor??spec.deckY;
    const actual=key==='freighter'?floor:s.y;
    const hit=cast([s.x,actual+.5,s.z],[0,-1,0],.75)[0];
    hits.push(hit?.point.y);
    assert(hit&&Math.abs(hit.point.y-actual)<.018,key+' seat blocked '+JSON.stringify(s)+' hit '+hit?.point.y);
    if(key!=='freighter'){
      const sole=cast([s.x,floor+.128,s.z+.391],[0,-1,0],.28)[0];
      assert(sole&&Math.abs(sole.point.y-floor)<.02,key+' footwell blocked '+JSON.stringify(s)+' hit '+sole?.point.y);
    } else {
      for(const x of [-.23,.23]){
        const head=cast([x,floor+1.88,s.z],[0,-1,0],1.98)[0];
        assert(head&&Math.abs(head.point.y-floor)<.02,'captain standing inside console');
      }
    }
  }
  assert(!blocked.length,key+' obscured helm at '+blocked[0]?.distance);
  out.boats.push({key,meshes,tri,far,bytes,hits:hits.map(n=>+n.toFixed(3)),anchors:b.userData.marineRigAudit.anchors});
}
const sc=C.seaCraft.spawn('freighter',0,-800,0,{crew:0,anchored:true});
assert.equal(sc.detailStyle,'freighter');assert(sc.group.getObjectByName('hull_surface'));
G.print(JSON.stringify(out,null,2));
