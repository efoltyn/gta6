// Guests own their inventory and warrants. The host owns physical cars,
// officers, sightings and dispatch. Replicate transitions only.
(function(C){
  "use strict";
  const net=C.net,g=C.game;
  if(!net)return;
  const cases=new Map(),offenders=[],offers=new Map(),pending=new Map();
  let last=-1,serial=0;
  const fromHost=m=>net.guest()&&m.id===net.hostId&&g.mode==="city";
  const actor=id=>C.netRemoteActor?.(id);
  const target=id=>net.isHost()&&net.players.has(id)&&g.mode==="city";
  const coord=r=>r?.driving&&r.carWay?.last()||r?.way?.last()||r?.pos;
  const send=(to,e,data)=>net.sendEv({e,to,...data});
  function reset(){
    cases.clear();offers.clear();offenders.length=0;last=-1;
    for(const request of pending.values())if(request.paid)C.carBomb?.refund();
    pending.clear();net.individualHeat=false;
  }
  function state(){
    if(!net.guest()||g.mode!=="city"||g.state!=="playing")return;
    const stars=g.busted||C.player.dead?0:g.wanted|0;
    if(last===stars)return;
    last=stars;send(net.hostId,"caseStatus",{s:stars});
  }
  function ask(id){if(target(id))send(id,"caseSync",{});}
  net.on("welcome",reset);net.on("_offline",reset);
  net.on("join",m=>ask(m.id));
  net.on("host",()=>{reset();if(net.isHost())for(const id of net.players.keys())ask(id);});
  net.on("leave",m=>{
    cases.delete(m.id);
    for(const [n,r] of offers)if(r.id===m.id)offers.delete(n);
  });
  net.onEv("caseSync",m=>{
    if(!fromHost(m))return;
    net.individualHeat=true;last=-1;state();
  });
  net.onEv("caseStatus",m=>{
    if(!target(m.id)||!Number.isInteger(m.s)||m.s<0||m.s>5)return;
    if(!m.s){cases.delete(m.id);return;}
    const prev=cases.get(m.id);
    if(prev?.wanted===m.s)return;
    cases.set(m.id,{id:m.id,wanted:m.s,dispatch:m.s>(prev?.wanted||0)||!!prev?.dispatch,actor:null,x:0,z:0});
  });
  C.netWanted=id=>net.isHost()&&id!==net.id?(cases.get(id)?.wanted||0):g.wanted|0;
  C.netHeat=(id,s)=>{
    if(target(id)&&s>0&&s<=5)send(id,"caseFloor",{s});
  };
  net.onEv("caseFloor",m=>{
    if(!fromHost(m)||!(m.s>0&&m.s<=5))return;
    C.cityRaiseStars?.(m.s,"Police report");state();
  });
  // The pilot's hidden on-foot rig stays at the runway while the aircraft moves.
  // Sample the flight once per case update for army dispatch and interception.
  function airborne(q,r,p){
    if(!r.fly||performance.now()-r.fly.up>750)return null;
    const pos=r.carVis?.parent?r.carVis.position:p;
    const agl=pos.y-(C.floorAt?.(pos.x,pos.z)||0);
    if(!(agl>8))return null;
    const m=r.fly.motion,f=q.track||(q.track={remote:true,airborne:true});
    f.x=pos.x;f.y=pos.y;f.z=pos.z;f.agl=agl;
    f.vx=m?.vx||0;f.vy=m?.vy||0;f.vz=m?.vz||0;
    f.speed=Math.hypot(f.vx,f.vy,f.vz)||p.v||0;
    f.craftKind=r.fly.type.startsWith("heli")?"heli":"plane";
    f.fastAir=f.craftKind!=="heli"&&(f.speed>58||agl>125);
    return f;
  }
  C.netFugitives=()=>{
    offenders.length=0;
    if(net.isHost())for(const q of cases.values()){
      const r=actor(q.id),p=coord(r);
      if(!p||r.loading||r.dead||!r.pos)continue;
      q.flight=airborne(q,r,p);q.x=q.flight?.x??p.x;q.z=q.flight?.z??p.z;q.actor=r;offenders.push(q);
    }
    return offenders;
  };
  // The witness's location travels with a completed report, even after a flight.
  C.netReport=(r,heat,type,x,z)=>{
    if(!target(r.netId)||actor(r.netId)!==r)return;
    send(r.netId,"witness",{heat,type,x,z});
  };
  net.onEv("witness",m=>{
    if(!fromHost(m)||C.player.dead||!(m.heat>0)||!Number.isFinite(m.x+m.z))return;
    C.cityReport?.(m.heat,{x:m.x,z:m.z,type:m.type});state();
  });
  C.netOffense=(r,heat,type,x,z,seen)=>{
    if(!r||r.dead||!target(r.netId))return;
    if(seen||C.cityLaw?.copWitness?.(x,z))C.netReport(r,heat,type,x,z);
    else C.cityTagWitnesses?.(x,z,heat,type,r);
  };
  // A caller is not a suspect. Use the host's position for that player
  // and the same finite fleet as a local phone call, never a crime sensor.
  C.netCallPolice=()=>{
    if(!net.guest()||g.mode!=="city")return false;
    send(net.hostId,"callPolice",{});
    return true;
  };
  net.onEv("callPolice",m=>{
    if(!target(m.id))return;
    const r=actor(m.id),p=coord(r);
    if(!p||r.loading||r.dead||!Number.isFinite(p.x+p.z))return;
    const now=performance.now();
    if(now<(r._nextPoliceCall||0))return;
    r._nextPoliceCall=now+1900;
    if(C.cityWaterAt?.(p.x,p.z)){
      const boat=C.cityCars?.find(b=>b?.pos && C.isMarineHull?.(b) &&
        Math.hypot(b.pos.x-p.x,b.pos.z-p.z)<(b._hullSpec?.loa||10)*.6 &&
        (b._deckRig?.contains?.(p.x,p.y,p.z)||Math.hypot(b.pos.x-p.x,b.pos.z-p.z)<5));
      if(boat)C.marinePolice?.assist(boat);
    } else C.cityPoliceDispatch?.(p.x,p.z);
  });
  // A quiet drawer theft in a guest's view still needs a real witness in
  // the host's street. A tripped sensor can dispatch without identifying
  // the masked person, or add a location to an existing identified call.
  const incidents=new Set(["armed-robbery","burglary","robbery","mugging","pickpocketing","extortion","theft"]);
  C.netIncident=(type,x,z,heat=0)=>{
    if(!net.guest()||!net.individualHeat||!(type==="sensor"||incidents.has(type)))return false;
    send(net.hostId,"incident",{type,x,z,heat,masked:!!g.cityMasked});
    return true;
  };
  net.onEv("incident",m=>{
    if(!target(m.id)||!Number.isFinite(m.x+m.z))return;
    const r=actor(m.id),p=coord(r);
    if(!p||r.loading||r.dead||Math.hypot(m.x-p.x,m.z-p.z)>35)return;
    const now=performance.now(),sensor=m.type==="sensor",stamp=sensor?"_alarmAt":"_seenAt";
    if(now<(r[stamp]||0))return;
    r[stamp]=now+750;
    if(sensor){
      C.cityPoliceDispatch?.(m.x,m.z,m.masked?{alarm:true}:{alarm:true,suspectId:m.id,actor:r});
      C.cityPanicRaise?.(m.x,m.z,1.5);
    }else if(incidents.has(m.type)&&m.heat>0){
      C.netOffense(r,Math.min(300,m.heat),m.type,m.x,m.z,false);
    }
  });
  C.netCuff=(cop,r)=>{
    if(!target(r.netId)||!C.netWanted(r.netId)||!r.pos||r.dead||r.driving||!cop.sees)return;
    const t=performance.now();
    if(t<(r._servedUntil||0))return;
    r._servedUntil=t+3000;
    send(r.netId,"caseCuff",{x:cop.pos.x,z:cop.pos.z});
  };
  net.onEv("caseCuff",m=>{
    const p=C.player;
    if(!fromHost(m)||p.dead||p.driving||!g.wanted||g.busted||!(Math.hypot(p.pos.x-m.x,p.pos.z-m.z)<3))return;
    C.cityBust?.({arc:false});state();
  });
  // A direct security order is distinct from a street warrant. The host
  // verifies an actual guard's contact. The guest checks sender and range.
  C.netDetailCuff=(guard,r)=>{
    const o=guard?._order,p=guard?.pos,b=r?.pos;
    if(!p||!b||!target(r.netId)||actor(r.netId)!==r||r.dead||r.loading||r.driving||
       guard.dead||guard.restraint||guard.ko>0||!o?.force||o.kind!=="detain"||o.target!==r||
       !(o.contact>=0.65)||!(Math.hypot(p.x-b.x,(p.y||0)-(b.y||0),p.z-b.z)<=1.7))return false;
    send(r.netId,"detailCuff",{x:p.x,y:p.y||0,z:p.z});
    return true;
  };
  net.onEv("detailCuff",m=>{
    const p=C.player;
    if(!fromHost(m)||m.to!==net.id||g.state!=="playing"||p.dead||p.driving||g.busted||
       !(Math.hypot(p.pos.x-m.x,(p.pos.y||0)-m.y,p.pos.z-m.z)<3))return;
    C.cityBust?.({arc:false});state();
  });
  C.onAlways?.(61.12,()=>{
    if(!net.active||g.mode!=="city")return;
    if(net.guest()){if(net.individualHeat)state();return;}
    if(!cases.size)return;
    // No car free this moment is not "never": ask again until one is sent.
    const now=performance.now();
    for(const q of C.netFugitives())if(q.dispatch&&C.cityPoliceDispatch&&now>=(q.askAt||0)){
      q.askAt=now+4000;
      q.dispatch=!C.cityPoliceDispatch(q.x,q.z,{suspectId:q.id,actor:q.actor,alarm:true,stars:q.wanted});
    }
  });

  // The car can move or be destroyed in flight. Reserve before spending,
  // recheck before arming, refund if the last check fails.
  const vehicle=n=>(C.cityCars||[]).find(c=>c.nid===n);
  const puppet=n=>{const v=C.netPuppetCar?.(n);return v?.car||v;};
  function near(id,c){
    const r=actor(id),p=coord(r),b=C.carBomb;
    return !!(c&&p&&!r.loading&&!r.dead&&!r.driving&&b?.eligible(c)&&!b.armed(c)&&
      Math.abs((p.y||0)-(c.pos.y||0))<2&&Math.hypot(p.x-c.pos.x,p.z-c.pos.z)<=3.5);
  }
  C.carBombOwner=()=>net.active?net.id:"local";
  C.netPlantCarBomb=c=>{
    const n=c?._netNid||c?.nid;
    if(!net.guest()||!net.individualHeat||!n||pending.has(n))return false;
    pending.set(n,{token:++serial,paid:false});
    send(net.hostId,"carHold",{n,k:serial});return true;
  };
  function reply(m,ok){send(m.id,"carResult",{n:m.n,k:m.k,ok});}
  net.onEv("carHold",m=>{
    if(!target(m.id)||!Number.isSafeInteger(m.n)||!Number.isSafeInteger(m.k))return;
    const old=offers.get(m.n),now=performance.now(),c=vehicle(m.n);
    if(old&&old.until>now||!near(m.id,c)){reply(m,false);return;}
    if(old)reply({id:old.id,k:old.k,n:m.n},false);
    offers.set(m.n,{id:m.id,k:m.k,until:now+8000,c});
    send(m.id,"carPermit",{n:m.n,k:m.k});
  });
  net.onEv("carPermit",m=>{
    const p=pending.get(m.n);
    if(!fromHost(m)||!p||p.token!==m.k||p.paid)return;
    p.paid=!!C.carBomb?.consume();
    send(net.hostId,"carAccept",{n:m.n,k:m.k,paid:p.paid});
  });
  net.onEv("carAccept",m=>{
    const o=offers.get(m.n);
    if(!target(m.id)||!o||o.id!==m.id||o.k!==m.k)return;
    offers.delete(m.n);
    const ok=!!(m.paid&&performance.now()<o.until&&vehicle(m.n)===o.c&&near(m.id,o.c)&&C.carBomb.arm(o.c,m.id));
    if(ok)C.netCarBomb("arm",o.c,m.id);
    reply(m,ok);
  });
  net.onEv("carResult",m=>{
    const p=pending.get(m.n);
    if(!fromHost(m)||!p||p.token!==m.k)return;
    pending.delete(m.n);
    if(!m.ok&&p.paid)C.carBomb.refund();
    C.city?.note?.(m.ok?"Car bomb armed":"Vehicle unavailable",1.6);
  });
  C.netCarBomb=(what,c,owner)=>{
    if(!net.isHost()||!c?.nid)return;
    if(what==="arm"){net.sendEv({e:"carSet",n:c.nid});return;}
    if(what==="fire")net.sendEv({e:"carFired",n:c.nid,owner,x:c.pos.x,z:c.pos.z,police:!!(c._fleetId||c._patrolCar||c._cruiser)});
  };
  net.onEv("carSet",m=>{
    if(!fromHost(m))return;
    const c=puppet(m.n);if(c)c._netArmed=true;
    const meta=net.carLook?.(m.n);if(meta)meta.b=1;
  });
  net.onEv("carFired",m=>{
    if(!fromHost(m)||!Number.isFinite(m.x+m.z))return;
    const c=puppet(m.n);
    if(c){c._netArmed=false;if(m.police)c._patrolCar=true;}
    const info=net.carLook?.(m.n);if(info)delete info.b;
    C.carBomb?.detonate(c,m.owner,{x:m.x,z:m.z,police:m.police});
    state();
  });
})(window.CBZ);
