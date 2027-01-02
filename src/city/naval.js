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
  /* A WAR'S LANDING (frontier/landings.js): nobody's boat leads it. The ships come up from the horizon, the men who hold the shore run
     to their bags from behind the houses, and whoever is left on his feet, and the tank, belong to the war afterwards.
     o: { sea: {x,z}, heading, kit(ped, side), far, done(winner, {team, beach, tank, r}) } -> the beach or null */
  function war(o) {
    if(op||cooldown>0||C.net?.guest?.()||!C.citySpawnNaval||!C.landingCraft)return null;
    const r=o.r||course({pos:o.sea,heading:o.heading||0});
    if(!r)return null;
    let far=150;
    while(far<(o.far||620)&&[-24,0,24].every(u=>{const p=here(r,u,-far-20);return water(p.x,p.z)&&depth(p.x,p.z)>1.1;}))far+=20;
    op={r,root:C.city.arena.root,player:null,defend:false,side:null,war:o,far:-far,phase:"muster",t:0,
      step:0,hold:0,seaTime:0,beach:[],team:[],boats:[],hits:0,objective:here(r,0,21),revealing:[]};
    const q=op;
    if (!C.milModels?.has("m1_abrams")) C.milModels?.load(["m1_abrams"]).catch(()=>{if(op===q)q.failed=true;});
    return r;
  }
  const RETIRED=[];
  const hidden=p=>!C.leave?.unseen||C.leave.unseen({x:p.x,y:(p.y||0)+1.2,z:p.z});
  const hullHidden=(p,waited)=>!C.unseen||C.unseen({x:p.x,y:0,z:p.z,r:11,h:7,waited});
  const sea=p=>water(p.x,p.z)&&depth(p.x,p.z)>1.1;
  // what a landing leaves behind goes when nobody looks at it, each on its own
  function retire(dt,now) {
    for(let i=RETIRED.length-1;i>=0;i--){
      const q=RETIRED[i],d=dist(q.r,C.player.pos),all=now||q.root!==C.city?.arena?.root||d>1500;q.t+=dt;
      if(!all&&q.war&&!(q.t>150&&d>260))continue;
      if(!all&&(q.look=(q.look||0)-dt)>0)continue;
      q.look=.4;
      for(const b of q.boats)if(!b.player&&!b.dead&&b.group?.parent&&(all||hullHidden(b.pos)))C.cityRetireNaval?.(b);
      q.boats=q.boats.filter(b=>!b.player&&!b.dead&&b.group?.parent);
      q.men=(q.men||[]).filter(a=>{
        if(a.dead||!a.group?.parent)return false;
        if(!all&&!hidden(a.pos))return true;
        a._navalMission=false;C.cityDespawnPed?.(a);return false;
      });
      if(q.scrap&&(q.scrap.taken||all||hullHidden(q.scrap.pos))){if(!q.scrap.taken)scrap(q.scrap);q.scrap=null;}
      if(!all&&(q.boats.length||q.men.length||q.scrap||!hullHidden(q.r)))continue;
      clearWorks(q);RETIRED.splice(i,1);
    }
  }
  function scrap(t){
    if(t.collider)C.colliderRemove?.(t.collider);
    t.group.removeFromParent();
    const i=C.cityMilitaryVehicles.indexOf(t);if(i>=0)C.cityMilitaryVehicles.splice(i,1);
  }
  // the lane goes round the player's own boat if that lies in it: off to one side, and back on it past him
  const bend=(q,v)=>{const B=q.bend;if(!B)return 0;const t=Math.max(0,Math.min(1,(v-B.a)/(B.b-B.a)));return B.u*(1-t*t*(3-2*t));};
  const onLane=(q,u,v)=>here(q.r,u+bend(q,v),v);
  function bendLane(q){
    if(!q.player?.pos)return;
    where(q.r,q.player.pos);
    if(at.v<-60&&at.u>-45&&at.u<70)q.bend={u:at.u>11?-58:46,a:Math.min(-170,at.v+45),b:Math.max(-60,Math.min(-170,at.v+45)+110)};
  }
  /* WHERE THE SHIPS START: out on the lane, at the nearest place (a war's: the farthest) where nobody sees them put there; watched
     all along it, as far out as the water goes. null: not yet. */
  function offing(q){
    const L=q.offings||(q.offings=(()=>{
      bendLane(q);const out=[];for(let v=142;v<=1500;v+=v<620?22:80){if(v>142&&![-4,11,26].every(u=>sea(onLane(q,u,-v-14))))break;out.push(-v);}
      const near=out.filter(v=>v>=(q.far??-620));return q.war?near.reverse().concat(out.slice(near.length)):out;})());
    for(const v of L)if(hullHidden(onLane(q,11,v+4),q.w))return v;
    return q.w>(q.war?40:14)?Math.min(...L):null;
  }
  // the shore's patrol boat comes round the coast from where nobody sees it
  function round(q){
    if(hullHidden(here(q.r,-22,-42)))return {u:-22,v:-42};
    for(const u of [-90,-150,-220,-300,-380,140,220,320])for(const v of [-60,-100]){
      if(!hullHidden(here(q.r,u,v)))continue;
      let ok=true;for(let k=0;k<1.01&&ok;k+=.05)ok=sea(here(q.r,u+(-22-u)*k,v+(-60-v)*k));
      if(ok)return {u,v,round:true};
    }
    return null;
  }
  function bring(q,b,dt){
    if(!living(b))return;
    const t=here(q.r,-22,-60),d=dist(t,b.pos);if(d<9)b._navalRound="turn";
    const turn=b._navalRound==="turn",want=turn?q.r.h+Math.PI:Math.atan2(t.x-b.pos.x,t.z-b.pos.z),e=Math.atan2(sin(want-b.heading),cos(want-b.heading));
    b.heading+=Math.max(-.55*dt,Math.min(.55*dt,e));
    const v=turn?2.2:Math.min(14,3+Math.sqrt(d*4))*Math.max(.3,cos(e));b.v+=Math.max(-3.8*dt,Math.min(2.4*dt,v-b.v));
    const n={x:b.pos.x+sin(b.heading)*b.v*dt,z:b.pos.z+cos(b.heading)*b.v*dt};
    if(water(n.x,n.z)){b.pos.x=n.x;b.pos.z=n.z;b.vx=sin(b.heading)*b.v;b.vz=cos(b.heading)*b.v;}else b.v=0;
    b.group.position.copy(b.pos);b.group.rotation.y=b.heading;
    if(turn&&Math.abs(e)<.02){where(q.r,b.pos);b._navalStation={u:at.u,v:at.v};b._navalRound=null;}
  }
  function vessel(q,id,u,v,side) {
    const p=side==="shore"?here(q.r,u,v):onLane(q,u,v),b=C.citySpawnNaval?.(id,p.x,p.z,q.r.h+(side==="shore"?Math.PI:0));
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
    // (to the bags from behind the houses or wherever else he is not seen)
    let p=side==="shore"?q.runAt:q.lander.pos;
    if(!p){
      search:for(const v of [44,58,74,90,115,145,180])for(const u of [(n-2)*5,18,-18,38,-38,60,-60]){
        const w=here(q.r,u,v);if(!water(w.x,w.z)&&hidden(w)&&dist(w,C.player.pos)>16){p=w;break search;}
      }
      if(!p)return "wait";
      q.runAt=p;
    }
    const o={job:"soldier",kind:"civilian",armed:true,weapon:side==="shore"?"Rifle":"AK-47",hp:110};
    const build=q.posting ||= C.cityPedSteps(Math.random,(rng,stage)=>
      C.npcLife?.spawnCity("militarySoldier",{x:p.x,z:p.z,parent:q.root,rng},{...o,...stage}));
    const part=build.next();
    if(!part.done)return null;
    q.posting=q.runAt=null;
    const a=part.value;
    if(!a)return null;
    a._navalMission=true;a._navalSide=side;a._stands=true;
    q.war?.kit?.(a,side);
    if(!q.war)a.organization=side==="shore"?"coastGuard":"marines";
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
  function muster(q,dt){
    if(q.failed || q.t>90)return end(q,"cancel");
    // Prepare the model a piece per tick, overlapping the troop builds.
    if (!q.prepared && C.milModels?.has("m1_abrams")) {
      q.prep ||= C.milModels.prepare?.("m1_abrams",{seed:0});
      q.prepared=!q.prep || q.prep.next().done;
    }
    const n=q.step;
    let ok;
    if(n<8&&!q.posting&&(q.look=(q.look||0)-dt)>0){q.w=(q.w||0)+dt;return;}
    q.w=(q.w||0)+dt;
    if(n===0){
      q.look=.3;q.v0??=offing(q);if(q.v0==null)return;q.look=0;
      ok=q.lander=vessel(q,"landing",0,q.v0,"landing");
    }else if(n===1)ok=q.escort=vessel(q,"patrol",22,q.v0+8,"landing");
    else if(n===2){
      const from=round(q);if(!from&&q.w<8){q.look=.3;return;}
      ok=!from||(q.guard=vessel(q,"patrol",from.u,from.v,"shore"));
      if(from?.round&&q.guard){const b=q.guard,t=here(q.r,-22,-60);b._navalRound="run";b.heading=Math.atan2(t.x-b.pos.x,t.z-b.pos.z);b.group.rotation.y=b.heading;b.v=8;}
    }
    else if(n<=7){ok=soldier(q,"shore",n-3);if(ok==="wait"){if(q.w<6){q.look=.3;return;}ok=true;}}
    // (what they carry is loaded while nobody looks into them)
    else if(!q.posting&&n!==14&&q.w<5&&!hullHidden(q.lander.pos))return;
    else if(n<=13)ok=soldier(q,"landing",n-8);
    else if(n===14)ok=works(q);
    else{
      if(!q.prepared)return;
      const t=q.tank=C.citySpawnMilitaryUnit?.("m1_abrams",q.lander.pos.x,q.lander.pos.z,q.r.h,{hot:true,y:1});
      if(t){t._navalMission=true;t._navalSide="landing";}
      if(!t||!C.landingCraft.load(q.lander,t,[]))return end(q,"cancel");
      q.phase="crossing";q.t=0;q.sail=(-q.v0-142)/15;
      return;
    }
    if(q.posting)return;
    if(!ok)return end(q,"cancel");
    q.step++;if(n<8&&!(n>2&&q.w>=6&&!q.beach.length))q.w=0;      // (the beach watched from end to end: no waiting for every one of them)
  }
  // (far out they run faster than on the way in)
  const pace=(b,out,near)=>{const v=b?._navalStation?.v??0;return v<-420?24:v<-150?out:near;};
  function steer(q,b,v,dt,max) {
    if(!living(b)) return;
    const p=b._navalStation,z=v-p.v,slow=Math.min(max,Math.sqrt(Math.abs(z)*5.5));
    const ahead=b._navalSide==="shore"?-1:1;
    const goal=Math.sign(z)*ahead*slow;
    b.v+=Math.max(-3.8*dt,Math.min(2.4*dt,goal-b.v));
    let move=b.v*ahead*dt;
    if(Math.abs(z)<Math.max(.015,Math.abs(move))){move=z;b.v=0;}
    const own=b._navalSide==="landing",next=own?onLane(q,p.u,p.v+move):here(q.r,p.u,p.v+move);
    if(!water(next.x,next.z)){b.v=0;return;}
    if(own&&q.bend)b.heading=q.r.h+Math.atan2(bend(q,p.v+move+3)-bend(q,p.v+move),3);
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
  /* ---- THE BEACH -----------------------------------------------------------
     The craft grounds short, where a man is in it to the thigh. They go in off
     the ramp either side of the tank and wade with their rifles held up, throw
     themselves flat where the sand begins, crawl up out of the wash, and after
     that nobody moves alone and nobody moves with everybody: some run, bent
     low, for the next thing to be behind (the steel by the water, the tank, the
     bags at the top) while the rest keep the other side's heads down. */
  const GROUND=-19.5, WADE=.92, seaY=()=>C.SEA_Y??-.48;
  const wet=(x,z)=>water(x,z)?Math.min(WADE,(C.citySeaBedDepthAt||C.citySeaBedDepth)?.(x,z)??WADE):0;
  const footing=(x,z)=>water(x,z)?seaY()-wet(x,z):floor(x,z);
  const STEEL=[[-5.4,3.4],[5.2,4.2],[-8.4,6.6],[8.2,7.2]], BAGS=[[-6.4,20.6],[.6,22.4],[7.2,20.2]], BAG_H=.96, STEEL_H=1.08;
  const roll=(n,k)=>{const x=sin(n*12.9898+k*78.233)*43758.5453;return x-Math.floor(x);};
  let worksMat=null;
  function works(q) {
    q.solid=[];
    if(!C.kerbBake || !C.orientedCollider) return true;
    const B=C.kerbBake(), clean={clean:true};
    const cols=[];
    const solid=(u,v,hw,hd,h)=>{
      const p=here(q.r,u,v),y=floor(p.x,p.z),c=C.orientedCollider(p.x,p.z,hw,hd,q.r.h,y,y+h);
      cols.push(c);
      return y;
    };
    for(const [u,v] of STEEL){                            // three beams through one another, standing on their ends
      const y=solid(u,v,.5,.5,STEEL_H);
      for(let i=0;i<3;i++)for(const s of [0,1])B.box(s?.17:.035,1.95,s?.035:.17,s?0x5d4334:0x6b4e3b,u,y+.56,v,0,u+i*2.0944,-.9553,clean);
    }
    for(const [u,v] of BAGS){
      const y=solid(u,v,1.35,.26,BAG_H);
      for(let k=0;k<5;k++)for(let i=0;i<6-(k&1);i++)
        B.sph(.27,6,4,[0xb09a6c,0xa18a5c,0xbda777][(i*7+k*3)%3],u+(i-2.5+(k&1)*.5)*.48,y+.11+k*.185,v+((i*5+k)%3-1)*.02,1.02,.42,.74);
    }
    worksMat||=new T.MeshStandardMaterial({vertexColors:true,roughness:.92,metalness:.05});
    const m=q.works=new T.Mesh(B.geo(),worksMat);
    m.name="landing-works";m.position.set(q.r.x,0,q.r.z);m.rotation.y=q.r.h;m.castShadow=m.receiveShadow=true;
    // bags and beams go up, solid and seen together, once nobody looks at that beach
    const put=()=>{
      if(q.root!==C.city?.arena?.root)return;          // that world is gone
      for(const c of cols){if(C.colliderAdd)C.colliderAdd(c);else C.colliders.push(c);q.solid.push(c);}
      q.root.add(m);
    };
    if(C.unseen){
      const u=BAGS.reduce((s,b)=>s+b[0],0)/BAGS.length,v=BAGS.reduce((s,b)=>s+b[1],0)/BAGS.length;
      const r=2+Math.max(...BAGS.concat(STEEL).map(b=>hyp(b[0]-u,b[1]-v))),p=here(q.r,u,v);
      q.worksJob=C.unseen({x:p.x,y:floor(p.x,p.z),z:p.z,r,h:2},put);
    }else put();
    return true;
  }
  function clearWorks(q) {
    q.worksJob?.off();
    for(const c of q.solid||[])C.colliderRemove?.(c);
    if(q.works){q.works.removeFromParent();q.works.geometry.dispose();}
    q.solid=[];q.works=null;
  }
  // where he is on the beach: u along the water, v up from it
  const at={u:0,v:0};
  function where(r,p) {const x=p.x-r.x,z=p.z-r.z;at.u=x*cos(r.h)-z*sin(r.h);at.v=x*sin(r.h)+z*cos(r.h);return at;}
  // his legs for this frame, toward (u,v): he gets under way, slows into it, and goes up and down with what he stands on
  function go(q,a,u,v,speed,dt) {
    const m=a._nv,p=a.pos,r=q.r,x=r.x+cos(r.h)*u+sin(r.h)*v-p.x,z=r.z-sin(r.h)*u+cos(r.h)*v-p.z,l=hyp(x,z);
    const want=l>.12?Math.min(speed,Math.sqrt(l*9)):0;
    m.s+=Math.max(-9*dt,Math.min(6*dt,want-m.s));
    if(want===0&&m.s<.25)m.s=0;
    if(m.s>0&&l>.001){
      const d=Math.min(l,m.s*dt);p.x+=x/l*d;p.z+=z/l*d;
      C.collideSlide?.(p,.3,p.y,p.y+1.7);
    }
    const dy=footing(p.x,p.z)-p.y;
    p.y+=Math.max(-2.6*dt,Math.min(2.2*dt,dy));
    a.speed=m.s;
    if(a.group.position!==p)a.group.position.copy(p);
    return l<.4;
  }
  function turnTo(a,x,z,rate,dt) {
    const d=Math.atan2(x-a.pos.x,z-a.pos.z)-a.group.rotation.y;
    a.group.rotation.y+=Math.max(-rate*dt,Math.min(rate*dt,Math.atan2(sin(d),cos(d))));
  }
  function able(a) {const h=a._phys;return living(a)&&!(a.ko>0)&&!a._npcAttached&&!a._ragActive&&!a.restraint&&!(a.char?.fall?.on)&&!(h&&(h.down>0||h.air||h.heldBy));}
  const manOf=(n,over)=>({n,over,k:"",t:0,s:0,u:0,su:0,sv:0,crawl:0,up:true,ut:0,step:0,fired:0,pace:.93+roll(n,1)*.15,D:{stance:"stand",duck:0,cover:null,wade:0,over:false,down:false},C:{low:true,side:1,peek:1,h:BAG_H}});
  function shootAt(a,foe,dt) {
    a.attackCD=Math.max(0,(a.attackCD||0)-dt);
    if(!foe)return;
    const m=a._nv;
    // Start the reaction clock on first contact. A spawn-time delay expired
    // before the ramp opened. Leave the normal firing cadence untouched.
    if(!m.contact){
      m.reaction??=.06+(2*m.n+(a._navalSide==="shore"?1:0))*.054;
      if((m.reaction-=dt)>0)return;
      m.contact=true;
    }
    a.rage=foe;
    C.cityNpcAttack?.(a,foe,dt);
    if(a._iqFiredT===m.fired)return;
    m.fired=a._iqFiredT;
    // what misses a man in the water comes up out of it beside him
    const p=foe.pos;
    if(water(p.x,p.z))C.waterSplashAt?.(p.x+(Math.random()-.5)*2.4,C.citySeaHeightAt?.(p.x,p.z,g.elapsed)??seaY(),p.z+(Math.random()-.5)*2.4,.32);
  }
  // up over it to shoot, down behind it again
  function turns(m,dt,up,down) {
    if((m.ut-=dt)<=0){m.up=!m.up;m.ut=(m.up?up:down)*(.75+Math.random()*.6);}
    m.C.peek=m.up?1:0;m.D.cover=m.C;m.D.down=!m.up;
    return m.up;
  }
  const spot={u:0,v:0,k:"flat",h:1};
  // the next thing up the beach for him to get behind, not one that has its two men already; else a dash and flat again
  function nextSpot(q,a,u,v) {
    const m=a._nv;let best=1e9;
    const consider=(su,sv,k,h,room)=>{
      const far=hyp(su-u,sv-v);
      if(sv<v+1.8||far>11)return;
      let n=0;for(const b of q.team)if(b!==a&&b._nv&&living(b)&&b._nv.k!=="wade"&&hyp(b._nv.su-su,b._nv.sv-sv)<1.0)n++;
      if(n>=room)return;
      const score=far+n*2+roll(m.n,sv)*2.5;
      if(score<best){best=score;spot.u=su;spot.v=sv;spot.k=k;spot.h=h;}
    };
    const up=!!q.works?.parent;                            // (looked at all the while, bags and steel have not come: nobody hides behind nothing)
    if(up)for(const [su,sv] of STEEL)for(const e of [-.42,.42])consider(su+e,sv-1.05,"behind",STEEL_H,1);
    const t=q.tank;
    if(living(t)&&!t._heldBy){where(q.r,t.pos);const tu=at.u,tv=at.v;for(const e of [-1.2,0,1.2])consider(tu+e,tv-5.1,"tank",3,1);}
    if(up&&!q.beach.some(able))for(const [su,sv] of BAGS)for(const e of [-.7,.7])consider(su+e,sv-.85,"behind",BAG_H,1);
    if(best<1e9)return;
    const on=Math.min(19,v+5.5+roll(m.n,v)*2.5);
    spot.u=u*.85+(roll(m.n,on)-.5)*3;spot.v=on;spot.k="flat";spot.h=0;
  }
  function mayRun(q,a) {
    let n=0,run=0;
    for(const b of q.team)if(able(b)&&b._nv&&b._nv.k!=="wade"){n++;if(b!==a&&b._nv.k==="rush")run++;}
    return run<Math.max(1,n>>1);
  }
  function marine(q,a,foe,dt) {
    const m=a._nv,D=m.D,p=a.pos,ch=a.char;
    where(q.r,p);
    const u=at.u,v=at.v,d=water(p.x,p.z)?Math.max(0,(C.citySeaHeightAt?.(p.x,p.z,g.elapsed)??seaY())-p.y):0;
    let gu=u,gv=v,sp=0,fire=false,ahead=false;
    m.t-=dt;
    D.cover=null;D.down=false;D.duck=0;D.over=m.over;D.wade=Math.min(1,d/.88);
    if(m.k==="wade"){
      D.stance="stand";D.down=true;gu=m.u;gv=1.9;sp=(2.9-1.75*D.wade)*m.pace;ahead=true;
      const st=Math.floor((ch?.phase||0)/Math.PI);
      if(d>.25&&st!==m.step){m.step=st;C.waterSplashAt?.(p.x,p.y+d,p.z,.16);}
      if(v>1.3){m.k="flat";m.t=1.5+roll(m.n,3)*2.4;m.crawl=1.4+roll(m.n,4)*2;m.su=u;m.sv=v;if(ch)C.soldier?.dive?.(ch);}
    }else if(m.k==="flat"){
      D.stance="prone";
      if(m.crawl>0){gu=u*.9+m.u*.1;gv=v+1.5;sp=.85;m.crawl-=m.s*dt;ahead=true;}
      else fire=true;
      if(m.t<=0&&m.crawl<=0){
        if(v>17.5){m.k="hold";m.t=2;}
        else if(mayRun(q,a)){nextSpot(q,a,u,v);m.k="rush";m.to=spot.k;m.C.h=spot.h;m.su=spot.u;m.sv=spot.v;m.t=5;}
      }
    }else if(m.k==="rush"){
      D.stance="rush";D.down=true;D.duck=.25;gu=m.su;gv=m.sv;sp=4.7*m.pace;ahead=true;
      if(hyp(gu-u,gv-v)<(m.to==="flat"?.9:.45)||m.t<=0){
        m.k=m.to;m.up=false;m.ut=.35+Math.random()*.5;m.t=2.2+Math.random()*2.6;m.crawl=0;
        if(m.k==="flat"&&ch)C.soldier?.dive?.(ch);
      }
    }else if(m.k==="behind"){
      D.stance="stand";m.C.low=true;gu=m.su;gv=m.sv;sp=.8;
      fire=turns(m,dt,1.9,1.1);
      if(m.t<=0){if(v>17.5)m.t=3;else if(mayRun(q,a)){nextSpot(q,a,u,v);m.k="rush";m.to=spot.k;m.C.h=spot.h;m.su=spot.u;m.sv=spot.v;m.t=5;}}
    }else if(m.k==="tank"){
      // it is as wide as three men: the two outside ones lean out round it, whoever is between them keeps down
      const side=m.su<-.5?-1:m.su>.5?1:0,t=q.tank;
      if(living(t)){where(q.r,t.pos);gv=at.v-5.1;gu=at.u+side*1.35;sp=1.6;}
      m.C.low=false;m.C.h=9;m.C.side=-side||1;D.stance=side?"stand":"kneel";
      fire=turns(m,dt,2.1,1.2)&&!!side;if(!side){D.cover=null;D.duck=.6;D.down=true;}
      if(m.t<=0){if(v>17.5)m.k="hold";else if(mayRun(q,a)){nextSpot(q,a,u,v);if(spot.k!=="tank"){m.k="rush";m.to=spot.k;m.C.h=spot.h;m.su=spot.u;m.sv=spot.v;m.t=5;}else m.t=1;}}
    }else{
      D.stance=m.n%2?"kneel":"prone";fire=true;
      if(m.t<=0&&hyp(u,v-21)>7){m.su=(roll(m.n,9)-.5)*9;m.sv=19.5+roll(m.n,8)*3;m.k="rush";m.to="hold";m.t=5;}
    }
    go(q,a,gu,gv,sp,dt);
    if(ahead&&m.s>.2)turnTo(a,p.x+(here(q.r,gu,gv).x-p.x),p.z+(here(q.r,gu,gv).z-p.z),D.stance==="prone"?1.6:5,dt);
    else if(foe)turnTo(a,foe.pos.x,foe.pos.z,D.stance==="prone"?1.8:4,dt);
    if(fire)shootAt(a,foe,dt);else a.attackCD=Math.max(.12,(a.attackCD||0)-dt);
    C.combatIQ?.drill?.(a,D);
  }
  // the men at the bags: up over them in turns; the last of them do not stay for it
  function holder(q,a,foe,dt) {
    const m=a._nv,D=m.D,b=BAGS[m.n%3],p=a.pos;
    where(q.r,p);
    D.duck=0;D.down=false;D.cover=null;D.stance="stand";
    if(m.k==="run"){D.stance="rush";D.down=true;go(q,a,m.su,60,5.2*m.pace,dt);const w=here(q.r,m.su,60);turnTo(a,w.x,w.z,6,dt);C.combatIQ?.drill?.(a,D);return;}
    const there=go(q,a,b[0]+(m.n<3?-.55:.65),b[1]+.85,3.6,dt);
    let fire=false;
    if(there){m.C.low=true;m.C.h=BAG_H;fire=turns(m,dt,2.0,1.3);}else {D.stance="rush";D.down=true;}
    if(foe)turnTo(a,foe.pos.x,foe.pos.z,4,dt);
    if(fire)shootAt(a,foe,dt);else a.attackCD=Math.max(.12,(a.attackCD||0)-dt);
    if((m.t-=dt)<=0){
      m.t=1;
      const mine=q.beach.filter(able).length,theirs=q.team.filter(c=>able(c)&&c._nv&&hyp(c.pos.x-p.x,c.pos.z-p.z)<13).length;
      if(theirs>mine&&(mine<2||a.hp<45)&&Math.random()<.45){m.k="run";m.su=(at.u>0?1:-1)*(6+Math.random()*8);a._navalOut=true;}
    }
    C.combatIQ?.drill?.(a,D);
  }
  function nearest(a,list) {
    let best=null,d=45;
    for(const b of list)if(living(b)&&!(b.ko>0) && !b._npcAttached && !b._navalOut && dist(a.pos,b.pos)<d){best=b;d=dist(a.pos,b.pos);}
    return best;
  }
  function men(q,dt) {
    for(const a of q.team)if(a._nv&&able(a))marine(q,a,nearest(a,q.beach),dt);
    for(const a of q.beach)if(able(a)){a._nv||=manOf(q.beach.indexOf(a),false);holder(q,a,nearest(a,q.team),dt);}
  }
  function onLand(q,dt) {
    let ashore=0,guard=0;
    men(q,dt);
    for(const a of q.team)if(living(a)&&!a._npcAttached&&!(a.ko>0)&&dist(a.pos,q.objective)<11)ashore++;
    for(const a of q.beach)if(living(a)&&!a._navalOut&&!(a.ko>0)&&dist(a.pos,q.objective)<13)guard++;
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
    if(q.war)return warEnds(q,winner);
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
    // The player can look over intact equipment and survivors: they go one
    // by one when nobody looks (retire).
    for(const b of q.boats)b.v=b.vx=b.vz=0;
  }
  // the living and the tank are the war's own from here on
  function warEnds(q,winner){
    last={winner,war:true,hits:q.hits,landed:!!q.landed,elapsed:q.seaTime,phase:q.phase,hold:q.hold};
    op=null;q.phase="done";q.t=0;q.worksJob?.off();          // (it is over: what has not come by now does not come)
    for(const b of q.boats)b.v=b.vx=b.vz=0;
    const L=[];
    for(const a of q.team.concat(q.beach)){
      if(a._npcAttached&&q.landed)C.npcLife?.detach?.(a,{parent:q.root,state:"walk"});
      a._nv=null;a._navalOut=false;a._navalMission=false;a._stands=false;C.combatIQ?.drill?.(a,null);
      if(a.char)a.char.poseWade=0;
      if(living(a)&&!a._npcAttached)L.push(a);
      else if(!a.dead&&a.group?.parent&&a._npcAttached){C.npcLife?.detach?.(a,{state:"walk"});C.cityDespawnPed?.(a);}
    }
    const t=q.tank;if(t){t._navalMission=false;if(t._heldBy&&living(t)&&!q.landed)q.scrap=t;}          // (it never left the boat: it goes with her, unseen)
    RETIRED.push(q);
    q.war.done?.(winner,{team:L.filter(a=>a._navalSide==="landing"),beach:L.filter(a=>a._navalSide==="shore"),tank:living(t)&&!t._heldBy?t:null,r:q.r});
  }
  function clear(q,now){
    if(!q)return;
    q.worksJob?.off();
    for(const a of q.team.concat(q.beach)){
      if(a._npcAttached)C.npcLife?.detach?.(a,{state:"walk"});
      a._nv=null;a._navalOut=false;C.combatIQ?.drill?.(a,null);if(a.char)a.char.poseWade=0;
    }
    q.men=q.team.concat(q.beach);q.scrap=q.tank&&!q.tank.taken?q.tank:null;
    op=null;cooldown=4;q.t=0;RETIRED.push(q);retire(0,now);
  }
  function update(q,dt){
    q.t+=dt;
    if(q.root!==C.city?.arena?.root || g.mode!=="city")return clear(q);
    if(q.phase==="done"){
      if(q.t>18 || dist(q.r,C.player.pos)>950)clear(q);
      return;
    }
    if(q.war ? dist(q.r,C.player.pos)>1700 : C.player.dead || dist(q.r,C.player.pos)>950)return end(q,"cancel");
    // Tailoring can finish after launch, especially aboard a distant hull.
    for(let i=q.revealing.length-1;i>=0;i--){
      const a=q.revealing[i];
      if(a._tailorJ && !a._tailorJ.done)continue;
      q.revealing.splice(i,1);
      if(!living(a))continue;
      a._spawnHidden=false;a.group.visible=true;
      if(a._npcAttached)a._npcAttached.oldVisible=true;
    }
    const coasting=q.guard?._navalRound;if(coasting)bring(q,q.guard,dt);
    if(q.phase==="muster")return muster(q,dt);
    const l=q.lander;
    q.seaTime+=dt;
    if(!living(l) && !q.landed)return end(q,"shore");
    steer(q,q.escort,-38,dt,pace(q.escort,15.5,8));
    if(!coasting)steer(q,q.guard,-91,dt,7);
    const foe=q.defend && living(q.player)?q.player:q.guard;
    returnFire(q,q.escort,foe,dt);
    returnFire(q,l,q.guard,dt);
    returnFire(q,q.guard,living(l)?l:q.escort,dt);
    if(q.phase==="crossing"){
      steer(q,l,GROUND,dt,pace(l,16,9));
      if(Math.abs(l._navalStation.v-GROUND)<.08 && Math.abs(l.v)<.5){
        l.v=l.vx=l.vz=0;
        q.phase="ramp";q.t=0;
        C.landingCraft.ready(l);
        C.landingCraft.ramp(l,true,footing);
      }
      if(q.t>(q.war?130:48)+q.sail)return end(q,"shore");
    }else if(q.phase==="ramp"){
      men(q,dt);
      if(C.landingCraft.storm(l,{bed:footing,to:5.5-GROUND,off:a=>{
        // off the end of the ramp and into it, spreading out as he goes
        const n=q.team.indexOf(a),m=a._nv=manOf(n,n%3===1);
        where(q.r,a.pos);m.k="wade";m.s=2.4;m.u=(at.u>0?1:-1)*(3.6+(n>>1)*1.7+roll(n,2)*1.2);
        C.waterSplashAt?.(a.pos.x,C.citySeaHeightAt?.(a.pos.x,a.pos.z,g.elapsed)??seaY(),a.pos.z,.7);
      },done:cargo=>{
        if(q!==op || q.phase!=="unload")return;
        if(!cargo||!cargo.soldiers.length)return end(q,"shore");
        q.phase="land";q.t=0;q.support=1.5;q.landed=true;
        if(!q.war)note(q.defend?"Keep the beach clear.":"Hold the beach for nine seconds.");
      }})){q.phase="unload";q.t=0;}
      else if(q.t>6)return end(q,"shore");
    }else if(q.phase==="unload"){
      men(q,dt);
      if(q.t>24)return end(q,"shore");
    }else if(q.phase==="land")onLand(q,dt);
  }
  function step(dt) {
    if(g.state!=="playing" || g.mode!=="city"){
      trigger=false;queued=0;
      if(g.mode!=="city" || g.state==="menu"){shots.length=0;if(op)clear(op,true);else if(RETIRED.length)retire(0,true);}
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
    if(RETIRED.length)retire(dt);
  }
  // one round of a tank's gun, or anybody else's, that flies and hits (frontier/landings.js)
  function gun(from,target,dmg,attacker){return living(target)&&shoot(from,target,targetPoint(target),dmg,false,attacker);}
  C.navalLanding={course,offer,begin,war,gun,state:()=>op,result:()=>last,step};
  C.onUpdate(12.69,step);
})(window.CBZ,window.THREE);
