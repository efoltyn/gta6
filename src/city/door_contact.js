// Doors are scenery until a stride or a blow actually reaches a leaf.
// Each owner still decides who has a key, how the door moves and who hears.
(function(C){
  "use strict";
  const g=C.game;
  const ready=p=>g.mode==="city"&&g.state==="playing"&&p?.pos&&!p.dead&&!p.driving&&!p._aircraft&&!p.seated&&!p.swimming&&!p.prone&&!p._mountedAnimal;
  let last,until=0,scan=0;
  function toward(p,x,z,kick){
    const dx=x-p.pos.x,dz=z-p.pos.z,d=dx*dx+dz*dz;
    if(d<.002||d>(kick?2.25:1.96))return false;
    const mx=p.moveX||0,mz=p.moveZ||0;
    if(mx*mx+mz*mz>.12&&(mx*dx+mz*dz)>.34*Math.sqrt((mx*mx+mz*mz)*d))return true;
    const yaw=C.cam?.yaw??0;
    return kick&&-Math.sin(yaw)*dx-Math.cos(yaw)*dz>.54*Math.sqrt(d);
  }
  // Target the panel directly in front of the player. The old centre ray
  // pulled the body along the wall on approach, then kicked it sideways
  // when the player backed up to make room for the first swing.
  function onLeaf(d,p,x,z){
    let tx,tz;
    if(d.dirX!=null&&d.dirZ!=null){tx=d.dirX;tz=d.dirZ;}
    else if(d.runX!=null){tx=d.runX?1:0;tz=d.runX?0:1;}
    else if(d.inx!=null&&d.inz!=null){tx=-d.inz;tz=d.inx;}
    else return {x,z}; // The hatch or gate owner already supplied a point.
    const len=Math.hypot(tx,tz);
    if(!len)return {x,z};
    tx/=len;tz/=len;
    const dx=p.pos.x-x,dz=p.pos.z-z;
    const half=Math.max(0,(d.w||1)*.5-.09);
    const along=Math.max(-half,Math.min(half,dx*tx+dz*tz));
    const side=dx*tz-dz*tx>0?-1:1;
    return {x:x+tx*along,z:z+tz*along,nx:tz*side,nz:-tx*side};
  }
  // Wear belongs to one lock. Deduct effort only when the boot lands.
  function contact(d,x,z,kick,permitted,resistance,open,impact){
    const p=C.player;
    if(!ready(p)||!toward(p,x,z,kick))return false;
    const now=performance.now();
    if(!kick&&last===d&&now<until)return false;
    const power=C.careerBuild?.stats().strength||1;
    const load=(d._doorWear||0)+power;
    const gives=permitted||kick&&load+.0001>=resistance;
    const began=C.doorAttempt?.(onLeaf(d,p,x,z),kick,gives,()=>{
      if(!ready(p)||Math.hypot(p.pos.x-x,p.pos.z-z)>1.85||d.demolished||d.open===true)return;
      if(kick&&!permitted){
        d._doorWear=gives?0:load;
        d._loudT=(C.now||0)/1000;
        impact?.(gives);
      }
      if(gives){open();last=null;}
      else {
        d.shakeT=kick ? .22 : .13;
        if(C.worldSfx)C.worldSfx(kick?"punch":"empty",x,z,{ref:kick?7:2,volume:kick ? .88 : .52});
        else C.sfx?.(kick?"punch":"empty");
      }
    });
    if(began){last=d;until=now+1150;}
    return !!began || kick;
  }
  function fail(d,x,z){return contact(d,x,z,false,false,Infinity,()=>{});}
  function street(p){
    const L=C.cityDoorsNear?.();
    if(!L)return false;
    let best,bd=2.26;
    for(const dr of L){
      if(dr.open||dr.demolished||!dr._playerLock||!toward(p,dr.wx,dr.wz,true))continue;
      const floor=dr.col?.y0??dr.building?.group?.position.y??0;
      if(Math.abs(p.pos.y-floor)>1.8||!dr._playerLock(dr))continue;
      const d=(dr.wx-p.pos.x)**2+(dr.wz-p.pos.z)**2;
      if(d<bd){best=dr;bd=d;}
    }
    if(!best)return false;
    const hits=best._shopNight?4:3+2*(C.cityHomeDoor?.level(best._homeLot)||0);
    return contact(best,best.wx,best.wz,true,false,hits,()=>{
      C.cityHome?.kickIn(best);
      if(best._homeLot)C.cityHomeDoor?.broken(best._homeLot);
      if(!best.open){best._kicked=true;best.open=true;best.hold=2.5;}
    },()=>C.cityPanicRaise?.(best.wx,best.wz,.6));
  }
  function unit(p){
    const D=C.cityUnitDoors,d=D?.at(p.pos.x,p.pos.z,1.55,p.pos.y);
    if(!d||d.open||D.mayOpen(d))return false;
    const chain=C.cityMotelChained?.(d);
    const hits=d.noForce?8:d.thin?1:chain?(d.unlocked?2:6):3;
    return contact(d,d.x,d.z,true,false,hits,()=>{
      d.forced=true;D.setOpen(d,true,"kick",p);d._who=null;d.tv=8;
    },gives=>{
      d.kicks=(d.kicks||0)+1;
      C.cityPanicRaise?.(d.x,d.z,gives?1.2:.7);
      C.cityCrime?.(gives?70:30,{x:d.x,z:d.z,type:"burglary"});
      if(!gives)D.shake?.(d);
    });
  }
  function special(kick){
    return !!(C.airDoorTry?.(kick)||C.tankHatchTry?.(kick)||C.garageDoorTry?.(kick)||C.fortDoorTry?.(kick)||C.compoundDoorTry?.(kick)||C.bunkerDoorTry?.(kick));
  }
  C.doorContact=contact;
  C.doorDenied=fail;
  C.doorStrike=()=>{
    const p=C.player;
    if(!ready(p)||C.cityHasGun?.())return false;
    return unit(p)||street(p)||special(true);
  };
  C.onUpdate?.(40.81,dt=>{
    if((scan-=dt)>0)return;
    scan=.09;
    const p=C.player;
    if(!ready(p)||(p.moveX||0)**2+(p.moveZ||0)**2<.12||C.heldItem?.placeable?.())return;
    special(false);
  });
})(window.CBZ);
