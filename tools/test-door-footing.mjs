// Run once per game/profile. Exercise walking physics, handle, step, IK and lock
// callbacks without resetting the player between kicks on the same closed door.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const G=loadGame({frontier,device:phone ? "phone" : "desktop"});
const {CBZ:C,THREE:T,print}=G, p=C.player, ch=C.playerChar;
const root=new T.Group();
C.scene.add(root);
Object.assign(C.game,{mode:"city",state:"playing"});
C.city.arena={root,lots:[],roads:[],shopLots:[],groundHeightAt:()=>0};
C.cityWorldEnsure();
const dt=1/(phone?30:60), tick=C.updaters.filter(u=>[9.95,10,86,91.55,91.58,91.6].includes(u.order)).sort((a,b)=>a.order-b.order);
const frame=()=>{ C.now+=dt*1000; C.feelDt=dt; for(const u of tick)u.fn(dt); };
let unit,street,impacts=0;
C.cityUnitDoors={at:()=>unit,mayOpen:()=>false,setOpen:(d,v)=>d.open=v};
C.cityDoorsNear=()=>street?[street]:[];
C.cityHomeDoor={level:()=>0,broken(){}};
C.cityHome=null;
C.careerBuild={stats:()=>({strength:1})};
C.cityCrime=C.worldSfx=()=>{};
C.cityPanicRaise=()=>impacts++;
const rows=[];
function run(type,angle,side,lane,depth,handle=0,velocity=0){
  const tx=Math.cos(angle),tz=-Math.sin(angle),nx=-tz*side,nz=tx*side;
  const col=C.orientedCollider(0,0,.53,.04,angle,0,2.2);
  C.colliders.length=0;
  C.colliders.push(col);
  C.markCollidersDirty();
  const door={x:0,z:0,w:1.06,col,open:false};
  if(type==="street"){
    street=Object.assign(door,{wx:0,wz:0,inx:nx,inz:nz,_playerLock:()=>true,_homeLot:{}});
    unit=null;
  }else{
    street=null;
    unit=Object.assign(door,type==="rotated"?{dirX:tx,dirZ:tz}:{runX:angle===0});
  }
  Object.assign(p,{grounded:true,radius:.38,vy:0,_velX:0,_velZ:0,speed:0});
  p.pos.set(tx*lane+nx*depth,0,tz*lane+nz*depth);
  ch.group.position.copy(p.pos);
  ch.group.rotation.y=Math.atan2(-nx,-nz);
  C.cam.yaw=Math.atan2(nx,nz);
  frame();
  const sideways=()=>p.pos.x*tx+p.pos.z*tz, distance=()=>p.pos.x*nx+p.pos.z*nz;
  const start=sideways(), travels=[];
  let lat=0,miss=0;
  if(handle){
    p.moveX=-nx;p.moveZ=-nz;
    assert(C.doorDenied(door,0,0));
    for(let t=0;t<handle;t+=dt){frame();lat=Math.max(lat,Math.abs(sideways()-start));}
  }
  p._velX=tx*velocity;p._velZ=tz*velocity;
  for(let n=1;n<=3;n++){
    const before=sideways(),count=impacts;
    assert(C.doorStrike(),type+" strike "+n);
    assert.equal(impacts,count);
    for(let t=0;t<1.38;t+=dt){
      const arrived=impacts>count;
      frame();
      lat=Math.max(lat,Math.abs(sideways()-start));
      if(!arrived && impacts>count){
        const pt=new T.Vector3();
        C.meleePoses.strikePoint(ch,"kick",ch.kickLeg,pt);
        miss=Math.max(miss,Math.abs(pt.x*nx+pt.z*nz),Math.abs(pt.x*tx+pt.z*tz)-door.w/2);
      }
    }
    assert.equal(impacts,count+1);
    assert.equal(door.open,n===3);
    travels.push(+(sideways()-before).toFixed(4));
  }
  const r={type,angle,side,lane,depth,handle,velocity,travels,lat:+lat.toFixed(4),miss:+miss.toFixed(4),end:+distance().toFixed(4)};
  rows.push(r); if(process.env.DETAIL)print(JSON.stringify(r));
}
run("unit",0,1,.26,.43);
run("unit",0,1,-.26,.43);
run("street",0,1,.26,1.20,.32);
run("street",0,-1,-.26,1.20,.12);
run("unit",Math.PI/2,-1,.28,.48);
run("rotated",.67,1,-.32,.44);
run("rotated",.67,-1,.31,1.26,.28);
run("unit",0,1,.27,.56,0,2.8);
run("unit",0,1,0,1.27);
run("unit",0,1,.50,.45);
print(JSON.stringify({frontier,phone,cases:rows.length,impacts,maxSide:Math.max(...rows.map(r=>r.lat)),maxMiss:Math.max(...rows.map(r=>r.miss))}));
for(const row of rows){
  assert(row.lat<.003,JSON.stringify(row));
  assert(row.miss<.09,JSON.stringify(row));
}

// A driveway marker and the sound position outside a blast door are not
// the physical panels. Strike near the outside edge of each wide door.
function wide(label,angle,lane,depth,tryDoor) {
  const tx=Math.cos(angle),tz=-Math.sin(angle),nx=-tz,nz=tx;
  unit=street=null;
  C.colliders.length=0;
  C.colliders.push(C.orientedCollider(0,0,2.65,.07,angle,0,3.2));
  C.markCollidersDirty();
  p.pos.set(tx*lane+nx*depth,0,tz*lane+nz*depth);
  Object.assign(p,{grounded:true,moveX:0,moveZ:0,vy:0,_velX:0,_velZ:0,speed:0});
  ch.group.position.copy(p.pos);
  ch.group.rotation.y=Math.atan2(-nx,-nz);
  C.cam.yaw=Math.atan2(nx,nz);
  frame();
  const lat=()=>Math.abs(p.pos.x*tx+p.pos.z*tz-lane);
  let drift=lat();
  assert(tryDoor(tx,tz,nx,nz),label+" missed");
  for(let t=0;t<1.38;t+=dt){frame();drift=Math.max(drift,lat());}
  const distance=p.pos.x*nx+p.pos.z*nz;
  print(JSON.stringify({label,drift,distance}));
  assert(drift<.003&&Math.abs(distance-.89)<.025,label);
}
wide("double garage",.58,1.91,.54,(tx,tz,nx,nz)=>{
  const garage={cx:0,cz:0,y0:0,mesh:root,open:0,want:0,on:true,nx,nz,gx:nx*.7,gz:nz*.7,
    doors:[-1.4,1.4].map(o=>({x:tx*o,z:tz*o,w:2.5,inst:-1}))};
  C.houseLot.movers().push(garage);
  C.updaters.filter(u=>u.order===40.9).forEach(u=>u.fn(.4));
  return C.garageDoorTry(true);
});
wide("fort store",0,-1.99,.58,()=>{
  const leaf=new T.Group();
  leaf.position.set(-2.55,0,8.58);
  C._militaryBase={};
  C.fortStoreParts=Object.assign([{kind:"igloo",x:0,z:-8.58,cx:0,cz:0,d:18,face:8.5,
    room:{door:2.55,half:3.6,back:-5.5,front:7.5},leaves:[leaf],group:root}],{ready:true});
  C.updaters.filter(u=>u.order===38.74).forEach(u=>u.fn(dt));
  return C.fortDoorTry(true);
});
