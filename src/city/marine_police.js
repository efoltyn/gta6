/* A marine unit answers a reported raid. The caller owns the report and
   identifies the attackers. Nothing here listens to wanted level or gunfire. */
(function(C,T){
  "use strict";
  if(!C?.onUpdate || !T) return;
  const g=C.game, V=T.Vector3, {sin,cos,hypot,min,max,abs,PI}=Math;
  const dist=(a,b)=>hypot(a.x-b.x,a.z-b.z);
  const active=a=>!!(a?.pos && a.group?.parent && !a.dead && !a.destroyed && !a._husk && !a._reap && !a.culled);
  const able=a=>active(a) && !a.restraint && !a.hostage && !(a.ko>0) && !a.handsUp && !a.char?.handsUp && !a.surrender && !a._pirCaptured && !a._overboard;
  const hostile=a=>able(a) && a.pirateCrew && a!==C.player && !a.isPlayer && !a._marinePolice && !a.child && a.armed!==false;
  const afloat=b=>active(b) && !b._stab?.capsized && !b._stab?.flooded && !(b.engineHp!=null && b.engineHp<=0);
  const directions=[0,8,1,7,-1,9,2,6,-2,10,3,5,-3,11,4,12];
  const sea=(x,z)=>!!C.cityWaterAt?.(x,z) && (C.citySeaBedDepth?.(x,z)??10)>=.85;
  let call=null;
  const pivot=new V(), gun=new V(), aim=new V(), downrange=new V();

  const bearing=(dx,dz)=>Math.atan2(dx,dz);
  function stop(b){b.v=b.vx=b.vz=0;}
  function lane(x,z,nx,nz,len,boat) {
    // Test the beam and both ends, including floats with navigable water
    // underneath. This check is also used before committing to a new heading.
    for(let i=0,n=Math.ceil(len/5);i<=n;i++){
      const d=len*i/(n||1);
      for(let u=-2;u<=2;u+=2) {
        const px=x+d*nx+u*nz,pz=z+d*nz-u*nx;
        if(!sea(px,pz))return false;
        // builtTopAt includes moving platforms. At the start of a turn the
        // centre and bow samples are on this interceptor's own walkable deck.
        // Only exempt its own moving surface. Piers and other boats still block.
        const top=C.builtTopAt?.(px,pz,2);
        if(top>-.25 && !(boat?._deckRig?.contains(px,top,pz) &&
            C.mpGroundAt?.(px,pz,2,-Infinity)===top))return false;
      }
    }
    return true;
  }
  // Cover the boarding steps at the stern. An approach measured from
  // amidships stops far beyond the gunwale on a 156-metre yacht.
  function post(target) {
    const h=target.heading||0, spec=C.marineHulls.specFor(target);
    const aft=call?.aft??(spec?.loa||18)*.4;
    return {x:target.pos.x-sin(h)*aft,z:target.pos.z-cos(h)*aft};
  }
  function berth(b,az) {
    const s=C.marineHulls.specFor(b),a=az-(b.heading||0);
    const l=s?.loa||18, aft=call?.aft??l*.4;
    const end=(l*.5+(cos(a)>0?aft:-aft))/max(.001,abs(cos(a)));
    return max(24,min(end,(s?.beam||6)*.5/max(.001,abs(sin(a))))+16);
  }
  function station(target,other) {
    const p=post(target), h=target.heading||0;
    // Prefer opposite quarters for the two units. Never launch on a beach,
    // on another hull, or behind land with no clear run to the incident.
    let fallback=null;
    for(const len of [215,145,94]){
      for(let i=0;i<16;i++){
        const az=h+PI/2+PI/8*directions[i];
        const nx=sin(az),nz=cos(az),offset=berth(target,az);
        if(offset>48)continue;
        if(other && (other.nx*nx+other.nz*nz)>.25)continue;
        const x=p.x+nx*(len+offset),z=p.z+nz*(len+offset);
        if(C.player?.pos && dist(C.player.pos,{x,z})<106)continue;
        if(!lane(p.x+nx*(offset-8),p.z+nz*(offset-8),nx,nz,len+16))continue;
        let free=true;
        for(const b of C.cityCars||[]){
          if(!active(b) || b===target || !C.isMarineHull(b))continue;
          const r=(C.marineHulls.specFor(b)?.loa||8)*.5+5;
          const dx=b.pos.x-p.x,dz=b.pos.z-p.z, t=max(offset,min(offset+len,dx*nx+dz*nz));
          if(hypot(dx-t*nx,dz-t*nz)<r){free=false;break;}
        }
        if(!free)continue;
        const route={x,z,nx,nz,offset,heading:bearing(-nx,-nz)};
        if(!C.npcTransitionSafe || C.npcTransitionSafe(x,z,{maxDistance:500}))return route;
        if(!fallback)fallback=route;
      }
      if(fallback)return fallback;
    }
    return null;
  }

  // Repaint the Kestrel's own shell and wheelhouse. Its materials and
  // geometry are shared with civilian purchases, so never tint the source.
  function dress(b) {
    const group=b.group;
    group.traverse(m=>{
      if(!m.isMesh || !m.material?.color)return;
      const tint=m.material.color.getHex();
      if(tint!==0x415160 && tint!==0x2b3138 && tint!==0xe7b63c)return;
      m.material=m.material.clone();
      m.material.color.setHex(tint===0x415160?0xecf0ee:tint===0x2b3138?0x103778:0xf06421);
    });
    const trim=new T.Group();trim.name="marine-police";group.add(trim);
    const panel=document.createElement("canvas");panel.width=512;panel.height=96;
    const ctx=panel.getContext("2d");
    ctx.fillStyle="#0b2555";ctx.fillRect(0,0,512,96);
    ctx.fillStyle="#fff";ctx.font="900 71px sans-serif";ctx.textAlign="center";
    ctx.fillText("POLICE",289,74,352);
    ctx.fillStyle="#f3bb5e";ctx.beginPath();ctx.moveTo(36,17);ctx.lineTo(95,17);
    ctx.lineTo(87,64);ctx.lineTo(66,82);ctx.lineTo(44,64);ctx.fill();
    ctx.fillStyle="#0b2555";ctx.font="bold 42px sans-serif";ctx.fillText("★",66,58);
    const map=new T.CanvasTexture(panel);map.anisotropy=2;
    if(T.SRGBColorSpace)map.colorSpace=T.SRGBColorSpace;
    else if(T.sRGBEncoding)map.encoding=T.sRGBEncoding;
    const decal=new T.MeshBasicMaterial({map}), dark=new T.MeshStandardMaterial({color:0x102c56});
    function block(w,h,d,x,y,z,m) {
      const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),m);
      mesh.position.set(x,y,z);trim.add(mesh);return mesh;
    }
    block(1.59,.093,.27,0,3.506,1.36,dark);
    const lamps=[];
    for(const side of [-1,1]){
      block(.071,.465,2.59,.903*side,1.49,.65,dark);
      const sign=new T.Mesh(new T.PlaneGeometry(2.52,.447),decal);
      sign.rotation.y=side*PI/2;sign.position.set(.941*side,1.49,.65);trim.add(sign);
      const lamp=new T.MeshBasicMaterial({color:side<0?0x0059ff:0xe52332});
      block(.708,.153,.245,.388*side,3.625,1.36,lamp);
      block(.09,.133,.421,.986*side,3.389,-.65,lamp);
      lamps.push(lamp);
    }
    return {map,lamps};
  }
  function officer(unit,i) {
    const b=unit.boat;
    const build=unit.posting ||= C.cityPostNpc.steps(b.pos.x,b.pos.z,{src:"marine-police",parent:call.root,
      kind:"cop",cop:true,job:"Police officer",archetype:"professional",controlled:true,deferDress:true,
      armed:true,weapon:i?"Rifle":"Pistol",hp:96});
    const part=build.next();
    if(!part.done)return true;
    unit.posting=null;
    const a=part.value;
    if(!a)return false;
    a._marinePolice=true;a._navalMission=true;a._seatHold=true;a._gunLowered=true;
    const anchor=i?{x:i===1?-.82:.82,y:1.1,z:-2.45,yaw:i===1?PI/2:-PI/2,cushionH:.45}:
      {x:0,y:1.1,z:.95,yaw:0,cushionH:.62};
    Object.assign(anchor,{pose:"sit",state:"sit",floorBelow:0});
    if(!C.npcLife.attach(a,b.group,anchor)){C.cityUnpostNpc(a);return false;}
    unit.crew.push(a);
    return true;
  }
  function launch(route) {
    const rec=C.marineHulls.get("patrol"),model=C.cityEcon.carByName(rec.model);
    if(!model)return null;
    const group=new T.Group();
    group.position.set(route.x,C.citySeaHeightAt?.(route.x,route.z)||0,route.z);
    group.rotation.y=route.heading;
    const b=C.cityRegisterVehicle(group,{model,style:"patrol",body:"boat",heading:route.heading,
      dims:{width:rec.spec.beam,length:rec.spec.loa,height:5.39,wheelbase:8.4}});
    if(!b)return null;
    call.root.add(group);
    b._marinePolice=b._navalMission=b._seaCrewed=true;
    b._naval="patrol";b._hullSpec=rec.spec;
    return {boat:b,route,crew:[],cd:.8,goal:{x:route.x,z:route.z,arrive:3,speed:18},
      replan:0,scan:0,age:0,build:C.marineHulls.build.steps("patrol")};
  }
  // Build the real Kestrel one section per frame. A custom fleet vehicle
  // can use the hull directly, without building a road-car style template.
  // Clothes use the shared tailor queue.
  function prepare(u) {
    const b=u.boat,r=u.route;
    const part=u.build.next();
    if(!part.done)return;
    u.build=null;
    if(!part.value){u.failed=true;return;}
    b.group.add(part.value);
    u.mount=b.group.getObjectByName("deck_gun");
    u.barrel=u.mount?.getObjectByName("deck_gun_elevation");
    u.muzzle=u.barrel?.getObjectByName("deck_gun_muzzle");
    if(!u.muzzle){u.failed=true;return;}
    b.v=12;b.vx=-r.nx*b.v;b.vz=-r.nz*b.v;
    b.group.position.copy(b.pos);b.group.rotation.y=b.heading=r.heading;
    Object.assign(u,dress(b));
  }
  function retire(u) {
    for(const a of u.crew){
      if(a._npcAttached?.parent===u.boat.group)C.npcLife.detach(a,{state:a.dead?"dead":"idle"});
      a._marinePolice=a._navalMission=false;
      if(!a.dead){a._tailorJ?.drop?.();C.cityUnpostNpc(a);}
    }
    // Keep a captured interceptor and its deck under the new helmsman.
    if(u.claimed || u.boat.player || u.boat.stolen || u.boat.owned){
      u.boat._navalMission=u.boat._marinePolice=false;
      return;
    }
    u.boat._deckRig?.release();u.boat._deckRig=null;
    if(!u.boat._reap)C.cityRetireNaval(u.boat);
    u.map?.dispose();
  }
  function clear() {
    if(!call)return;
    for(const u of call.units)retire(u);
    call=null;remotes.length=0;
  }
  function dispatch(target,raiders,assist=false) {
    if(g.state!=="playing" || g.mode!=="city" || !C.city?.arena?.root ||
       !C.cityRegisterVehicle || !C.marineHulls?.build?.steps || !C.npcLife?.attach || !C.marineAutopilot || !C.cityPostNpc?.steps ||
       !afloat(target) || !C.isMarineHull?.(target) || !sea(target.pos.x,target.pos.z) ||
       !Array.isArray(raiders) || (!assist && !raiders.some(hostile)))return false;
    // Reuse a boat already coming to this caller. A later, confirmed
    // boarding gives its officers targets and may justify a second unit.
    if(call) {
      if(call.target!==target || !call.units.some(u=>!u.claimed && afloat(u.boat)))return false;
      if(!assist && call.assist){
        call.raiders=raiders.slice();call.assist=false;
        call.backup=raiders.filter(hostile).length>=5;
        call.age=0;call.phase="responding";
      }
      return call.phase!=="returning";
    }
    const r=station(target);
    if(!r)return false;
    call={root:C.city.arena.root,target,assist,raiders:raiders.slice(),units:[],phase:"responding",age:0,
      backup:raiders.filter(hostile).length>=5,shots:0,hits:0,rounds:[]};
    const first=launch(r);
    if(!first){clear();return false;}
    call.units.push(first);
    return true;
  }

  // Only fire on the named attackers. Check the entire line at release
  // and again at impact, including people crossing behind the target.
  const remotes=[];
  function personInLine(a,from,d,length,p=a?.pos) {
    if(!p || a.dead || a.culled || a.loading)return false;
    const x=p.x-from.x,z=p.z-from.z,y=(p.y||0)-from.y;
    const t=x*d.x+z*d.z+(y+.93)*d.y;
    if(t<0 || t>length+1.35)return false;
    const height=t*d.y-y;
    return height>-.28 && height<2.22 && (x-t*d.x)**2+(z-t*d.z)**2<.85**2;
  }
  const localRay=new T.Ray(), box=new T.Box3(), hit=new V(), inv=new T.Matrix4();
  // World-space unit direction, distance in metres. Use the same local
  // bulkheads for both sides of a raid, even before a report reaches police.
  C.marineCabinBetween=function(b,from,d,length){
    if(!b?.group || !C.marineHulls || !(length>0))return false;
    const key=C.marineHulls.specFor(b)?.key || b.detailStyle || b.model?.detailStyle;
    const walls=C.marineHulls.get(key)?.deck?.walls;
    if(!walls?.length)return false;
    b.group.updateWorldMatrix(true,false);
    inv.copy(b.group.matrixWorld).invert();
    localRay.set(from,d).applyMatrix4(inv);
    for(const w of walls){
      if(!w || w.off || w.y1-w.y0<1.5)continue;
      box.min.set(w.x-w.w/2,w.y0,w.z-w.d/2);
      box.max.set(w.x+w.w/2,w.y1,w.z+w.d/2);
      if(localRay.intersectBox(box,hit) && hit.distanceTo(localRay.origin)<length-.1)return true;
    }
    return false;
  };
  function safe(a,from,to) {
    const d=downrange.subVectors(to,from),length=d.length();
    if(length<4 || length>96 || !hostile(a))return false;
    d.multiplyScalar(1/length);
    if(personInLine(C.player,from,d,length))return false;
    for(const p of C.cityPeds||[])if(p!==a && personInLine(p,from,d,length))return false;
    if(C.net?.active){
      remotes.length=0;C.netRemoteList?.(remotes);
      for(const r of remotes){
        const p=(r.driving && r.carWay?.last?.()) || r.way?.last?.() || r.pos || r.group?.position;
        if(personInLine(r,from,d,length,p))return false;
      }
    }
    if(C.marineCabinBetween(call.target,from,d,length))return false;
    return !C.clearLineOfFire || C.clearLineOfFire(from.x,from.y,from.z,to.x,to.y,to.z);
  }
  function center(a){
    return aim.set(a.pos.x,(a.pos.y||0)+(a._npcAttached?.anchor?.pose==="sit"?1.02:1.28),a.pos.z);
  }
  function track(u,dt) {
    const officer=able(u.crew[1])?u.crew[1]:able(u.crew[2])?u.crew[2]:null;
    if(!officer)return;
    u.cd-=dt;u.scan-=dt;
    if(u.scan<=0 || !hostile(u.focus)){
      if(u.scan>0 && !u.focus)return;
      u.scan=.27;u.focus=null;
      u.muzzle.getWorldPosition(gun);
      let best=62;
      for(const a of call.raiders){
        if(!hostile(a))continue;
        const r=dist(gun,a.pos);
        if(r<best && safe(a,gun,center(a))){best=r;u.focus=a;}
      }
    }
    const a=u.focus;
    if(!a)return;
    const b=u.boat, to=center(a);
    u.mount.getWorldPosition(pivot);
    const x=to.x-pivot.x,z=to.z-pivot.z,h=bearing(x,z)-b.heading;
    const yaw=Math.atan2(sin(h),cos(h)),pitch=-Math.atan2(to.y-pivot.y-.58,hypot(x,z));
    const turret=u.mount.rotation;
    turret.y+=min(dt*3,max(-dt*3,min(2.1,max(-2.1,yaw))-turret.y));
    u.barrel.rotation.x=min(.24,max(-.54,pitch));
    if(u.cd>0 || abs(turret.y-yaw)>.075 || pitch<-.54 || pitch>.24)return;
    u.muzzle.getWorldPosition(gun);
    const t=gun.distanceTo(to)/355;
    const vehicle=a._pirAboard?call.target:a._pirBoat;
    if(vehicle?.pos){to.x+=(vehicle.vx||0)*t;to.z+=(vehicle.vz||0)*t;}
    if(!safe(a,gun,to))return;
    u.cd=(u.burst=(u.burst||0)+1)%3===0?1.1:.22;
    C.tracer?.(gun,to,{muzzleScale:1.1});
    C.sfxAt?.("shoot_carbine",gun.x,gun.z);
    call.rounds.push({a,attacker:officer,t,from:gun.clone(),to:to.clone()});
    call.shots++;u.lastFire=u.age;
  }
  function resolve(dt){
    for(let i=call.rounds.length-1;i>=0;i--){
      const s=call.rounds[i];
      if((s.t-=dt)>0)continue;
      call.rounds.splice(i,1);
      if(!hostile(s.a) || center(s.a).distanceTo(s.to)>.68 || !safe(s.a,s.from,aim))continue;
      C.cityHurtPed(s.a,35,{fromX:s.from.x,fromZ:s.from.z,attacker:s.attacker,shot:true,byPlayer:false,cause:"shot"});
      call.hits++;
    }
  }

  function redirect(u,returning) {
    const b=u.boat,r=u.route,p=b.pos,target=call.target,goal=u.goal;
    if(returning){goal.x=r.x;goal.z=r.z;}
    else {
      // Back off and flank if the deckhouse or a bystander masks the shot.
      const at=post(target);
      if(!call.assist && dist(p,at)<r.offset+12 && u.age-(u.lastFire||0)>4 && u.age>(u.moveAfter||0)){
        const h=bearing(r.nx,r.nz)+(u.flank||1)*.54,nx=sin(h),nz=cos(h);
        if(berth(target,h)<48 && lane(at.x+nx*(r.offset-8),at.z+nz*(r.offset-8),nx,nz,16,b)){
          r.nx=nx;r.nz=nz;
        } else u.flank=-(u.flank||1);
        u.moveAfter=u.age+3;
      }
      r.offset=berth(target,bearing(r.nx,r.nz));
      const lead=min(2,dist(p,at)/22);
      goal.x=at.x+lead*(target.vx||0)+r.nx*r.offset;
      goal.z=at.z+lead*(target.vz||0)+r.nz*r.offset;
    }
    const dx=goal.x-p.x,dz=goal.z-p.z,d=hypot(dx,dz);
    if(d<2){goal.stop=true;return;}
    const direct=bearing(dx,dz),look=min(d,13+abs(b.v)*1.6);
    // If a moving yacht turns past a pier, steer into the nearest open
    // lane. Check the current bow, too, while the hull comes around.
    goal.stop=true;
    for(const turn of [0,.45,-.45,.9,-.9,1.35,-1.35,1.85,-1.85]){
      const nx=sin(direct+turn),nz=cos(direct+turn);
      if(!lane(p.x,p.z,nx,nz,look+7,b))continue;
      let blocked=false;
      for(const c of C.cityCars||[]){
        if(c===b || !active(c) || !C.isMarineHull(c))continue;
        const x=c.pos.x-p.x,z=c.pos.z-p.z,t=x*nx+z*nz;
        if(t<=0)continue;
        const l=(c._hullSpec?.loa||9)*.5;
        if(t<look+7+l && abs(x*nz-z*nx)<4+l*abs(sin((c.heading||0)-direct-turn))){blocked=true;break;}
      }
      if(blocked)continue;
      goal.x=p.x+d*nx;goal.z=p.z+d*nz;goal.stop=false;
      break;
    }
    if(!lane(p.x,p.z,sin(b.heading),cos(b.heading),9+abs(b.v)*.56,b))stop(b);
  }
  function steer(u,dt,returning){
    const b=u.boat;
    if(!afloat(b) || !able(u.crew[0])){stop(b);return;}
    if((u.replan-=dt)<=0){redirect(u,returning);u.replan=.34;}
    const d=dist(b.pos,u.goal);
    u.goal.speed=min(21,Math.sqrt(max(0,d-3)*2.4));
    if((u.goal.stop || d<3) && abs(b.v)<.75){stop(b);return;}
    const result=C.marineAutopilot(b,dt,u.goal);
    if(result<0)stop(b);
  }
  function step(dt){
    if(!call)return;
    if(g.mode!=="city" || C.city?.arena?.root!==call.root || !active(call.target))return clear();
    if(g.state!=="playing")return;
    dt=min(dt,.12);
    const q=call;q.age+=dt;
    // A boarder can cover the length of a deck while help is en route.
    // Track the nearest occupied section, keeping both stations abreast of
    // the boarders. Only approach the stern while the raiders are in skiffs.
    const tgt=q.target,l=(C.marineHulls.specFor(tgt)?.loa||18)*.4,h=tgt.heading||0;
    let aft=l;
    if(q.aft==null)q.aft=l;
    for(const a of q.raiders)if(a._pirAboard && hostile(a)){
      const z=(a.pos.x-tgt.pos.x)*sin(h)+(a.pos.z-tgt.pos.z)*cos(h);
      aft=min(aft,max(-l,-z));
    }
    q.aft+=max(-dt*7,min(dt*7,aft-q.aft));
    if(q.phase!=="returning" && (q.assist ? q.age>48 : !q.raiders.some(hostile)||q.age>110)){
      q.phase="returning";q.depart=q.age;q.rounds.length=0;
      for(const u of q.units)u.replan=0;
    }
    const returning=q.phase==="returning";
    if(!returning && q.backup && q.age>3){
      q.backup=false;
      const route=station(q.target,q.units[0].route), unit=route && launch(route);
      if(unit)q.units.push(unit);
    }
    resolve(dt);
    let close=false,back=true,working=false;
    for(const u of q.units){
      const b=u.boat;u.age+=dt;
      if(u.claimed||b.player){u.claimed=true;continue;}
      if(!afloat(b)){stop(b);continue;}
      if(!u.muzzle){
        if(!returning && !u.failed){working=true;prepare(u);}
        continue;
      }
      if(!returning && u.crew.length<3 && u.age>u.crew.length*.21 && !u.failed)u.failed=!officer(u,u.crew.length);
      // A hull awaiting its first officer is still responding. Keep the
      // dispatch live and hold station until there is a pilot at the helm.
      if(!returning && u.posting && !u.crew.length){working=true;continue;}
      for(const a of u.crew)if(!a.dead && a._spawnHidden && (!a._tailorJ || a._tailorJ.done)){
        a._spawnHidden=false;a.group.visible=true;
        if(a._npcAttached)a._npcAttached.oldVisible=true;
      }
      const flash=Math.floor(u.age*12)%8;
      u.lamps[0].color.setHex(!returning && (flash===0||flash===2)?0x48afff:0x092f83);
      u.lamps[1].color.setHex(!returning && (flash===4||flash===6)?0xff4632:0x74101a);
      const range=dist(b.pos,post(q.target));
      if(!u.siren && range<145 && !returning){C.sfxAt?.("siren",b.pos.x,b.pos.z);u.siren=true;}
      for(let t=dt;t>0;t-=.05)steer(u,min(t,.05),returning);
      if(u.crew.some(able))working=true;
      if(range<65)close=true;
      if(dist(b.pos,u.route)>16 && dist(b.pos,C.player.pos)<270)back=false;
      if(!returning && !q.assist && range<142)track(u,dt);
    }
    if(!working || returning && (back || q.age-q.depart>34))return clear();
    if(!returning)q.phase=close?(q.assist?"assisting":"engaging"):"responding";
  }
  function status(){
    if(!call)return null;
    const {phase,units,shots,hits}=call;
    const at=post(call.target),range=u=>dist(u.boat.pos,at);
    const best=units.filter(u=>afloat(u.boat)).sort((a,b)=>range(a)-range(b))[0]||units[0];
    const eta=phase==="returning"?null:phase==="engaging"||phase==="assisting"?0:max(1,Math.ceil((range(best)-65)/16));
    return {phase,eta,boat:best.boat,boats:units.map(u=>u.boat),crew:units.flatMap(u=>u.crew),shots,hits};
  }
  C.marinePolice={dispatch,assist:target=>dispatch(target,[],true),status,clear};
  C.onUpdate(12.76,step);
})(window.CBZ,window.THREE);
