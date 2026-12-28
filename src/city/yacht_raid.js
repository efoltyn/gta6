/* Yacht encounters share the cast, faction, restraints, damage, and ransom
   ledger in piracy.js. The ship is the frame of reference from the first
   step across the gunwale until the last boarder gets off. */
(function(C,T){
  "use strict";
  if(!C || !T)return;
  const g=C.game, V=T.Vector3;
  const {abs,hypot,min,max,sin,cos,atan2}=Math;
  const clamp=(v,a,b)=>min(b,max(a,v));
  const gap=(a,b)=>hypot(a.x-b.x,a.z-b.z);
  const angle=x=>atan2(sin(x),cos(x));
  const alive=a=>a && !a.dead && !a.destroyed && !a._husk && !a._reap && a.group?.parent;
  const fit=a=>alive(a)&&!(a.ko>0)&&!a.restraint&&!a._ragActive;
  const afloat=b=>alive(b)&&!b._stab?.capsized&&!b._stab?.flooded&&!(b.engineHp!=null&&b.engineHp<=0);
  const yacht=b=>/^yacht(46|88|156)?$/.test(b?._boatKey||b?._hullSpec?.key||b?.model?.detailStyle);
  const land=(x,z)=>!C.cityWaterAt?.(x,z) || (C.citySeaBedDepth?.(x,z)??10)<.85;
  const seat=()=>C.player?.driving && C.player._vehicle;
  const helm=b=>b && b===seat()&&!C.player.dead;
  const v=new V(), w=new V(), a0=new V(), a1=new V();
  const local=(b,p,out)=>b.group.worldToLocal(out.copy(p));
  const toSea=(b,p,out)=>b.group.localToWorld(out.copy(p));
  let active=null, run=0, cool=0, serial=0;
  function reserved(b){return b && (active?.target===b || (yacht(b) && helm(b)));}
  function onBoard(a,b){
    if(!alive(a)||a.pirateCrew||a._marinePolice||a.isPlayer||a.dead||a.culled)return false;
    // Seacrew and captain both put a transform between a seat and the ship.
    for(let n=a._npcAttached?.parent;n;n=n.parent) if(n===b.group){
      // Seat mirrors can be a frame behind, especially inside a cabin node.
      if(a.pos!==a.group.position)a.group.getWorldPosition(a.pos);
      return true;
    }
    if(a._npcAttached || !a.pos || !b._deckRig || gap(a.pos,b.pos)>b._hullSpec.loa*.65)return false;
    return !!b._deckRig.contains?.(a.pos.x,a.pos.y,a.pos.z);
  }
  function people(q){
    q.aboard.length=0;
    for(const a of C.cityPeds||[])if(onBoard(a,q.target))q.aboard.push(a);
  }
  function callerOK(a,q){
    return fit(a) && !a.child && !a._spawnHidden && !a._pirCaptured && !a.surrender &&
      a.kind!=="dog" && !a.animal && onBoard(a,q.target);
  }
  function nearPlayer(q){
    const p=C.player;
    return p && !p.dead && !g.busted && !C.cuffedPlayer?.on?.() &&
      !q.grabbed && !C.verbs?.playerHeld?.() && gap(p.pos,q.target.pos)<q.spec.loa*.65+65;
  }
  // Only a completed call starts a police response. Neither hearing a shot
  // nor having a phone in an inventory is a report.
  C.pirateEmergency=function(){
    const q=active;
    if(!q || !q.visible || q.state==="leave"||q.afterDeath)return null;
    return {canCall:!q.reported&&!q.dial&&!!nearPlayer(q),reported:!!q.reported,
      calling:!!q.dial,eta:q.reported?C.marinePolice?.status()?.eta??null:null};
  };
  C.pirateCallPolice=function(){
    if(!C.pirateEmergency()?.canCall || !C.phoneIsOpen?.())return false;
    active.dial=2;
    return true;
  };
  C.pirateCancelCall=function(){
    if(!active?.dial)return false;
    active.dial=0;return true;
  };
  function report(q,a){
    q.dial=0;q.caller=null;q.reported=a||C.player;
    q.retry=0;
    if(a)q.h.say(a,"I got through. They have our position.");
  }
  function calls(q,dt){
    if(!q.visible)return;
    if(q.dial){
      if(!nearPlayer(q))q.dial=0;
      else if((q.dial-=dt)<=0)report(q,null);
    }
    if(q.hailed&&!q.reported){
      if(q.caller){
        if(!callerOK(q.caller,q)){
          q.caller=null;q.wait=1.3;
        }else if((q.ring-=dt)<=0)report(q,q.caller);
      }else if((q.wait-=dt)<=0){
        // The currently exposed passengers matter, not the original crew manifest.
        q.wait=.7;
        const a=q.aboard.find(a=>callerOK(a,q)&&!a.armed)||q.aboard.find(a=>callerOK(a,q));
        if(a){q.caller=a;q.ring=3.4;q.h.say(a,"I'm calling the police.");}
      }
    }
    if(q.reported&&!q.sent&&(q.retry-=dt)<=0){
      q.retry=2;
      q.sent=!!C.marinePolice?.dispatch(q.target,q.members);
    }
  }

  // Derive routes from the same tread strips the player walks on. The
  // small yacht has two stairs and the largest has five, on alternating sides.
  function walkway(rec,side){
    const S=rec.spec,deck=rec.deck.decks,flights=[];
    for(const d of deck){
      if(abs(d.d-.36)>.001 || d.z>0)continue;
      let f=flights.at(-1);
      if(!f||f.x!==d.x||abs(d.z-f.last.z)>.38){f={x:d.x,first:d};flights.push(f);}
      f.last=d;
    }
    const aft=flights.find(f=>f.x*side>0&&f.first.top<S.deckY);
    if(!aft)return null;
    const platform=deck.filter(d=>d.top<1&&d.d>.4).sort((a,b)=>a.z-b.z)[0];
    if(!platform)return null;
    const path=[],add=(x,y,z)=>path.push(new V(x,y,z));
    add(aft.x,platform.top,platform.z-platform.d/2+.36);
    add(aft.x,platform.top,aft.first.z-.36);
    add(aft.x,aft.last.top,aft.last.z+.18);
    add(aft.x,S.deckY,aft.last.z+1.35);
    let floor=S.deckY+.05;
    for(const f of flights){
      if(f.first.top<S.deckY || f.last.top>S.helm.y)continue;
      const z=f.first.z-.47;
      // The main saloon has one opening on the centre line.
      if(path.length===4){
        add(side*.32,floor,path.at(-1).z+1.15);
        add(0,floor,z-.22);
      }else add(0,floor,z);
      add(f.x,floor,z);
      floor=f.last.top;
      add(f.x,floor,f.last.z+.12);
      add(f.x,floor,f.last.z+.62);
    }
    add(0,floor,path.at(-1).z+.36);
    add(0,floor,S.helm.z-2.1);
    add(S.helm.x,floor,S.helm.z-1.3);
    return path;
  }
  // Check the entire approach at launch so a skiff cannot arrive from
  // inland. Keep room to peel off if the yacht turns back to harbour.
  function fleet(b,routes,n){
    const at=b.pos,h=b.heading||0,s=sin(h),c=cos(h),starts=[];
    const traffic=[];
    for(const o of C.cityCars||[]){
      if(o===b||o.dead||!o.pos||gap(o.pos,at)>405||(!o._hullSpec&&o.model?.body!=="boat"))continue;
      const h=o.heading||0,m=C.marineHulls.specFor(o);
      traffic.push({x:o.pos.x,z:o.pos.z,c:cos(h),s:sin(h),w:(m?.beam||3)/2+5,l:(m?.loa||8)/2+5});
    }
    const probe={x:0,y:0,z:0,_ignoreRig:b._deckRig||b.group};
    function blocked(x,z){
      // A floating quay can have vertical fenders and no walkable top.
      if(C.collide){
        probe.x=x;probe.z=z;probe.y=C.citySeaHeightAt?.(x,z)||0;
        C.collide(probe,3.25,probe.y-.45,probe.y+1.3);
        if(hypot(probe.x-x,probe.z-z)>.002)return true;
      }
      for(const o of traffic){
        const dx=x-o.x,dz=z-o.z;
        if(abs(o.c*dx-o.s*dz)<o.w && abs(o.s*dx+o.c*dz)<o.l)return true;
      }
      return false;
    }
    for(let i=0;i<n;i++){
      const side=i%2?1:-1, path=routes[side],stern=path[0];
      // Try a shorter run inside the roadstead if the offshore lane is foul.
      for(const k of [1,.55,1.4,.2,.8,-.7,-1,-.35]){
        const u=side*((i<2?39:65)*abs(k)+abs(stern.x));
        const z=stern.z-(i<2?132+i*27:198+i*9)*(k<0?.65:1);
        const wp={x:at.x+c*u+s*z,z:at.z-s*u+c*z};
        if(starts.some(o=>gap(wp,o.at)<26))continue;
        const heading=h+atan2(stern.x-u,stern.z-z),sx=sin(heading),sz=cos(heading);
        let ok=true;
        for(const end of [-4,4])for(const off of [-1.2,1.2]){
          if(land(wp.x+sx*end+sz*off,wp.z+sz*end-sx*off))ok=false;
        }
        // Pontoons float in deep water too. Test the footprint the
        // autopilot will use, before the new skiff owns a deck.
        for(const end of [-2.74,0,2.74]){
          const x=wp.x+sx*end,z=wp.z+sz*end,y=C.citySeaHeightAt?.(x,z)||0;
          v.set(x,y,z);
          C.collide?.(v,1.012,y-.45,y+1.3);
          if(hypot(v.x-x,v.z-z)>.002)ok=false;
        }
        // Test both the initial line to the wake and the intercept ahead.
        for(const ahead of [0,min(135,max(0,b.v)*19)]){
          const steps=Math.ceil((stern.z+ahead-z)/4);
          for(let j=0;ok&&j<=steps;j++){
            const x=u+(stern.x+(i>1&&ahead?side*13:0)-u)*j/steps;
            const y=z+(stern.z-6+ahead-z)*j/steps;
            const px=at.x+c*x+s*y,pz=at.z-s*x+c*y;
            if(blocked(px,pz)||land(px,pz)||
               (y<stern.z-5 && j%2===0 && C.builtTopAt?.(px,pz,2)>-.25))ok=false;
          }
        }
        if(!ok)continue;
        starts.push({side,path,at:wp,heading});break;
      }
    }
    return starts;
  }
  function watch(dt,h,named,cd){
    if(g.state!=="playing"||active)return false;
    cool=max(0,cool-dt);
    const b=seat(),force=b && named===b && cd<=dt;
    if(!b || !yacht(b)||!afloat(b)||!helm(b)||C.CONFIG.PIRACY_CREWS<1 || h.canJoin()){
      run=0;return false;
    }
    if(!force && (cool>0||abs(b.v)<1.8)){run=max(0,run-dt);return false;}
    if(!force && (run+=dt)<18)return false;
    run=0;
    const spec=C.marineHulls.specFor(b),rec=spec && C.marineHulls.get(spec.key);
    if(!rec?.deck || land(b.pos.x,b.pos.z))return false;
    const routes={1:walkway(rec,1),[-1]:walkway(rec,-1)};
    if(!routes[1]||!routes[-1])return false;
    const starts=fleet(b,routes,spec.loa>=80?4:3);
    if(starts.length<2||!starts.some(o=>o.side===1)||!starts.some(o=>o.side===-1)){run=14;return false;}
    const q=active={life:210,id:"raid:"+(++serial),name:"Blue Strait",home:starts[0].at,
      raid:true,h,target:b,spec,starts,boats:[],members:[],aboard:[],state:"muster",assault:[],
      t:0,wait:2.8,dial:0,scan:0,slot:0,launch:0,age:0,hold:null,reported:null};
    h.record(q);
    return true;
  }
  // The first frame never builds the entire fleet. A separate pilot stays
  // at each tiller while two armed passengers go over the side.
  function muster(q,dt){
    if((q.launch-=dt)>0)return;
    q.launch=.085;
    const n=q.slot++,i=n>>2,k=n%4,L=q.starts[i];
    if(!L){
      if(!q.boats.length||!q.members.length)return q.h.disband(q,"empty");
      q.state="approach";q.visible=true;people(q);
      return;
    }
    if(k===0){
      const b=L.boat=q.h.spawnSkiff(L.at.x,L.at.z,L.heading,q);
      if(!b)return;
      b._seaCrewed=true;b._pirLane=L;b._pirHands=[];b._pirIndex=i;
      q.boats.push(b);return;
    }
    const b=L.boat;
    if(!b)return;
    const role=k===1?(i===0?"captain":"coxswain"):k===2?(i===0?"enforcer":i===1?"broker":"deckhand"):"deckhand";
    const a=q.h.mintPirate(b.pos.x,b.pos.z,role,q);
    if(q.posting){q.slot=n;q.launch=0;return;}
    if(!a)return;
    a._pirBoat=b;a._pirSeat=[0,0,5,i%2?3:4][k];
    a._pirPilot=k===1;a._pirSide=L.side;
    a._pirPath=L.path;a._pirLocal=new V();a._pirFace=0;
    a._pirDelay=k===2?0:1.45;a._pirReady=.25+q.members.length*.086;
    a.attackCD=.35+k*.25;
    if(!C.npcLife.attach(a,b.group,q.h.skiffSeat(b,a._pirSeat))){C.cityUnpostNpc(a);return;}
    b._pirHands.push(a);q.members.push(a);
  }
  function skipper(b){return b._pirHands.find(a=>fit(a)&&a._npcAttached?.parent===b.group);}
  function steer(q,b,dt){
    const t=q.target, L=b._pirLane, side=L.side;
    if(!afloat(b)||b.player||!skipper(b)){
      b._matched=0;
      if(!b.player&&alive(b)){b.v=b.vx=b.vz=0;}
      return;
    }
    const h=t.heading||0,s=sin(h),c=cos(h),speed=b._hullSpec.topMs;
    const leaving=q.state==="leave";
    const waiting=a=>fit(a)&&!a._pirPilot&&(leaving?a._pirDeck:!a._pirAboard);
    if(leaving&&!b._pirHands.some(waiting)){
      b._matched=0;
      C.marineAutopilot(b,dt,{x:b.pos.x-(s-side*c*.48)*90,z:b.pos.z-(c+side*s*.48)*90,speed});
      return;
    }
    const p=L.path[0];
    const other=q.boats.find(o=>o!==b && o._pirIndex<b._pirIndex && o._pirLane.side===side && afloat(o) &&
      o._pirHands.some(waiting));
    // The next boat waits outside the stern wake until the lane is clear.
    const cleared=!b._pirHands.some(waiting);
    const x=p.x+(other||cleared?side*13:0),z=p.z-(other?28:cleared?12:4.75);
    const tx=t.pos.x+c*x+s*z,tz=t.pos.z-s*x+c*z;
    const dx=tx-b.pos.x,dz=tz-b.pos.z,d=hypot(dx,dz);
    const tvx=t.vx||0,tvz=t.vz||0,lead=min(2,d/speed);
    const yaw=clamp(angle(h-(b._lastYaw??h))/dt,-.55,.55);
    b._lastYaw=h;
    if(d>18||cleared||other){
      b._matched=0;
      C.marineAutopilot(b,dt,{x:tx+tvx*lead,z:tz+tvz*lead,speed:min(speed,abs(t.v||0)+d*.45+2.5),arrive:1});
      return;
    }
    // Match the velocity of the platform before stepping off. Angular
    // motion of the stern matters on a long hull in a hard turn.
    const ux=tvx+yaw*(tz-t.pos.z),uz=tvz-yaw*(tx-t.pos.x);
    const k=min(2.15,7/max(.01,d)),vx=ux+dx*k,vz=uz+dz*k;
    const fx=vx-b.vx,fz=vz-b.vz,m=min(1,dt*7.2/max(.001,hypot(fx,fz)));
    b.vx+=m*fx;b.vz+=m*fz;
    b.v=hypot(b.vx,b.vz);
    if(b.v>speed){b.vx*=speed/b.v;b.vz*=speed/b.v;b.v=speed;}
    b.heading+=clamp(angle(h-b.heading),-dt*1.8,dt*1.8);
    const nx=b.pos.x+b.vx*dt,nz=b.pos.z+b.vz*dt;
    if(land(nx,nz)){b._matched=0;b.v=b.vx=b.vz=0;return;}
    b.pos.x=nx;b.pos.z=nz;b.group.position.copy(b.pos);b.group.rotation.y=b.heading;
    b._planing=clamp((b.v-4)/6,0,1);C.waterWakeFor?.(b,dt);
    const safe=d<.9 && hypot(b.vx-ux,b.vz-uz)<1.45 && abs(angle(b.heading-h))<.16 && abs(yaw)<.16;
    b._matched=safe?(b._matched||0)+dt:0;
    if(leaving || !safe || b._matched<.45 || b._across || !q.h.crewHolder(q,"boarding"))return;
    const next=b._pirHands.find(a=>!a._pirPilot&&fit(a)&&a._npcAttached&&!a._pirAboard&&!a._spawnHidden);
    if(!next || b._matched<next._pirDelay)return;
    if(q.state==="approach")q.state="board";
    b._across=next;
    next._pirDeck=true;next._cross=0;
    next._from=next.group.position.clone();
    C.npcLife.detach(next,{state:"walk"});
    next.group.visible=true;
  }
  function move(a,p,rate,dt){
    const u=a._pirLocal,x=p.x-u.x,y=p.y-u.y,z=p.z-u.z,d=hypot(x,y,z);
    if(d<.01){a.speed=0;return true;}
    const k=min(1,rate*dt/d);
    u.x+=x*k;u.y+=y*k;u.z+=z*k;
    a.speed=min(rate,d/dt);
    a._pirFace+=clamp(angle(atan2(x,z)-a._pirFace),-dt*7,dt*7);
    return k===1;
  }
  function place(q,a){
    if(!a._pirDeck || !fit(a)||C.verbs?.busy?.(a))return;
    const b=a._pirBoat,t=q.target;
    if(!a._pirAboard){
      const n=a._cross;
      // Walk up to the bow first, then vault the last gap. Both endpoints
      // are transformed again after buoyancy has moved the two hulls.
      const k=clamp(n/.62,0,1),u=clamp((n-.62)/.66,0,1);
      toSea(b,v.set(a._from.x*(1-k),.30+.41*k,a._from.z+(3.22-a._from.z)*k),a0);
      toSea(t,a._pirPath[0],a1);
      a.pos.lerpVectors(a0,a1,u);a.pos.y+=sin(u*Math.PI)*.61;
      a.group.rotation.y=b.heading+(a._back?Math.PI:0);
    }else{
      toSea(t,a._pirLocal,a.pos);
      a.group.rotation.y=t.heading+a._pirFace;
    }
    if(a.pos!==a.group.position)a.group.position.copy(a.pos);
    a.target?.copy?.(a.pos);
  }
  function transfer(q,a,dt){
    const b=a._pirBoat;
    const ready=afloat(b)&&b._matched&&!b.player;
    const air=a._back?(1.28-a._cross)/.66:(a._cross-.62)/.66;
    if(a.char){
      if(ready && air>0 && air<1 && (a._back||q.state!=="leave")){
        const pose=a.char.airPose ||= {};
        pose.t=.66*air;pose.rise=max(0,1-air*2);pose.fall=max(0,air*2-1);
      }else a.char.airPose=null;
    }
    if(a._back&&!ready){
      // Lost the pickup. Stay on the swim platform and try again.
      b._across=null;a._back=false;a._pirAboard=true;
      a._pirLocal.copy(a._pirPath[0]);a._way=0;return;
    }
    a._cross+=a._back?-dt:dt;a.speed=2.7;
    if(!ready || a._cross<=0 || (q.state==="leave"&&!a._back)){
      if(a.char)a.char.airPose=null;
      b._across=null;a._back=false;a._pirDeck=false;a._cross=0;
      if(afloat(b)&&!b.player)C.npcLife.attach(a,b.group,q.h.skiffSeat(b,a._pirSeat));
      else {a.controlled=false;a._overboard=true;}
      return;
    }
    if(a._cross>=1.28){
      if(a.char)a.char.airPose=null;
      b._across=null;a._pirAboard=true;
      a._pirLocal.copy(a._pirPath[0]);a._way=1;
      q.h.boarded();
      if(q.state==="board"||q.state==="approach")q.state="fight";
      q.count=(q.count||0)+1;
      b._matched=0;
    }
    place(q,a);
  }

  function behindCabin(a,t){
    if(!C.marineCabinBetween)return false;
    a0.copy(a.pos);a0.y+=a._npcAttached?.anchor?.pose==="sit"?1:1.3;
    a1.copy(t.pos);a1.y+=t._npcAttached?.anchor?.pose==="sit"?1:1.15;
    a1.sub(a0);
    const d=a1.length();
    return d>.05 && C.marineCabinBetween(active.target,a0,a1.multiplyScalar(1/d),d);
  }
  function attack(a,t,dt){
    if(!fit(a)||!a.armed||a.ammo<=0||!t||t.dead)return;
    a.rage=t;
    a.attackCD=max(0,(a.attackCD||0)-dt);
    if(a.attackCD>0)return;
    if(behindCabin(a,t)){a.attackCD=.23;return;}
    C.cityNpcAttack?.(a,t,dt);
  }
  function closest(a,list,limit,accept){
    let best=null;
    for(const b of list||[]){
      if(!fit(b)||b===a||!b.pos||!accept(b))continue;
      const d=a.pos.distanceToSquared(b.pos);
      if(d<limit*limit){limit=Math.sqrt(d);best=b;}
    }
    return best;
  }
  const armed=a=>a.armed&&!a.surrender;
  const captive=a=>!a.armed&&!a.child&&!a.vendor&&!a._pirCaptured&&!a._spawnHidden&&
    !a.animal&&a.kind!=="dog"&&!C.isProtectedActor?.(a);
  function seize(q,a,t,dt){
    if(q.hold||q.grab||q.state==="leave"||t.restraint||!fit(t))return false;
    local(q.target,t.pos,w);
    // A person one storey away cannot be taken through the ceiling.
    if(abs(w.y-a._pirLocal.y)>.78 || gap(w,a._pirLocal)>2.8 || behindCabin(a,t))return false;
    if(C.clearLineOfFire&&!C.clearLineOfFire(a.pos.x,a.pos.y+1.1,a.pos.z,t.pos.x,t.pos.y+1.1,t.pos.z))return false;
    if(gap(w,a._pirLocal)>1.05){w.y=a._pirLocal.y;move(a,w,1.9,dt);return true;}
    a.speed=0;
    a._pirFace=atan2(w.x-a._pirLocal.x,w.z-a._pirLocal.z);
    if(a._seizing!==t){a._seizing=t;a._grip=.95;q.h.say(a,"Hands up.");}
    if((a._grip-=dt)>0)return true;
    const hold=q.h.take(t,{by:q.id,crew:q,threat:a,vessel:q.target,stake:true,limit:150});
    if(!hold)return false;
    t._pirCaptured=true;q.hold=hold;hold._onDeck=true;
    q.guard=a;q.state="hostage";q.caller=null;q.wait=2;
    return true;
  }
  function grab(q,a){
    if(q.grab||q.grabbed||q.released||q.hold||C.player.dead)return;
    // Bring the real player out of the chair. The grab verb provides the
    // paired animation and its normal keyboard and touch struggle controls.
    if(helm(q.target)){
      if(!q.target._deckRig?.active)return;
      C.boatStandUp?.(q.target);
    }
    if(C.player.driving || a.pos.distanceTo(C.player.pos)>2.2)return;
    q.grab=C.verbs?.grab?.(a,C.player,{
      holdFor:8,then:"set",
      onContact(){
        if(active!==q)return;
        q.grabbed=true;q.state="held";q.dial=0;
        q.h.say(a,"Wallet. Now.");
      },
      onEnd(s){
        if(active!==q)return;
        const held=q.grabbed;
        q.grabbed=false;q.grab=null;
        if(!held)return;
        q.released=true;
        if(s?.result?.outcome==="escaped" || s?.result?.outcome==="interrupted" || !fit(a)){
          q.hostile=true;q.state="fight";return;
        }
        if(!C.player.dead){
          const n=Math.floor((g.cash||0)*.24);
          if(n>0&&C.city.spend?.(n))a.cash=(a.cash||0)+n;
        }
        q.state="leave";
      }
    });
  }
  function boarder(q,a,dt){
    if(!fit(a)||C.verbs?.busy?.(a))return;
    const p=C.player,t=q.target,path=a._pirPath;
    const enemy=closest(a,q.aboard,24,armed)||closest(a,q.police,30,armed);
    if(q.state==="leave"){
      // Retreat along the same passages, rather than running over the gunwale.
      a.rage=null;
      if(a._way>0&&move(a,path[a._way-1],3,dt))a._way--;
      if(!a._way){
        a.speed=0;
        const b=a._pirBoat;
        if(!b._across&&b._matched>=.45&&afloat(b)&&!b.player){
          a._back=true;a._pirAboard=false;a._cross=1.28;b._across=a;
        }
      }
      place(q,a);return;
    }
    if(q.guard===a&&q.hold){
      a.speed=0;if(enemy)attack(a,enemy,dt);return;
    }
    if(!enemy&&!q.grab&&!q.hold){
      const victim=closest(a,q.aboard,2.9,captive);
      if(victim&&seize(q,a,victim,dt)){place(q,a);return;}
    }
    // One man through each choke point. The first takes the bridge,
    // the next covers the stairs, the others fan out on the lower decks.
    const rank=q.assault.indexOf(a);
    const end=rank<=0?path.length:rank===1?path.length-2:rank===2?7:rank===3?5:4;
    let close=false;
    for(let i=0;i<rank;i++){
      const ahead=q.assault[i];
      if(ahead._pirLocal.distanceToSquared(a._pirLocal)<1.1 &&
        ahead._way>=a._way && ahead._way<end){close=true;break;}
    }
    if(a._way<end&&!close){
      if(move(a,path[a._way],2.8,dt))a._way++;
    }else if(rank>2&&!close){
      const x=a._pirSide*(rank===3?.85:rank<6?1.65:2.3);
      move(a,w.set(x,path[3].y,path[3].z+(rank<6?1.9:.55)),1.8,dt);
    }else a.speed=0;
    if(enemy)attack(a,enemy,dt);
    const riding=helm(t);
    if(!riding&&!p.dead&&!p.driving&&!q.grab){
      const rel=local(t,p.pos,w);
      if(abs(rel.y-a._pirLocal.y)<1 && gap(rel,a._pirLocal)<16 &&
        (!C.clearLineOfFire||C.clearLineOfFire(a.pos.x,a.pos.y+1.25,a.pos.z,p.pos.x,p.pos.y+1.25,p.pos.z))){
        if(q.hostile||C.cityHasGun?.()){
          q.hostile=true;
          a._pirFace=atan2(rel.x-a._pirLocal.x,rel.z-a._pirLocal.z);
          if(!enemy)attack(a,C.city.playerActor,dt);
        }else if(!q.hold&&gap(rel,a._pirLocal)<1.35&&!behindCabin(a,p))grab(q,a);
        else if(!q.hold&&a._way>=path.length&&gap(rel,a._pirLocal)<5&&!behindCabin(a,p)){
          rel.y=a._pirLocal.y;move(a,rel,2.3,dt);
        }
      }
    }
    if(a._way>=path.length&&riding&&!q.hold&&!q.grab&&!q.released)grab(q,a);
    place(q,a);
  }
  function standDown(q){
    if(!q || q!==active || !q.h.canJoin())return false;
    if(q.grab&&!q.grab.done)C.verbs?.release?.(q.grab,"set");
    if(q.hold){
      q.hold.ped._pirCaptured=false;
      q.h.release(q.hold.ped,"released");
      q.hold=q.guard=null;
    }
    q.state="leave";q.dial=0;q.caller=null;q.joined=true;
    for(const a of q.members){a.rage=null;a.huntPlayer=0;}
    return true;
  }
  function finish(q,why){
    if(q!==active)return;
    active=null;run=0;cool=240+q.h.rnd()*150;
    if(q.grab&&!q.grab.done)C.verbs?.release?.(q.grab,"set");
    if(q.hold){
      q.hold.ped._pirCaptured=false;
      q.h.release(q.hold.ped,why==="wiped"?"rescued":"released");
    }
    if(q.sent)C.marinePolice?.clear();
    for(const a of q.members){
      if(a.dead&&a._npcAttached)C.npcLife.detach(a,{state:"dead"});
      if(a.char&&a._pirDeck)a.char.airPose=null;
      a._pirDeck=false;a._pirCrew=null;a._pirBoat=null;
    }
  }
  function reset(){
    if(active)active.h.disband(active,"reset");
    active=null;run=cool=0;
  }
  function step(q,dt){
    if(g.state!=="playing")return;
    q.age+=dt;
    // The death camera still needs the shooter and both boats.
    if(C.player.dead){
      q.dial=0;q.caller=null;q.afterDeath=(q.afterDeath||0)+dt;
      if(q.afterDeath>12)q.h.disband(q,"lost");
      return;
    }
    if(q.afterDeath||!afloat(q.target)||gap(q.target.pos,C.player.pos)>500)return q.h.disband(q,"lost");
    if(q.state==="muster"){muster(q,dt);return;}
    if(!q.members.some(fit))return q.h.disband(q,"wiped");
    q.t+=dt;
    if((q.scan-=dt)<=0){
      q.scan=.24;people(q);
      q.police=q.sent?C.marinePolice?.status()?.crew:null;
    }
    if(q.hold && (!C.cityHostageOf(q.hold.ped)||!fit(q.guard))){
      q.hold.ped._pirCaptured=false;
      q.h.release(q.hold.ped,"rescued");q.hold=null;
      q.state="leave";
    }
    if(q.state!=="leave")calls(q,dt);
    let range=Infinity;
    for(const b of q.boats){
      if(!afloat(b)||b.player){
        for(const a of b._pirHands){
          if(a._npcAttached?.parent===b.group && !a.dead){
            C.npcLife.detach(a,{state:"flee"});a.controlled=false;a._overboard=true;
          }
        }
        continue;
      }
      steer(q,b,dt);
      const d=gap(b.pos,q.target.pos)-q.spec.sternOffset;
      if(skipper(b))range=min(d,range);
    }
    if(!q.hailed&&range<90){
      q.hailed=true;q.h.burnCovers(q);
      C.city.note?.("Skiffs closing astern",2.5);
      q.h.say(q.h.crewHolder(q,"boarding"),"Stop the boat!");
    }
    q.assault.length=0;
    for(const a of q.members){
      if(!fit(a)){
        if(a._pirBoat._across===a){
          a._pirBoat._across=null;a._pirDeck=false;a._overboard=true;
          if(a.char)a.char.airPose=null;
        }
      }else if(a._pirAboard&&!a._overboard&&a!==q.guard)q.assault.push(a);
    }
    for(const a of q.members){
      if(!fit(a)||a._overboard)continue;
      if(a._spawnHidden && (!a._tailorJ||a._tailorJ.done)){
        a._spawnHidden=false;a.group.visible=true;
        if(a._npcAttached)a._npcAttached.oldVisible=true;
      }
      if(a._npcAttached&&a.pos!==a.group.position)a.group.getWorldPosition(a.pos);
      if(q.hailed&&!a._pirPilot&&a.armed&&q.state!=="leave"&&(a._pirReady-=dt)<=0){
        a._pirReady=.6;
        C.gunDiscipline?.trigger(a,"order",2);
      }
      if(a._pirDeck){
        if(a._pirAboard)boarder(q,a,dt);
        else transfer(q,a,dt);
      }else if(a._npcAttached&&q.hailed&&!a._pirPilot){
        const mark=closest(a,q.police,28,armed)||closest(a,q.aboard,25,armed);
        if(mark&&q.state!=="leave")attack(a,mark,dt);
      }
    }
    if(!q.joined)for(const a of q.aboard)if(fit(a)&&armed(a)&&q.hailed){
      const threat=closest(a,q.members,29,b=>b.armed&&!b._overboard);
      if(threat)attack(a,threat,dt);
    }
    const deckThreat=q.members.some(a=>a._pirDeck&&fit(a));
    if(!deckThreat && (range>475 || q.t>95 || !q.h.crewHolder(q,"boarding")))q.state="leave";
    if(q.t>210)q.state="leave";
    if(q.state==="leave"){
      q.depart=(q.depart||0)+dt;
      if((!deckThreat&&range>245)||q.depart>80)q.h.disband(q,"standdown");
    }
  }
  C.onUpdate(38.86,()=>{
    if(active)for(const a of active.members)if(a._pirDeck)place(active,a);
  });
  C.yachtRaids={watch,reserved,step,finish,standDown,reset,current:()=>active};
})(window.CBZ,window.THREE);
