// Pure Node. Load the real shell, stair, house, plot and streaming code from index.html.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const G=loadGame({device:"phone",frontier:true}),C=G.CBZ,F=C.frontier;
const A={root:new G.THREE.Group(),lots:[],homeLots:[],shopLots:[],elevatorLots:[]};
C.city.arena=A;
for(const kind of ["mansion","tower"]){
  const k=C.cityProjects.catalog.findIndex(p=>p.kind===kind),n=C.cityProjects.catalog[k].floors;
  for(let side=0;side<4;side++){
    const x=800+100*side,z=kind==="mansion"?500:900;
    const b=C.cityProjects.raise(A,{label:"Test",i:side,side,x,z},k);
    assert.equal(b.dressStyle,kind==="mansion"?"terracevilla":"terracetower");
    assert.equal(b.storeys,n);assert.ok(b.windows.length>=n*4);
    assert.ok(b.doors.length>0);
    assert.equal(b.localDoor.nx,[0,0,1,-1][side]);
    assert.equal(b.localDoor.nz,[1,-1,0,0][side]);
    if(kind==="mansion"){
      assert.ok(b.hasHouseStair);
      const rooms=b._house.floors.flatMap(f=>f.rooms.map(r=>r.type));
      for(const type of ["bed","bath","kitchen","living","study"])assert.ok(rooms.includes(type));
      assert.ok(b.platforms.some(p=>Math.abs(p.top-b.FH-.02)<.001));
    }else{
      assert.ok(b.stairPlan);
      assert.ok(A.elevatorLots.some(l=>l.building===b));
    }
    G.print(kind,side,b.storeys,"floors",b.windows.length,"panes",b.doors.length,"exterior doors");
  }
}
let count=0;
for(const [i,[name]] of F.places.entries()){
  const homes=F.layoutOf(i).lots.filter(l=>l.grand);
  if(!homes.length)continue;
  const ids=new Set();
  for(const l of homes){
    const want=C.cityEstate.lot(l);
    assert.ok(want);
    const p=C.houseLot.plan({...l,nx:l.door.nx,nz:l.door.nz,want,garage:true,garageW:C.houseLot.GARAGE2,rear:6.5});
    assert.ok(p.hw>13.5 && p.hd>11.5);
    assert.ok(p.garage);
    assert.ok(Math.abs(p.x-l.cx)+p.w/2<=l.w/2 && Math.abs(p.z-l.cz)+p.d/2<=l.d/2);
    ids.add(l.cx+","+l.cz);count++;
  }
  G.print(name,homes.length,"estates with yards and garages");
  assert.equal(homes.length,ids.size);
}
assert.ok(count>=22);
G.print("PASS",count,"estates");
// A set of clear country roads. Check placement, sale records and the legacy lot order.
const city={center:{x:0,z:0},root:new G.THREE.Group(),lots:[],shopLots:[],homeLots:[],
  roads:Array.from({length:15},(_,i)=>({x:0,z:-550-i*100,vertical:false,len:300,w:12,grid:true})),groundHeightAt:()=>.03};
C.cityWaterAt=()=>false;C.floorAt=()=>.03;
const make=C.cityMakeBuilding;
C.cityMakeBuilding=(root,x,z,w,d,st,c,side,o)=>o.retail?null:make(root,x,z,w,d,st,c,side,o);
C.cityOutskirts(city);
assert.equal(city.homeLots.length,11);
assert.deepEqual(city.homeLots.slice(0,3).map(l=>l.outskirtsId),["outer_0","outer_1","outer_2"]);
for(const lot of city.homeLots){
  assert.ok(lot.building.home.listed && lot.building.hasHouseStair && lot.building.doors.length>0);
  assert.ok(lot.yard.garage);
  for(const q of city.homeLots)if(q!==lot)assert.ok(Math.abs(q.cx-lot.cx)>(q.w+lot.w)/2||Math.abs(q.cz-lot.cz)>(q.d+lot.d)/2);
}
G.print("PASS",city.homeLots.map(l=>l.building.home.name));
