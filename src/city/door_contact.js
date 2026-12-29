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
  /* WHERE ON IT. The hand goes to the HANDLE, and only when he stands before the leaf with the handle within his arm
     and in front of him: owner, "the open doorknob animation shows up when I'm far right or left of door". It used to
     go to the panel straight in front of him, clamped to the door's edge when he stood beside it: a hand that turned
     a knob in the air. At the hinge half of a door it is a flat hand on the leaf, and beside the doorway nothing.
     The boot goes beside the lock, as near to it as the leg reaches without his feet going sideways.
     (The hatch or gate owner already supplied a point. A door that slides has no leaf on a hinge: the panel before him.) */
  function panel(d,p,x,z){
    let tx=d.dirX,tz=d.dirZ;
    if(tx==null||tz==null){
      if(d.runX!=null){tx=d.runX?1:0;tz=d.runX?0:1;}
      else if(d.inx!=null&&d.inz!=null){tx=-d.inz;tz=d.inx;}
      else return {x,z};
    }
    const len=Math.hypot(tx,tz);
    if(!len)return {x,z};
    tx/=len;tz/=len;
    const dx=p.pos.x-x,dz=p.pos.z-z,half=Math.max(0,(d.w||1)*.5-.09);
    const along=Math.max(-half,Math.min(half,dx*tx+dz*tz)),side=dx*tz-dz*tx>0?-1:1;
    return {x:x+tx*along,z:z+tz*along,nx:tz*side,nz:-tx*side};
  }
  function onLeaf(d,p,x,z,kick){
    const W=C.doorwork,b=W&&W.before(d,p.pos);
    if(!b)return panel(d,p,x,z);
    const L=b.L,g=L.grip,k=(C.playerChar?.metric?.height||1.82)/1.82;
    if(kick){
      if(b.off>.22)return null;
      const a=Math.max(.16,Math.min(L.L-.11,b.a+Math.max(-.3,Math.min(.3,g.x-.07-b.a))));
      const q=W.spot(L,b.side,a,Math.min(L.H*.6,Math.max(.62,.88*k)),0);
      return {x:q.x,z:q.z,nx:-q.nx,nz:-q.nz,L,a};
    }
    const yaw=C.playerChar?.group?.rotation.y??Math.atan2(-b.nx,-b.nz),deep=b.s-L.t;
    if(b.off>.12||deep<.18||deep>1.25||-(Math.sin(yaw)*b.nx+Math.cos(yaw)*b.nz)<.5)return null;
    const lat=g.x-b.a,hand=Math.abs(lat)<=.55;
    const q=W.spot(L,b.side,hand?g.x:Math.max(.12,Math.min(L.L-.12,b.a)),hand?g.y:1.24*k,hand?g.out:.012);
    return {x:q.x,y:q.y,z:q.z,nx:-q.nx,nz:-q.nz,bar:hand&&!!g.bar,palm:!hand,L};
  }
  /* What a lock is worth, in boots of a grown man, and what follows when it goes (city/doorwork.js asks, whatever it
     was that struck it). told: every blow of the player's; gave: before the leaf goes. */
  C.doorTerms=function(d,me){
    const D=C.cityUnitDoors;
    if(d.wx!=null){
      const locked=!!d._playerLock?.(d),home=d._homeLot;
      return {locked,hits:d._shopNight?4:3+2*(home&&C.cityHomeDoor?.level(home)||0),
        told:me?(gives,kind)=>C.cityPanicRaise?.(d.wx,d.wz,kind==="fist"?.2:.6):null,
        gave:me?()=>{
          if(locked)C.cityHome?.kickIn(d);
          else if(!home)C.cityCrime?.(30,{x:d.wx,z:d.wz,type:"burglary"});
          if(home)C.cityHomeDoor?.broken(home);
        }:null};
    }
    const locked=!!D&&!D.mayOpen(d),chain=C.cityMotelChained?.(d);
    return {locked,hits:d.noForce?8:d.thin?1:chain?(d.unlocked?2:6):3,
      told:me?(gives,kind)=>{
        d.kicks=(d.kicks||0)+1;
        C.cityPanicRaise?.(d.x,d.z,gives?1.2:kind==="fist"?.25:.7);
        if(locked&&(gives||kind!=="fist"))C.cityCrime?.(gives?70:30,{x:d.x,z:d.z,type:"burglary"});
      }:null};
  };
  // Wear belongs to one lock. Deduct effort only when the boot lands.
  function contact(d,x,z,kick,permitted,resistance,open,impact){
    const p=C.player;
    if(!ready(p)||!toward(p,x,z,kick))return false;
    const now=performance.now();
    if(!kick&&last===d&&now<until)return false;
    const at=onLeaf(d,p,x,z,kick);
    if(!at)return false;
    const power=C.careerBuild?.stats().strength||1;
    const load=(d._doorWear||0)+power;
    const gives=permitted||kick&&load+.0001>=resistance;
    const began=C.doorAttempt?.(at,kick,gives,()=>{
      if(!ready(p)||Math.hypot(p.pos.x-x,p.pos.z-z)>1.85||d.demolished||d.open===true)return;
      if(kick&&!permitted){
        d._doorWear=gives?0:load;
        d._loudT=(C.now||0)/1000;
        impact?.(gives);
      }
      if(gives){open();last=null;}
      else {
        d.shakeT=kick ? .22 : .13;d.shakeA=.012;d.shakeL=at.L?.i||0;
        if(C.worldSfx)C.worldSfx(kick?"punch":at.palm?"door_knock":"empty",x,z,{ref:kick?7:2,volume:kick ? .88 : .52});
        else C.sfx?.(kick?"punch":"empty");
      }
    });
    if(began){last=d;until=now+1150;}
    return !!began || kick;
  }
  function fail(d,x,z){return contact(d,x,z,false,false,Infinity,()=>{});}
  // A door of the town's, within his leg and before him. any: one that would let him through as well.
  function ahead(p,any){
    const D=C.cityUnitDoors,W=C.doorwork,u=D?.at(p.pos.x,p.pos.z,1.55,p.pos.y);
    if(W&&u&&!u.open&&!u._broken&&!u.demolished&&(any||!D.mayOpen(u))&&toward(p,u.x,u.z,true))return u;
    let best=null,bd=2.26;
    for(const dr of W&&C.cityDoorsNear?.()||[]){
      if(!W.shut(dr)||!any&&!dr._playerLock||!toward(p,dr.wx,dr.wz,true))continue;
      const floor=dr.col?.y0??dr.building?.group?.position.y??0;
      if(Math.abs(p.pos.y-floor)>1.8||!any&&!dr._playerLock(dr))continue;
      const d=(dr.wx-p.pos.x)**2+(dr.wz-p.pos.z)**2;
      if(d<bd){best=dr;bd=d;}
    }
    return best;
  }
  // The boot. It goes to the leaf's face; what the leaf does then is city/doorwork.js, and when it gives he
  // goes in after his own weight.
  function boot(d){
    const p=C.player,W=C.doorwork,at=onLeaf(d,p,d.wx??d.x,d.wz??d.z,true);
    if(!at)return false;
    const kind=C.riotShield?.held?.(C.playerChar)?"shield":"boot",gives=W.would(d,kind,p);
    return !!C.doorAttempt?.(at,true,gives,()=>{
      if(!ready(p)||!W.shut(d)||Math.hypot(p.pos.x-at.x,p.pos.z-at.z)>1.85)return;
      const y=(p.pos.y||0)+.86*(C.playerChar?.metric?.height||1.82)/1.82;
      if(W.hit(d,{x:at.x,y,z:at.z,bx:at.nx??0,bz:at.nz??0,kind,by:p})==="gave"){last=null;C.verbs?.step?.(p,at.nx,at.nz,.62,.46);}
    })||kind!=="shield";
  }
  function special(kick){
    return !!(C.airDoorTry?.(kick)||C.tankHatchTry?.(kick)||C.garageDoorTry?.(kick)||C.fortDoorTry?.(kick)||C.compoundDoorTry?.(kick)||C.bunkerDoorTry?.(kick));
  }
  C.doorContact=contact;
  C.doorDenied=fail;
  // A blow with nobody before it: is there a shut door. It is kicked: a locked one by default, any with `any`.
  C.doorStrike=any=>{
    const p=C.player;
    if(!ready(p)||C.cityHasGun?.())return false;
    const d=ahead(p,any===true);
    return d?boot(d):special(true);
  };
  C.doorAhead=()=>{const p=C.player;return ready(p)&&!C.cityHasGun?.()?ahead(p,true):null;};
  C.onUpdate?.(40.81,dt=>{
    if((scan-=dt)>0)return;
    scan=.09;
    const p=C.player;
    if(!ready(p)||(p.moveX||0)**2+(p.moveZ||0)**2<.12||C.heldItem?.placeable?.())return;
    special(false);
  });
})(window.CBZ);
