// Node geometry and interaction checks, no renderer. Use separate processes
// for each game so script registration and game state stay independent.
import {loadGame,bootCity} from "./lib/city-node.mjs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
if(!process.argv[2]) {
  for(const name of ["Frontier","GangCity"]){
    const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),name],{stdio:"inherit"});
    assert.equal(r.status,0);
  }
  process.exit();
}
const name=process.argv[2],frontier=name==="Frontier";
// Observe the actual game registrations before development.js loads. Keep
// every script and every registration, including the two plot zones at boot.
const zones=new Map();
const G=loadGame({device:"phone",frontier,skip:{test(file){
  if(file.endsWith("city/development.js")){
    const I=globalThis.CBZ.interactions,reg=I.registerZone;
    I.registerZone=function(z){zones.set(z.id,z);return reg.apply(this,arguments);};
  }
  return false;
}}}), C=G.CBZ;
const A=bootCity(G,{passes:false}),F=C.frontier,Z=C.cityZillow,P=C.cityPlots,D=C.cityProjects;
C.game.state="playing";
C.game.cash=5e7;
const tick=()=>C.updaters.filter(u=>u.order===46.2).forEach(u=>u.fn(1.1));
const lots=Z.landLots();
G.print(name,"sites",lots.length,"installed",C.groundMaskAudit().installed);
const total={afterBuild:0,large:0,frontGrade:0,sign:0,gps:0,deeds:0,option:0,dug:0,walk:0};
let gps;
C.fullMap.setWaypoint=(x,z)=>gps={x,z};
for(const lot of lots){
  const {cx:x,cz:z,w,d,survey}=lot,side=lot.side??1;
  const id=Z.listingForLot(lot).id;
  const dir=i=>({x,z,nx:[0,0,-1,1][i],nz:[-1,1,0,0][i],id});

  const grade=A.groundHeightAt(x,z),heights=[];
  for(let i=-13;i<=13;i++)for(let j=-13;j<=13;j++)heights.push(A.groundHeightAt(x+i,z+j));
  const ok=[0,1,2,3].filter(i=>C.cityLair.canBuild(dir(i)));
  const large=Math.min(w,d)>=42,valid=large&&ok.includes(side);
  total.large+=+large;total.frontGrade+=+valid;
  C.player.pos.set(x,grade,z);
  tick();
  const zone=frontier?F.lotZone:zones.get("plots-sale");
  const sign=frontier?survey.sign:P.signs().find(s=>s.lot===lot);
  gps=null;
  Z.setWaypoint(id);
  const tgt=sign&&zone?.find(sign.x,sign.z);
  const buy=zone.options.find(o=>o.id===(frontier?"frontier-lot-buy":"plots-sale-buy"));
  const found=tgt&&buy.canShow(tgt);
  assert.ok(found,id+" missing buy option at sign");
  total.sign++;
  if (gps&&zone.find(gps.x,gps.z)===tgt)total.gps++;
  C.player.pos.set(sign.x,grade,sign.z);
  buy.onSelect(tgt);
  tick();
  const p=P.ofLot(lot);
  if(p)total.deeds++;
  assert.ok(p,id+" no deed after buying");
  let launch;
  if(frontier) {
    const build=zone.options.find(o=>o.id==="frontier-lot-build");
    if(build.canShow(tgt))launch=build.next(tgt).find(o=>o.id==="frontier-lot-cellar")?.fn;
  } else {
    const own=zones.get("plots-own");
    let target;
    for(let i=-24;!target&&i<=24;i+=2)for(let j=-24;!target&&j<=24;j+=2){
      const t=own.find(x+i,z+j);
      if(t&&t.plot===p)target=t;
    }
    const act=target&&own.options.find(o=>o.id.startsWith("plots-own-act-")&&o.canShow(target)&&/underground lair/i.test(o.label(target)));
    if(act){launch=()=>act.onSelect(target);C.player.pos.set(target.x,grade,target.z);}
  }
  if(launch)total.option++;
  gps=null;
  if(launch)launch();
  const dug=!!p?.data.cellar;
  if(dug)total.dug++;
  let blocked="";
  if(dug){
    const used=p.data.cellar.side;
    assert.ok(ok.includes(used),id+" selected a sloped approach");
    const {nx,nz}=dir(used);
    function walk(){
      const ex=(gps.x-x)*nz-(gps.z-z)*nx,ez=(gps.x-x)*nx+(gps.z-z)*nz;
      if(Math.abs(ex-16.5)+Math.abs(ez-12.7)>.01)blocked="gps";
      let y=A.groundHeightAt(gps.x,gps.z);
      C.player.pos.set(gps.x,y,gps.z);
      C.camera.position.copy(C.player.pos);
      const mask=C.groundMaskSync();
      assert.equal(mask.filter(pt=>pt&&Math.hypot(pt.x-gps.x,pt.z-gps.z)<9).length,3,id+" uncut approach");
      for(let i=0;i<=109;i++){
        const v=12.7-.2*i;
        const u=16.5,q=new G.THREE.Vector3(x+u*nz+v*nx,0,z-u*nx+v*nz);
        const yy=C.groundAt(q.x,q.z,y);
        if(Math.abs(yy-y)>.21){blocked="drop "+v.toFixed(1)+" "+y.toFixed(2)+" -> "+yy.toFixed(2);break;}
        q.y=y=yy;
        assert.ok(C.ceilAt(q.x,q.z,y+.1)-y>2.65,id+" low ceiling");
        const b=q.clone();C.collide(b,.38,y+.42,y+1.7);
        if(b.distanceTo(q)>.01){blocked="wall "+v.toFixed(1);break;}
      }
      assert.ok(!blocked&&y<-3.9,id+" "+(blocked||"floor "+y));
      const xx=x+16.5*nz-9.1*nx,zz=z-16.5*nx-9.1*nz;
      C.player.pos.set(xx,y,zz);
      const locker=zones.get("lair-locker"),lockerTarget=locker.find(xx,zz);
      assert.ok(lockerTarget?.plot===p,id+" missing locker");
      assert.ok(locker.options.some(o=>o.id==="locker-cash-store"&&o.canShow(lockerTarget)));
      return lockerTarget.pos;
    }
    const stash=walk();
    total.walk++;
    if(total.dug<=2){
      const kind=total.dug===1?"tower":"mansion";
      const plan=D.catalog.findIndex(k=>k.kind===kind);
      const before=C.game.cash,box=p.data.cellar;
      C.player.pos.set(sign.x,grade,sign.z);
      assert.ok(D.build(p,plan),id+" "+kind+" construction");
      const b=survey?.building||lot._raised;
      assert.equal(C.game.cash,before-D.catalog[plan].cost);
      assert.equal(b.storeys,kind==="tower"?16:2);
      assert.ok(b.doors.length>0);
      if(kind==="tower"){
        assert.ok(b.stairPlan&&A.elevatorLots.some(l=>l.building===b));
        assert.ok(b.lift?.stops?.length>=16,id+" missing elevator stops");
      } else {
        assert.ok(b.hasHouseStair&&b._house.floors.length===2);
      }
      assert.equal(p.data.cellar,box);
      assert.equal(walk(),stash,id+" changed locker");
      total.afterBuild++;
      G.print(id,kind,b.storeys,"floors",b.lift?.stops?.length||0,"lift stops, stairs, second walk and locker passed");
    }
  }
  const fmt=v=>Number(v.toFixed(3));
  G.print(id,x,z,"grade",fmt(grade),"range",fmt(Math.min(...heights)),fmt(Math.max(...heights)),
    "front",side,"clear",ok.join(""),"ramp",p.data.cellar?.side??"-",blocked);
}
G.print(name,total);
assert.ok(lots.length>=(frontier?19:8));
assert.ok(total.large>=(frontier?19:5));
for(const k of ["sign","gps","deeds"])assert.equal(total[k],lots.length,name+" "+k);
for(const k of ["option","dug","walk"])assert.equal(total[k],total.large,name+" "+k);
assert.equal(total.afterBuild,2);
