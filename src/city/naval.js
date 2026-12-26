/* Naval orders. The launch point, boats, cargo and beach are part of the
   current city. No second scene, background fleet or campaign clock. */
(function(C,T){
  "use strict";
  if (!C?.onUpdate || !T) return;
  const g=C.game, V=T.Vector3, sin=Math.sin, cos=Math.cos, hyp=Math.hypot;
  const water=(x,z)=>!!C.cityWaterAt?.(x,z);
  const living=a=>a && a.group?.parent && !a.dead && !a.destroyed && !a._husk &&
    !a._reap && !a._stab?.capsized && !a._stab?.flooded && !(a.engineHp<=0 && a.engineHp!=null);
  const key=b=>b?.model?.naval || b?._naval;
  const specs={landing:{rate:.44,hit:8,arc:1.4},patrol:{rate:.23,hit:6,arc:2.12},cutter:{rate:.63,hit:21,arc:2.38}};
  const playerBoat=()=>C.player?.driving && C.player._vehicle;
  const note=(s,t=3)=>C.city?.note?.(s,t);
  const here=(r,u,v)=>({x:r.x+cos(r.h)*u+sin(r.h)*v,z:r.z-sin(r.h)*u+cos(r.h)*v});
  const dist=(a,b)=>hyp(a.x-b.x,a.z-b.z);
  const depth=(x,z)=>C.citySeaBedDepth?.(x,z)??10;
  const floor=(x,z)=>C.floorAt?.(x,z,1)??0;
  const blocked=[];
  let op=null, last=null, trigger=false, cooldown=0, previous=null;
  const targets=[],shots=[];
  const origin=new V(), aim=new V(), direction=new V(), gunPos=new V();
  const loaded=new WeakMap();
  function deck(c) {
    if (!specs[key(c)] || !c.group) return null;
    let d=loaded.get(c);
    if (d?.root===c.group) return d;
    const yaw=c.group.getObjectByName("deck_gun");
    const pitch=yaw?.getObjectByName("deck_gun_elevation");
    const tip=pitch?.getObjectByName("deck_gun_muzzle");
    if (!tip) return null;
    d={root:c.group,yaw,pitch,tip,cd:0};
    loaded.set(c,d);
    return d;
  }
  // Shores are often diagonal to the player's heading. Find the coastline,
  // refine the normal and test the full approach across the beam including
  // dry ground for the ramp and the tank's first few seconds of travel.
  function lane(r,b,occupied) {
    // Project the nearby hulls and floats into shore coordinates. The full
    // tracks of the landing craft and both escorts need to clear them, not
    // just their launch points. Include one metre of room for drift.
    const sn=sin(r.h),cs=cos(r.h);
    for(const a of occupied) {
      const x=a.x-r.x,z=a.z-r.z;
      if(Math.abs(x)>a.reach || Math.abs(z)>a.reach)continue;
      const along=Math.abs(sn*a.s+cs*a.c),across=Math.abs(sn*a.c-cs*a.s);
      const u=x*cs-z*sn,v=x*sn+z*cs,du=a.w*along+a.l*across,dv=a.l*along+a.w*across;
      if(Math.abs(u)<du+5 && v+dv>-156 && v-dv<0 ||
         Math.abs(u-22)<du+3 && v+dv>-142 && v-dv<-30 ||
         Math.abs(u+22)<du+3 && v+dv>-99 && v-dv<-34)return false;
    }
    for (const u of [-4,0,4]) {
      for (let z=-156;z<=-4;z+=8) {
        const p=here(r,u,z);
        if (!water(p.x,p.z) || z < -24 && depth(p.x,p.z)<1.2) return false;
        if (u===0 && b && dist(p,b.pos)<14) return false;
      }
      for (const z of [-2,2.1,4,7.5,13,20,28]) {
        const p=here(r,u,z);
        if (water(p.x,p.z)!==(z<0) || (z>0 && Math.abs(floor(p.x,p.z))>1.12)) return false;
      }
    }
    for (const u of [-22,22]) {
      for (let z=-155;z<=-32;z+=12) {
        const p=here(r,u,z);
        if (!water(p.x,p.z) || depth(p.x,p.z)<.85 || b && dist(p,b.pos)<13) return false;
      }
    }
    for (let z=3;z<=28;z+=5) {
      const p=here(r,0,z), a=C.queryCollidersNear?.(p.x,p.z,4,blocked);
      if (!a) continue;
      for(const box of a) if(box && !box.disabled && box.y1>.65 && box.y0<2.8 &&
        box.maxX>p.x-3 && box.minX<p.x+3 && box.maxZ>p.z-3 && box.minZ<p.z+3) return false;
    }
    // A floating or fixed deck can have water directly beneath it.
    for (const [u,v] of [[0,-142],[22,-134],[-22,-42]]){
      const p=here(r,u,v);
      if(C.builtTopAt?.(p.x,p.z,2)>-.3)return false;
    }
    return true;
  }
  function course(b) {
    if(!b?.pos || !water(b.pos.x,b.pos.z)) return null;
    const base={x:b.pos.x,z:b.pos.z,h:b.heading||0};
    // Build once per order. Never walk city traffic for each candidate beach.
    const occupied=[];
    function reserve(x,z,h,l,w) {
      const reach=164+(l+w)/2;
      if (Math.abs(x-base.x)>650+reach || Math.abs(z-base.z)>650+reach)return;
      occupied.push({x,z,s:sin(h),c:cos(h),l:l/2,w:w/2,reach});
    }
    for(const c of C.cityCars||[]) {
      if (!c?.pos || c.dead || c._reap || !(c._hullSpec || c.model?.body==="boat"))continue;
      const h=c._hullSpec || C.marineHulls?.specFor(c);
      if(h)reserve(c.pos.x,c.pos.z,c.heading||0,2*Math.max(h.loa/2,h.sternOffset||0),h.beam);
    }
    const m=C.cityMarina?.site?.();
    for(const d of m?.localPlats||[])reserve((d.minX+d.maxX)/2,(d.minZ+d.maxZ)/2,0,d.maxZ-d.minZ,d.maxX-d.minX);
    for(const port of C.frontier?.havens?.()||[]) for(const d of port.piers||[])
      reserve(d.x+d.dx*d.len/2,d.z+d.dz*d.len/2,Math.atan2(d.dx,d.dz),d.len,d.w);
    let best=null,score=Infinity;
    for(let n=0;n<32;n++){
      base.h=(b.heading||0)+(n%2?1:-1)*Math.ceil(n/2)*Math.PI/16;
      for(let t=10;t<=650;t+=16){
        const p=here(base,0,t);
        if (water(p.x,p.z)) continue;
        let lo=Math.max(0,t-16),hi=t;
        for(let i=0;i<8;i++){
          const mid=(lo+hi)/2,q=here(base,0,mid);
          if (water(q.x,q.z)) lo=mid; else hi=mid;
        }
        const pt=here(base,0,hi);
        for (const turn of [0,.2,-.2,.4,-.4,.6,-.6,.8,-.8,1,-1,1.2,-1.2]) {
          const r={x:pt.x,z:pt.z,h:base.h+turn};
          const weight=hi+n*3+Math.abs(turn)*8;
          if(weight>=score || !lane(r,b,occupied))continue;
          best=r;score=weight;break;
        }
        break;
      }
    }
    return best;
  }
  function ownBoat(c){return !!specs[key(c)] && living(c) && c===playerBoat();}
  function offer(c){
    if(!ownBoat(c)||op||cooldown>0||C.net?.guest?.()||g.mode!=="city"||g.state!=="playing")return null;
    return {attackLabel:"Launch landing",defenseLabel:"Defend the shore"};
  }
  function begin(c,defend) {
    if (!offer(c)) return false;
    const r=course(c);
    if (!r) {note("No clear approach here. Try an open beach.");return false;}
    const q=op={r,root:C.city.arena.root,player:c,defend:!!defend,side:defend?"shore":"landing",phase:"muster",t:0,
      step:0,hold:0,seaTime:0,beach:[],team:[],boats:[],hits:0,objective:here(r,0,21),revealing:[]};
    q.label=defend?"Defend the shore":"Landing zone";
    q.oldPin=C.fullMap?.waypoint?.("city");
    q.pin=C.fullMap?.setWaypoint?.(r.x,r.z,q.label,{exact:true});
    note(defend?"Stop the landing craft before it reaches shore.":"Escort the landing craft to the marked beach.",4);
    if (!C.milModels?.has("m1_abrams")) C.milModels?.load(["m1_abrams"]).catch(()=>{if(op===q)q.failed=true;});
    return true;
  }
  function vessel(q,id,u,v,side) {
    const p=here(q.r,u,v),b=C.citySpawnNaval?.(id,p.x,p.z,q.r.h+(side==="shore"?Math.PI:0));
    if(!b) return null;
    // A streamed phone record can still be a bare group at the other
    // end of the channel. Cargo and gun mounts need the real hull now.
    C.cityWakeCar?.(b);
    b._navalSide=side;b._navalMission=true;
    b._navalStation={u,v};b._navalFire=1;
    b.engineHp=id==="landing"?260:125;
    q.boats.push(b);
    return b;
  }
  function soldier(q,side,n) {
    const p=side==="shore"?here(q.r,(n%2?1:-1)*(4+n),19+n%3*4):q.lander.pos;
    const o={job:"soldier",kind:"civilian",armed:true,weapon:side==="shore"?"Rifle":"AK-47",hp:110};
    const a=C.npcLife?.spawnCity("militarySoldier",{x:p.x,z:p.z,parent:q.root,rng:Math.random},o);
    if(!a)return null;
    a._navalMission=true;a._navalSide=side;a._stands=true;
    a.organization=side==="shore"?"coastGuard":"marines";
    a._navalPost=here(q.r,(n%2?1:-1)*(3+n*.85),side==="shore"?19+n%3*3:17+n%3*2);
    // Stagger the first reactions so eleven soldiers do not draw and
    // build their weapons on the frame the ramp empties.
    a.attackCD=.06+(2*n+(side==="shore"?1:0))*.054;
    if(a._tailorJ)q.revealing.push(a);
    else {a.group.visible=true;a._spawnHidden=false;}
    if(side==="shore"){
      a.group.rotation.y=q.r.h+Math.PI;
      q.beach.push(a);
    }else{
      q.team.push(a);
      if(!C.landingCraft.load(q.lander,null,[a])) return null;
    }
    return a;
  }
  // No single frame pays for the whole cast.
  function muster(q){
    if(q.failed || q.t>24)return end(q,"cancel");
    // Prepare the model a piece per tick, overlapping the troop builds.
    if (!q.prepared && C.milModels?.has("m1_abrams")) {
      q.prep ||= C.milModels.prepare?.("m1_abrams",{seed:0});
      q.prepared=!q.prep || q.prep.next().done;
    }
    const n=q.step;
    let ok;
    if(n===0)ok=q.lander=vessel(q,"landing",0,-142,"landing");
    else if(n===1)ok=q.escort=vessel(q,"patrol",22,-134,"landing");
    else if(n===2)ok=q.guard=vessel(q,"patrol",-22,-42,"shore");
    else if(n<=7)ok=soldier(q,"shore",n-3);
    else if(n<=13)ok=soldier(q,"landing",n-8);
    else{
      if(!q.prepared)return;
      const t=q.tank=C.citySpawnMilitaryUnit?.("m1_abrams",q.lander.pos.x,q.lander.pos.z,q.r.h,{hot:true,y:1});
      if(t){t._navalMission=true;t._navalSide="landing";}
      if(!t||!C.landingCraft.load(q.lander,t,[]))return end(q,"cancel");
      q.phase="crossing";q.t=0;
      return;
    }
    if(!ok)return end(q,"cancel");
    q.step++;
  }
  function steer(q,b,v,dt,max) {
    if(!living(b)) return;
    const p=b._navalStation,z=v-p.v,slow=Math.min(max,Math.sqrt(Math.abs(z)*5.5));
    const ahead=b._navalSide==="shore"?-1:1;
    const goal=Math.sign(z)*ahead*slow;
    b.v+=Math.max(-3.8*dt,Math.min(2.4*dt,goal-b.v));
    let move=b.v*ahead*dt;
    if(Math.abs(z)<Math.max(.015,Math.abs(move))){move=z;b.v=0;}
    const next=here(q.r,p.u,p.v+move);
    if(!water(next.x,next.z)){b.v=0;return;}
    p.v+=move;b.vx=sin(b.heading)*b.v;b.vz=cos(b.heading)*b.v;
    b.pos.x=next.x;b.pos.z=next.z;b.group.position.copy(b.pos);
    b.group.rotation.y=b.heading;
  }
  // Train the actual mount toward the camera aim. A hard stop keeps a
  // forward gun from swinging through the cabin. A tap queues one round.
  function train(c,d,point,dt) {
    d.yaw.getWorldPosition(gunPos);
    const a=Math.atan2(point.x-gunPos.x,point.z-gunPos.z)-c.heading;
    const wanted=Math.atan2(sin(a),cos(a)), limit=specs[key(c)].arc;
    const yaw=Math.max(-limit,Math.min(limit,wanted));
    d.yaw.rotation.y+=Math.max(-dt*3.6,Math.min(dt*3.6,yaw-d.yaw.rotation.y));
    const pitch=-Math.atan2(point.y-gunPos.y,Math.max(1,dist(point,gunPos)));
    d.pitch.rotation.x=Math.max(-.54,Math.min(.24,pitch));
    return Math.abs(wanted-d.yaw.rotation.y)<.065 && pitch<.3 && pitch>-.59;
  }
  function height(a) {return a._hullSpec?Math.max(.7,a._hullSpec.deckY||1):a.char?1.1:a.kind==="tank"?1.5:.85;}
  function targetPoint(a) {return aim.set(a.pos.x,a.pos.y+height(a),a.pos.z);}
  function shoot(from,target,to,dmg,mine,attacker) {
    if(C.clearLineOfFire && !C.clearLineOfFire(from.x,from.y,from.z,to.x,to.y,to.z))return false;
    const travel=from.distanceTo(to)/240;
    const end=to.clone();
    if(target && !mine){end.x+=travel*(target.vx||0);end.z+=travel*(target.vz||0);}
    C.tracer?.(from,end,{muzzleScale:1.45});
    const range=mine?0:dist(C.player.pos,from);
    if(range<180) C.sfx?.(dmg>14?"tank_cannon":"shoot_carbine",{volume:mine ? .8 : .6,dist:range,x:from.x,z:from.z});
    shots.push({t:travel,to:end,target,dmg,mine,attacker});
    return true;
  }
  function impacts(dt) {
    for(let i=shots.length-1;i>=0;i--){
      const s=shots[i];if((s.t-=dt)>0)continue;shots.splice(i,1);
      const a=s.target,b=s.to,from=s.attacker?.pos||b;
      if(!living(a)||dist(a.pos,b)>(a._hullSpec?Math.max(2.5,a._hullSpec.beam*.7):a.char ? .65 : 2.2)){
        if(water(b.x,b.z)) C.waterSplashAt?.(b.x,C.citySeaHeightAt?.(b.x,b.z,g.elapsed)||0,b.z,1);
        continue;
      }
      if(a.char)C.cityHurtPed?.(a,s.dmg*3,{fromX:from.x,fromZ:from.z,byPlayer:s.mine,attacker:s.mine?C.city.playerActor:s.attacker,shot:true});
      else if(a.kind==="tank") C.detonate?.(b.x,b.y,b.z,"grenade",{byPlayer:s.mine});
      else C.cityDamageCar?.(a,s.dmg,{byPlayer:s.mine});
      if(op)op.hits++;
    }
  }
  function acquire(c) {
    // Prefer the closest visible silhouette within the sight, even when the
    // camera is above and behind the boat. A miss still leaves the muzzle.
    C.camera.getWorldPosition(origin);C.camera.getWorldDirection(direction);
    let closest=360,selected=null;
    targets.length=0;
    for(const a of C.cityCars||[])if(a!==c && a.pos && !a.dead)targets.push(a);
    if(op && op.phase==="land")targets.push(op.tank);
    for(const a of C.cityPeds||[])if(a && !a.dead && !a.inCar && !a._npcAttached && a.pos)targets.push(a);
    for(let i=0;i<targets.length;i++){
      const a=targets[i];
      if(!living(a) || a._navalSide && a._navalSide===op?.side) continue;
      const p=targetPoint(a), x=p.x-origin.x,y=p.y-origin.y,z=p.z-origin.z;
      const t=x*direction.x+y*direction.y+z*direction.z;
      if(t<1||t>=closest)continue;
      const r=(a._hullSpec?Math.max(2,a._hullSpec.beam*.65):a.char ? .52 : 1.6)+Math.min(2,t*.018);
      if(x*x+y*y+z*z-t*t>r*r)continue;
      if(C.clearLineOfFire && !C.clearLineOfFire(origin.x,origin.y,origin.z,p.x,p.y,p.z))continue;
      closest=t;selected=a;
    }
    targets.length=0;
    if(selected)targetPoint(selected);
    else aim.copy(origin).addScaledVector(direction,Math.min(360,direction.y<-.001?Math.max(22,origin.y/-direction.y):360));
    return selected;
  }
  let queued=0;
  function fire(on) {
    if(!on){trigger=false;return false;}
    if(!ownBoat(playerBoat()) || g.state!=="playing" || C.phoneIsOpen?.() || C.cityMenuOpen)return false;
    trigger=true;queued=.5;
    return true;
  }
  function playerGuns(c,dt){
    const d=deck(c);if(!d)return;
    const w=specs[key(c)]; d.cd-=dt;
    queued=Math.max(0,queued-dt);
    if((trigger||queued>0) && d.cd<=0){
      const a=acquire(c);
      if(train(c,d,aim,dt)){
        d.tip.getWorldPosition(gunPos);
        if(shoot(gunPos,a,aim,w.hit,true,c)){
          d.cd=w.rate;queued=0;
          C.shake?.(.12);
          if(!op || a && !a._navalSide) C.cityCrime?.(55,{x:c.pos.x,z:c.pos.z,type:"shots-fired"});
        }
      }
    }else{
      C.camera.getWorldPosition(origin);C.camera.getWorldDirection(direction);
      train(c,d,aim.copy(origin).addScaledVector(direction,150),dt);
    }
  }
  addEventListener("mousedown",e=>{
    if(!e.button && !C.touchMode && (!e.target || e.target.tagName==="CANVAS"||document.pointerLockElement) && fire(true))e.preventDefault();
  });
  addEventListener("mouseup",e=>{if(!e.button) fire(false);});
  addEventListener("blur",()=>{trigger=false;queued=0;});
  C.cityNavalTrigger=fire;
  function returnFire(q,b,t,dt) {
    if(!living(b)||!living(t))return;
    const d=deck(b);if(!d)return;
    b._navalFire-=dt;
    const p=targetPoint(t);
    if(!train(b,d,p,dt) || b._navalFire>0 || dist(b.pos,t.pos)>150)return;
    d.tip.getWorldPosition(gunPos);
    if(shoot(gunPos,t,p,key(b)==="landing"?4:7,false,b)) b._navalFire=1.25;
  }
  function advance(a,t,dt) {
    if(!living(a)||a.ko>0||a._npcAttached||a._ragActive||a.restraint)return;
    const p=a.pos,post=a._navalPost;
    const l=dist(p,post);
    let stride=0;
    if(l>.35) {
      const speed=Math.min(l/dt,2.45);
      const dx=(post.x-p.x)/l,dz=(post.z-p.z)/l;
      const x=p.x+dx*speed*dt,z=p.z+dz*speed*dt;
      if(!water(x,z) && (!C.clearLineOfFire || C.clearLineOfFire(p.x,p.y+.7,p.z,x,p.y+.7,z))){
        p.x=x;p.z=z;p.y=floor(x,z);stride=speed;
      }
    }
    a.speed=stride;
    if(a.group.position!==p)a.group.position.copy(p);
    const at=t?.pos||post;
    if(t||stride) {
      const diff=Math.atan2(at.x-p.x,at.z-p.z)-a.group.rotation.y;
      a.group.rotation.y+=Math.max(-7*dt,Math.min(7*dt,Math.atan2(sin(diff),cos(diff))));
    }
    if(t) {
      a.rage=t;
      a.attackCD=Math.max(0,(a.attackCD||0)-dt);
      C.cityNpcAttack?.(a,t,dt);
    }
  }
  function nearest(a,list) {
    let best=null,d=45;
    for(const b of list)if(living(b)&&!(b.ko>0) && dist(a.pos,b.pos)<d){best=b;d=dist(a.pos,b.pos);}
    return best;
  }
  function onLand(q,dt) {
    let ashore=0,guard=0;
    for(const a of q.team)if(living(a)&&!a._npcAttached) {
      advance(a,nearest(a,q.beach),dt);
      if(!(a.ko>0)&&dist(a.pos,q.objective)<11)ashore++;
    }
    for(const a of q.beach)if(living(a)){
      advance(a,nearest(a,q.team),dt);
      if(!(a.ko>0)&&dist(a.pos,q.objective)<13)guard++;
    }
    const t=q.tank;
    if(living(t)&&!t._heldBy){
      const mark=nearest(t,q.beach);
      if(mark){
        const tur=t.group.getObjectByName("turret");
        const ang=Math.atan2(mark.pos.x-t.pos.x,mark.pos.z-t.pos.z)-t.heading;
        if(tur)tur.rotation.y=Math.atan2(sin(ang),cos(ang));
        if((q.support-=dt)<=0){
          gunPos.set(t.pos.x,t.pos.y+2.1,t.pos.z);
          if(shoot(gunPos,mark,targetPoint(mark),19,false,t))q.support=2.8;
        }
      }
    }
    if (!q.team.some(a=>living(a)&&!a._npcAttached))return end(q,"shore");
    q.hold=ashore>guard?q.hold+dt:Math.max(0,q.hold-dt*.5);
    if(q.hold>=9)return end(q,"landing");
    if(q.t>70)return end(q,"shore");
  }
  function end(q,winner){
    if(q!==op)return;
    last={winner,defend:q.defend,hits:q.hits,landed:!!q.landed,elapsed:q.seaTime,phase:q.phase,hold:q.hold};
    if(winner==="cancel")note("Landing called off.");
    else note(winner==="landing"?"Landing force took the beach.":"The shore held.",4);
    // A destination the player chose during the battle takes precedence.
    if(q.pin && C.fullMap?.waypoint?.("city")===q.pin){
      const p=q.oldPin;
      if(p)C.fullMap.setWaypoint(p.x,p.z,p.label,{exact:true});
      else C.fullMap.clearWaypoint("city");
    }
    q.phase="done";q.t=0;
    // Let the player inspect intact equipment and survivors. Only remove
    // mission-owned entities once they are no longer part of the scene.
    for(const b of q.boats)b.v=b.vx=b.vz=0;
  }
  function clear(q){
    if(!q)return;
    for(const a of q.team.concat(q.beach)){
      if(a._npcAttached)C.npcLife?.detach?.(a,{state:"walk"});
      a._navalMission=false;
      if(!a.dead && a.group?.parent)C.cityDespawnPed?.(a);
    }
    const t=q.tank;
    if(t && !t.taken){
      if(t.collider)C.colliderRemove?.(t.collider);
      t.group.removeFromParent();
      const i=C.cityMilitaryVehicles.indexOf(t);if(i>=0)C.cityMilitaryVehicles.splice(i,1);
    }
    for(const b of q.boats)if(!b.player && !b.dead && b.group?.parent) C.cityRetireNaval?.(b);
    op=null;cooldown=4;
  }
  function update(q,dt){
    q.t+=dt;
    if(q.root!==C.city?.arena?.root || g.mode!=="city")return clear(q);
    if(q.phase==="done"){
      if(q.t>18 || dist(q.r,C.player.pos)>950)clear(q);
      return;
    }
    if(C.player.dead || dist(q.r,C.player.pos)>950)return end(q,"cancel");
    // Tailoring can finish after launch, especially aboard a distant hull.
    for(let i=q.revealing.length-1;i>=0;i--){
      const a=q.revealing[i];
      if(a._tailorJ && !a._tailorJ.done)continue;
      q.revealing.splice(i,1);
      if(!living(a))continue;
      a._spawnHidden=false;a.group.visible=true;
      if(a._npcAttached)a._npcAttached.oldVisible=true;
    }
    if(q.phase==="muster")return muster(q);
    const l=q.lander;
    q.seaTime+=dt;
    if(!living(l) && !q.landed)return end(q,"shore");
    steer(q,q.escort,-38,dt,8);
    steer(q,q.guard,-91,dt,7);
    const foe=q.defend && living(q.player)?q.player:q.guard;
    returnFire(q,q.escort,foe,dt);
    returnFire(q,l,q.guard,dt);
    returnFire(q,q.guard,living(l)?l:q.escort,dt);
    if(q.phase==="crossing"){
      steer(q,l,-14,dt,9);
      if(Math.abs(l._navalStation.v+14)<.08 && Math.abs(l.v)<.5){
        l.v=l.vx=l.vz=0;
        q.phase="ramp";q.t=0;
        C.landingCraft.ramp(l,true);
      }
      if(q.t>48)return end(q,"shore");
    }else if(q.phase==="ramp"){
      if(C.landingCraft.unload(l,cargo=>{
        if(q!==op || q.phase!=="unload")return;
        if(!cargo||!cargo.soldiers.length)return end(q,"shore");
        q.phase="land";q.t=0;q.support=1.5;q.landed=true;
        note(q.defend?"Keep the beach clear.":"Hold the beach for nine seconds.");
      })){q.phase="unload";q.t=0;}
      else if(q.t>6)return end(q,"shore");
    }else if(q.phase==="unload"){
      if(q.t>10)return end(q,"shore");
    }else if(q.phase==="land")onLand(q,dt);
  }
  function step(dt) {
    if(g.state!=="playing" || g.mode!=="city"){
      trigger=false;queued=0;
      if(g.mode!=="city" || g.state==="menu"){shots.length=0;clear(op);}
      return;
    }
    const b=playerBoat();
    if(previous!==b){if(previous){trigger=false;queued=0;}previous=b;}
    if(cooldown>0)cooldown-=dt;
    if(C.cityMenuOpen || C.fullMap?.active || C.phoneIsOpen?.() || C.player.dead){
      trigger=false;queued=0;
    }else if(ownBoat(b))playerGuns(b,dt);
    if(shots.length)impacts(dt);
    if(op)update(op,dt);
  }
  C.navalLanding={course,offer,begin,state:()=>op,result:()=>last,step};
  C.onUpdate(12.69,step);
})(window.CBZ,window.THREE);
