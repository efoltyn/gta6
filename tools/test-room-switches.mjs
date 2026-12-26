// Node only. Build real fitted storeys and rotated motel courts, then fire through
// every aperture and flip lights using the same action as the mobile dock.
import { loadGame } from "./lib/city-node.mjs";
import assert from "node:assert/strict";
const frontier = process.argv.includes("--frontier"), device = process.argv.includes("--phone") ? "phone" : "desktop";
const G = loadGame({frontier,device}), C = G.CBZ, H = C.household, T = G.THREE;
C.game.mode = "city"; C.game.state = "playing"; C.sliceAt = null;
const A = C.city.arena = {root:new T.Group(),lots:[],shopLots:[],roads:[],groundHeightAt:()=>0};
C.scene.add(A.root);
const P = C.player.pos, ns = C.nightSight;
C.nightAmount = 1; C.sunHeight = -1;
const tick = [...C.always,...C.updaters].filter(u=>u.order===1.9||u.order===37.6);
function settle() {
  C.camera.position.copy(P);
  for(let i=0;i<12;i++) { C.now+=100; for(const u of tick) u.fn(0.1); }
}
const building = (name,x,levels) => {
  const b = C.cityMakeBuilding(A.root,x,70,26,22,levels,0xbcbfc5,0,{stairs:true});
  b.name = name;
  const l = {cx:x,cz:70,building:b,kind:"tower"};
  A.lots.push(l);
  return l;
};
const office = building("Office",100,4).building;
const residential = building("Flat",170,3).building;
const hotel = building("Hotel",240,3).building;
hotel.hotelRooms=true;
for(const b of [office,residential,hotel]) for(let k=1;k<b.floorTops.length-1;k++) {
  C.interiorProgram(b===office?"deskfarm":"residential",C.interiorFloorRoom(b,k),{b,floor:k});
}
const inn = building("Boarding Inn",310,2);
inn.building._house = C.cityHouse.plan(inn.building,inn);
assert.equal(inn.building._house.use,"inn");
const courts = [[1,0],[0,-1],[-1,0],[0,1]].map(([nx,nz],i)=>C.cityMotelStand(A,{x:90*i,z:-100,nx,nz,hw:15,hd:15,gy:3,plan:"court",name:"Court "+i}).building);
C.cityFlushPools(); A.root.updateMatrixWorld(true);
let broken=0,switches=0;
function shade(p) {
  const D=C.fitoutDark,Y=C.fitoutDarkY;
  for(let i=0;i<D.length;i+=4) if(p.x>D[i]&&p.z>D[i+1]&&p.x<D[i+2]&&p.z<D[i+3]&&p.y>Y[i/2]&&p.y<Y[i/2+1])return true;
  return false;
}
function test(b,x,y,z) {
  P.set(x,y,z); settle();
  const f=H.switchable(b,P); assert(f,b.name+" switch at "+P.toArray());
  const was=H.flatLit(f);
  assert.equal(ns.indoors(x,z,y),was,b.name+" starts");
  const action=C.dockWords.find(fn=>fn.name==="roomLightAction");
  const item=action()?.set[0];
  assert(item,b.name+" has the room light action");
  assert.equal(item.label,was?"Light off":"Light on");
  item.fn();
  assert.equal(H.flatLit(f),!was);
  settle();
  assert.equal(ns.indoors(x,z,y),!was,b.name+" night sight");
  assert.equal(shade(P),was,b.name+" fixture");
  assert.equal(H.flip(b,P),was);
  settle();
  assert.equal(ns.indoors(x,z,y),was);
  assert.equal(shade(P),!was,b.name+" restored");
  switches++;
}
for(const b of courts) {
  const m=b.motelOf; assert(m.manager.door && !m.manager.door.free);
  assert(m.bays.every(r=>r.door&&r.bed || r.door&&r.let));
  assert.equal(m.glass.length,2*m.bays.length+6);
  for(const wall of m.cols.filter(w=>w.eyes)) {
    const [a,d,y0,y1]=wall.eyes, along=wall.maxX-wall.minX>wall.maxZ-wall.minZ;
    const x=along?a+0.28*(d-a):(wall.maxX+wall.minX)/2,z=along?(wall.maxZ+wall.minZ)/2:a+0.28*(d-a);
    const dx=along?0:1, dz=along?1:0, y=(y0+y1)/2;
    const gp=C.cityShatterRay(x-dx,y,z-dz,dx,0,dz,2,true);
    assert(gp && gp.shattered && m.glass.includes(gp),"opening missed its glass at "+[x,y,z]);
    assert(!C.cityShatterRay(x+dx,y,z+dz,-dx,0,-dz,2,true));
    broken++;
  }
  for(const r of m.bays) test(b,r.x,r.gy,r.z);
  const r=m.manager;
  test(b,r.x-r.nz-3*r.nx,r.gy,r.z+r.nx-3*r.nz);
  test(b,m.office.inside.x,r.gy,m.office.inside.z);
}
for(const b of [residential,hotel]) {
  const list = H.flats().filter(q=>q.b===b);
  assert(list.length && list.some(f=>f.u.plan.bath));
  if (b===hotel) assert(list.every(f=>f.u.hotel));
  for (const f of list.slice(0,4)) {
    const u=f.u,p=u.plan;
    const sample=(d,t)=>test(b,b.ox+u.door.x+d*u.inX+(u.alongX?t:0),u.y,b.oz+u.door.z+d*u.inZ+(u.alongX?0:t));
    sample(1,0);
    if(p.bath)sample(1,(p.bath.tWall+p.bath.tEdge)/2);
    if(p.bedroom)sample(p.bedroom.d+1,0);
  }
}
for(const k of [1,2,3]){
  const fl=C.fitoutSiteOf(office).floors[k];
  test(office,office.ox,fl.y,office.oz);
  for(const r of fl.info.keep||[])test(office,office.ox+(r.x0+r.x1)/2,fl.y,office.oz+(r.z0+r.z1)/2);
}
const plan=inn.building._house;
for(const fl of plan.floors)for(const r of fl.rooms){
  if(r.sealed)continue;
  const q=plan.F.R(r.d0,r.d1,r.t0,r.t1);
  test(inn.building,inn.cx+(q.x0+q.x1)/2,fl.y,inn.cz+(q.z0+q.z1)/2);
}
G.print(JSON.stringify({frontier,device,switches,broken}));
