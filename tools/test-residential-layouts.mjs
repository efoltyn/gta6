// Node scene and interaction checks. No server or renderer.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {loadGame} from "./lib/city-node.mjs";

if(!process.argv[2]){
  for(const name of ["city","frontier"])
    execFileSync(process.execPath,[fileURLToPath(import.meta.url),name],{stdio:"inherit"});
  process.exit(0);
}
const name=process.argv[2];
const G=loadGame({frontier:name==="frontier",device:"phone"});
const {CBZ:C,THREE:T}=G, root=new T.Group();
C.game.mode="city"; C.game.state="playing";
C.city.arena={root,roads:[],lots:[],shopLots:[],homeLots:[],groundHeightAt:()=>0,minX:-500,maxX:500,minZ:-500,maxZ:500};
C.scene.add(root);

const counts={yards:0,outdoorSeats:0,poolExits:0,floors:0,indoorSeats:0,beds:0,maxYardTriangles:0};
const features={};
for(const [key,f] of Object.entries(C.cityPenthouse.props)){
  C.cityPenthouse.props[key]=(...args)=>{features[key]=(features[key]||0)+1;return f(...args);};
}
function blocked(cols,x,z) {
  return cols.some(c=>c.y1>.3&&c.y0<1.75&&x>c.minX-.35&&x<c.maxX+.35&&z>c.minZ-.35&&z<c.maxZ+.35);
}
for(let side=0;side<4;side++)for(const tight of [false,true]){
  const nx=[0,0,-1,1][side], nz=[-1,1,0,0][side], cx=side*80, cz=tight?90:0;
  const W=tight?20:34,D=tight?24:35;
  const yard=C.houseLot.plan({cx,cz,w:nx?D:W,d:nx?W:D,nx,nz,
    want:tight?{w:12,d:11.5}:{w:23,d:17}, front:tight?6.5:10,rear:tight?6.5:8,garageW:6});
  const lot={cx,cz,wealth:1};
  const backDoor=C.cityHouse.backDoor(yard.w,yard.d,2,side,yard.x,yard.z,null,lot);
  const b=lot.building=C.cityMakeBuilding(root,yard.x,yard.z,yard.w,yard.d,2,0xeee9df,side,
    {facade:"office",dress:{style:"terracevilla"},stairs:false,house:true,glassKind:"clear",backDoor});
  b.side=side;b.home={tier:5,floorY:0};
  C.cityEstate.dress(b,"mansion");
  C.cityHouse.furnish(b,lot);
  assert.ok(b.hasHouseStair);
  assert.equal(b.backDoor.s,side^1);
  const q=b._house.wins.find(w=>w.out);
  assert.ok(q&&q.wall==="back");
  const room=b._house.floors[0].rooms.find(r=>r.ext.back && r.t0<=q.a0 && r.t1>=q.a1);
  assert.ok(room && ["dining","kitchen","living","study"].includes(room.type));
  const prev=C.propSeats.length;
  const result=C.houseLot.dress(root,{...yard,y:.03,storeys:2,tier:"rich",wealth:1,lot});
  const positions=result.mesh.geometry.attributes.position;
  assert.ok(positions.array.every(Number.isFinite));
  counts.maxYardTriangles=Math.max(counts.maxYardTriangles,positions.count/3);
  const pool=C.cityPools.list().filter(p=>p.kind==="yard").at(-1);
  assert.ok(pool && Math.hypot(pool.x-cx,pool.z-cz)<D/2);
  const seats=C.propSeats.slice(prev);
  assert.deepEqual(seats.map(s=>s.kind),["chair","chair","deck","deck"]);
  C.markCollidersDirty();
  for(const s of seats){
    const e=C.propEntryPoint(s);
    assert.ok(e.ok && !C.cityPools.at(s) && !C.cityPools.at(e));
    assert.ok(!blocked(result.colliders,e.x,e.z));
    assert.equal(s.lot,lot);
    assert.equal(s.cushionH,s.kind==="deck" ? .38 : .45);
    assert.ok(C.propSit(C.player,s,{instant:true}));
    C.propStand(C.player,{instant:true});
    counts.outdoorSeats++;
  }
  for(const axis of ["x","z"])for(const sign of [-1,1])for(const t of [-.85,0,.85]){
    const xAxis=axis==="x";
    const pos={x:pool.x+(xAxis?sign*(pool.a-.1):pool.a*t),z:pool.z+(xAxis?pool.b*t:sign*(pool.b-.1)),y:pool.y};
    assert.equal(C.cityPools.at(pos),pool);
    const dst=C.cityPools.edge(pool,pos);
    assert.ok(dst && !C.cityPools.at(dst) && !blocked(result.colliders,dst.x,dst.z));
    counts.poolExits++;
  }
  counts.yards++;
  if(tight)continue;
  for(let floor=0;floor<2;floor++){
    const start=C.propSeats.length, data=C.fitoutBuildNow(b,floor);
    assert.ok(data.group.children.length);
    counts.floors++;
    C.markCollidersDirty();
    for(const s of C.propSeats.slice(start)){
      assert.ok(C.propEntryPoint(s).ok,side+" "+floor+" inaccessible "+s.kind+" "+s.x+","+s.z);
      counts.indoorSeats++;
    }
    for(const bed of data.beds){
      assert.ok(C.propEntryPoint(bed).ok);
      counts.beds++;
    }
  }
}
for(const key of ["kitchenIsland","homeBar","dressIsland","wardrobeBays","vanityRun"]) assert.ok(features[key]>=4,key);
assert.equal(features.grandPiano+features.poolTable,4);
assert.ok(counts.beds>=16);
// Turn a real suburban job after construction. Neither its furniture
// anchors nor the rendered water may remain on the old straight street.
{
  const p=C.houseLot.plan({cx:-105,cz:115,w:27,d:31,nx:0,nz:1,want:{w:15,d:14},rear:7});
  const start=C.propSeats.length, building={frameYaw:.71}, lot={building};
  const turn=C.metroHomes.turnKit, mark=turn.marks(root);
  const result=C.houseLot.dress(root,{...p,y:.1,storeys:2,tier:"rich",wealth:1,lot});
  const water=C.cityPools.list().at(-1);
  const X=turn.Xform({x:p.x,z:p.z},building.frameYaw), [wx,wz]=X.pt(water.x,water.z);
  turn.turnAll(X,root,mark,x=>C.houseLot.turnRec(result,x,building));
  assert.equal(C.cityPools.at({x:wx,z:wz,y:.178}),water);
  assert.ok(Math.hypot(wx-water.x,wz-water.z)<1e-6);
  const seats=C.propSeats.slice(start);
  assert.equal(seats.length,4);
  for(const seat of seats.filter(s=>s.kind==="deck")){
    const dx=wx-seat.x,dz=wz-seat.z;
    assert.ok((dx*Math.sin(seat.face)+dz*Math.cos(seat.face))/Math.hypot(dx,dz)>.98);
  }
  C.propUnregister(seats);
  assert.equal(C.propSeats.length,start);
  counts.rotatedYards=1;
}
// Exercise the game-specific producers too. Isolate the residential
// pass from the bank, casino and civic landmarks.
let sites;
if(name==="frontier"){
  const F=C.frontier;
  for(const fn of ["firstStop","capital","westEstate","southEstate"]) F[fn]=null;
  F.homes=[];
  F.estates(C.city.arena);
  sites=C.city.arena.homeLots.filter(l=>l.wealth===1);
  assert.equal(sites.length,4);
}else{
  const A=C.city.arena;
  A.center={x:0,z:0};
  A.roads=Array.from({length:15},(_,i)=>({x:0,z:-550-i*100,vertical:false,len:300,w:12,grid:true}));
  C.cityWaterAt=()=>false;C.floorAt=()=>.03;
  const make=C.cityMakeBuilding;
  C.cityMakeBuilding=(root,x,z,w,d,st,c,side,o)=>o.retail?null:make(root,x,z,w,d,st,c,side,o);
  C.cityOutskirts(A);
  sites=A.homeLots;
  assert.equal(sites.length,11);
}
for(const lot of sites) {
  const b=lot.building;
  assert.ok(b.backDoor && b._house.wins.some(w=>w.out) && b.doors.some(d=>d.back),b.name);
}
counts.realEstateBackDoors=sites.length;
assert.ok(!G.warns.some(s=>/\[house\]/.test(s)));
assert.ok(!G.errors.length);
G.print(name,"PASS",JSON.stringify({counts,features}));
process.exit(0);
