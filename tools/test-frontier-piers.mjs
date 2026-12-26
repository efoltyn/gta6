// Build the real harbour frames, platforms, boathouse and private jetties.
// No renderer, navigation mocks or full-world startup.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";

const device=process.argv.includes("--desktop")?"desktop":"phone";
const G=loadGame({device,search:"seed=90210",frontier:true});
const {CBZ:C,THREE:T}=G,F=C.frontier;
C.game.mode="city"; C.game.state="playing";
const A=F.arena=C.city.arena={root:new T.Group(),lots:[],shopLots:[],homeLots:[],roads:[],
  groundHeightAt:F.height,minX:-5500,maxX:6800,minZ:-4400,maxZ:3500,
  mapTerrain:{shoreAt:F.coast,heightAt:F.height,colorAt:F.colorAt}};
C.scene.add(A.root);
const speedboat=C.cityBoatyard.catalog().find(b=>b.model==="Speedboat");
const counts={moor:0,marina:0,alongside:0,anchorage:0,railGaps:0,pierWalks:0,homeWalks:0,deckSamples:0,hullSamples:0};
const inside=(b,x,z,pad=0)=>x>=b.minX-pad&&x<=b.maxX+pad&&z>=b.minZ-pad&&z<=b.maxZ+pad;
const blocker=(cols,x,z,y,r=.37)=>cols.find(c=>c.y1>y+.24&&c.y0<y+1.75&&inside(c,x,z,r));
const floor=(plats,x,z)=>Math.max(-Infinity,...plats.filter(p=>inside(p,x,z)).map(p=>p.top));
const near=(a,b)=>Math.abs(a-b)<1e-5;

function footprint({x,z,heading,loa,beam}){
  const s=Math.sin(heading),c=Math.cos(heading);
  return [-1,1].flatMap(a=>[-1,1].map(b=>[x+(a*s*loa+b*c*beam)/2,z+(a*c*loa-b*s*beam)/2]));
}
function overlaps(a,b){
  const A=footprint(a),B=footprint(b);
  for(const h of [a.heading,b.heading])for(const ang of [h,h+Math.PI/2]){
    const project=([x,z])=>x*Math.sin(ang)+z*Math.cos(ang);
    const aa=A.map(project),bb=B.map(project);
    if(Math.max(...aa)<=Math.min(...bb)||Math.max(...bb)<=Math.min(...aa))return false;
  }
  return true;
}

const owners=F.berths();
assert.equal(new Set(owners.map(b=>b.id)).size,owners.length,"duplicate owner slot IDs");
for(const port of F.havens().filter(p=>p.piers.length)){
  const [name,x,z]=F.places[port.town],lay=F.layoutOf(port.town),D=lay.def;
  assert.ok(D.bay,name+" harbour disabled in dress.js");
  const K=new C.outskirts.Frame(A.root,x,0,z,0);
  for(const _ of F.harbour(K,A,{id:port.town,x,z,name},lay,()=>false)){}
  const vessels=[
    ...D.moor.map(([u,v,heading])=>({...speedboat,x:x+u,z:z+v,heading,kind:"moor"})),
    ...F.marinaSlots(port).map(p=>({...p,kind:"marina"})),
    ...owners.filter(p=>p.id.startsWith("frontier-"+port.town+"-"))
  ];
  // Include anchored player boats, unclaimed slots and static fishing boats.
  const taken=(D.boats||[]).map(([kind,u,v,heading])=>({x:x+u,z:z+v,heading,kind,
    loa:kind==="trawler"?14:5,beam:kind==="trawler"?5.2:2}));
  const rails=(K.bk.white||[]).map(g=>{g.computeBoundingBox();return g.boundingBox;});
  for(const b of vessels){
    const id=name+" "+b.kind+" at "+b.x+","+b.z;
    for(const a of taken)assert.ok(!overlaps(b,a),id+" overlaps "+a.kind+" at "+a.x+","+a.z);
    taken.push(b);
    counts[b.kind]++;
    assert.ok(C.cityWaterAt(b.x,b.z)&&C.cityWaterDepthAt(b.x,b.z)>.5,id+" aground");
    if(b.kind==="anchorage")continue;
    // Find the pier independently from the rail builder by projecting the
    // berth centre onto each physical deck and measuring the gunwale gap.
    const reach=port.piers.map(q=>{
      const u=b.x-q.x,v=b.z-q.z,t=u*q.dx+v*q.dz,off=q.dx?v:u;
      return {q,t,side:Math.sign(off),gap:Math.abs(off)-(q.w+b.beam)/2};
    }).filter(({q,t,gap})=>t>0&&t<q.len&&gap>=0&&gap<1);
    assert.equal(reach.length,1,id+" needs a boarding edge");
    const {q,t,side}=reach[0],railed=q.w>3.2&&q.w<20;
    const at=(along,out)=>[q.x+q.dx*along+Math.abs(q.dz)*side*out,q.z+q.dz*along+Math.abs(q.dx)*side*out];
    for(let i=0;i<t;i+=.45){
      const [px,pz]=at(i,0);
      assert.ok(near(floor(K.plats,px,pz),.4)&&!blocker(K.cols,px,pz,.4),id+" pier centre at "+i);
    }
    for(const u of [-.42,0,.42])for(let j=0;j<=12;j++){
      const [px,pz]=at(t+u,q.w*j/24);
      assert.ok(near(floor(K.plats,px,pz),.4),id+" missing platform");
      assert.ok(!blocker(K.cols,px,pz,.4),id+" blocked by rail or pile");
      if(railed)assert.ok(!rails.some(r=>r.max.y>.65&&r.min.y<2.15&&px-x>=r.min.x-.37&&px-x<=r.max.x+.37&&pz-z>=r.min.z-.37&&pz-z<=r.max.z+.37),id+" visible rail across opening");
    }
    if(railed){
      const [px,pz]=at(t-1.92,q.w/2-.12);
      assert.ok(blocker(K.cols,px,pz,.4,.04),id+" guard rail absent beside opening");
      counts.railGaps++;
    }
    counts.pierWalks++;
  }
  G.print(name,vessels.length,"live or reserved hulls");
}
assert.equal(counts.alongside+counts.anchorage,owners.length,"untested owner berth");
assert.ok(counts.moor&&counts.marina&&counts.alongside&&counts.anchorage&&counts.railGaps);

function checkTerrace(P,cols,plats,frames){
  const seats=C.propSeats.filter(s=>s.kind==="deck"&&s.lot===P.built.shells.house);
  assert.equal(seats.length,6,"Renner terrace seats");
  const floorRay=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,.55);
  for(const s of seats){
    const e=C.propEntryPoint(s);
    assert.ok(e.ok&&!blocker(cols,e.x,e.z,e.y)&&!C.cityPools.at(e),"dry, accessible seat");
    assert.ok(near(floor(plats,e.x,e.z),s.y));
    floorRay.ray.origin.set(s.x,s.y+.5,s.z);
    const cushion=floorRay.intersectObjects(frames,true)[0];
    assert.ok(cushion&&near(cushion.point.y,s.y+s.cushionH),"sit point matches the visible cushion");
    assert.ok(C.propSit(C.player,s,{instant:true}));
    assert.equal(s.occupant,C.player);
    C.propStand(C.player,{instant:true});
    assert.ok(!s.occupant);
  }
  const pool=C.cityPools.list().find(p=>p.kind==="renner");
  assert.ok(pool);
  for(const side of [-1,1])for(const axis of [0,1])for(const t of [-.88,0,.88]){
    const pos={x:pool.x+(axis?t*pool.a:side*(pool.a-.1)),z:pool.z+(axis?side*(pool.b-.1):t*pool.b),y:pool.y};
    assert.equal(C.cityPools.at(pos),pool);
    const out=C.cityPools.edge(pool,pos);
    assert.ok(out&&!C.cityPools.at(out)&&!blocker(cols,out.x,out.z,out.y),"blocked Renner pool exit");
    assert.ok(near(floor(plats,out.x,out.z),.07),"missing dry paving beside pool");
  }
  // Walk from the back door, with a branch out to the pool and the shade.
  const door=P.built.shells.house.building.backDoor;
  const paved=(x,z)=>assert.ok(near(floor(plats,P.x+x,P.z+z),.07)&&!blocker(cols,P.x+x,P.z+z,.07),"dry route at "+x+","+z);
  const start=P.house.z+door.z;
  for(let x=-43.5;x>=-47.2;x-=.2)paved(x,start);
  for(let z=start;z<=P.landing.z;z+=.2)paved(-47.2,z);
  for(const [z,end] of [[P.pool.z,-55.4],[18,-58.3],[P.landing.z,-71.95]]){
    for(let x=-47.2;x>=end;x-=.2)paved(x,z);
  }
  const free=(x,z,id)=>{
    if(x> -44||z< -27||z>42)return;
    assert.ok(!blocker(cols,P.x+x,P.z+z,0,.46),id+" obstructed at "+x+","+z);
    assert.ok(!seats.some(s=>Math.hypot(P.x+x-s.x,P.z+z-s.z)<.93),id+" inside chair");
  };
  for(const [x,z] of P.guests)free(x,z,"party guest");
  for(const [id,x,z,,,options] of P.posts){
    free(x,z,id);
    if(!options.round)continue;
    const path=[[x,z],...options.round,options.round[0]];
    for(let j=1;j<path.length;j++){
      const [x0,z0]=path[j-1],[x1,z1]=path[j],n=Math.ceil(3*Math.hypot(x1-x0,z1-z0));
      for(let k=0;k<=n;k++)free(x0+(x1-x0)*k/n,z0+(z1-z0)*k/n,id);
    }
  }
  G.print("Renner terrace",device,seats.length,"usable seats, 12 dry pool exits,",P.guests.length,"guests and watch positions clear");
}

for(const [name,P,build] of [["Vane",F.vane,F.westEstate],["Renner",F.renner,F.southEstate]]){
  const nc=C.colliders.length,np=C.platforms.length,start=F.parked.length;
  const first=A.root.children.length;
  build(A);
  A.root.updateMatrixWorld(true);
  const frames=A.root.children.slice(first).filter(m=>near(m.position.x,P.x)&&near(m.position.z,P.z));
  const cols=C.colliders.slice(nc),plats=C.platforms.slice(np);
  const wet=F.parked.slice(start).filter(q=>q.wet&&q.A===A);
  assert.equal(wet.length,1,name+" launch");
  const b=wet[0],west=P===F.vane;
  if(!west)checkTerrace(P,cols,plats,frames);
  assert.equal(b.model,speedboat.model);
  const dx=Math.sin(b.face),dz=Math.cos(b.face);
  assert.ok(west?dz<-.999:dx<-.999,name+" must point to sea");
  const land=west?[[22,-6],[34,-8],[31,-22],[30,-37],[30,-40],[30,-55]]:[[-44,-18],[-48,5],[-48,40],[-72,40],[-73,40]];
  const deck=west?[P.boat.x,b.z-P.z]:[b.x-P.x,P.landing.z];
  const end=west?[P.boat.x,P.pier.end+1]:[-73-P.landing.len+1,P.landing.z];
  const h=west ? .35 : .42;
  const route=land.concat([deck,end]);
  let prev=0;
  for(let i=1;i<route.length;i++){
    const [x0,z0]=route[i-1],[x1,z1]=route[i],n=Math.ceil(Math.hypot(x1-x0,z1-z0)*8);
    for(let k=0;k<=n;k++){
      const x=P.x+x0+(x1-x0)*k/n,z=P.z+z0+(z1-z0)*k/n;
      const top=floor(plats,x,z),y=Math.max(top,F.height(x,z));
      const at=name+" path at "+(x-P.x).toFixed(2)+","+(z-P.z).toFixed(2);
      if(C.cityWaterAt(x,z)||i>=land.length)assert.ok(near(top,h),at+" has no deck");
      assert.ok(Math.abs(y-prev)<.3,at+" step "+(y-prev));
      assert.ok(!blocker(cols,x,z,y),at+" obstruction");
      prev=y;
    }
  }
  // From the platform centre to the gunwale, no rail, hull or post blocks
  // the last step. Sample both sides of the boarding gap at body width.
  const reach=Math.hypot(b.x-P.x-deck[0],b.z-P.z-deck[1])-speedboat.beam/2;
  for(const t of [-.42,0,.42])for(let i=0;i<=20;i++){
    const x=P.x+deck[0]+dx*t+(west?reach*i/20:0),z=P.z+deck[1]+dz*t+(west?0:reach*i/20);
    assert.ok(!blocker(cols,x,z,h),name+" boarding blocked");
    if(i===0)assert.ok(near(floor(plats,x,z),h));
    if(i===20)assert.ok(floor(plats,x,z)<h);
  }
  const lip=plats.find(p=>inside(p,P.x+deck[0],P.z+deck[1])&&near(p.top,h));
  // The invisible platform and the drawn planks should agree all the way
  // out to the ladder. Allow a ray to land in the narrow seam between boards.
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,.18);
  const len=west?lip.maxZ-lip.minZ:lip.maxX-lip.minX;
  for(let d=.08;d<len;d+=.19){
    const found=[0,.025].some(delta=>{
      const x=west?P.x+deck[0]:lip.minX+d+delta;
      const z=west?lip.minZ+d+delta:P.z+deck[1];
      ray.ray.origin.set(x,h+.1,z);
      return ray.intersectObjects(frames,true).some(hit=>Math.abs(hit.point.y-h)<.02);
    });
    assert.ok(found,name+" has no visible deck at "+d.toFixed(2));
    counts.deckSamples++;
  }
  const gap=reach-((west?lip.maxX-lip.minX:lip.maxZ-lip.minZ)/2);
  assert.ok(gap>0&&gap<.85,name+" gap "+gap);
  let minDepth=Infinity;
  for(let t=-speedboat.loa/2;t<30;t+=.25)for(const u of [-1,0,1]){
    const x=b.x+dx*t+dz*u*speedboat.beam/2,z=b.z+dz*t-dx*u*speedboat.beam/2;
    const depth=Math.min(C.cityWaterDepthAt(x,z),(C.SEA_Y??-.48)-F.bedY(x,z));
    assert.ok(C.cityWaterAt(x,z)&&depth>speedboat.draft,name+" grounded "+x+","+z+" depth "+depth);
    assert.ok(!inside(lip,x,z)&&!blocker(cols,x,z,C.SEA_Y??-.48,.05),name+" blocked exit");
    minDepth=Math.min(minDepth,depth);
    counts.hullSamples++;
  }
  counts.homeWalks++;
  G.print(name,"boarding gap",gap.toFixed(2),"m, minimum exit depth",minDepth.toFixed(2),"m");
}
assert.equal(G.errors.length,0);
G.print("PASS",JSON.stringify(counts));
process.exit(0);
