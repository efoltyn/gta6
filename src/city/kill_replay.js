// The replay of your death: the last seconds of you and of whoever did it, and
// the round carried through the actual damage event. No global "last
// shooter" and no second invocation of hit detection or blast damage.
(function(C,T){
  "use strict";
  if(!C||!T||C.killReplay)return;
  const V=()=>new T.Vector3(),vec=p=>V().copy(p);
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
  const sat=x=>Math.min(1,Math.max(0,x)),ease=x=>{x=sat(x);return x*x*(3-2*x);};
  let live=null,hud;
  /* THE LAST SECONDS, KEPT. Only a round had a replay: a car, a bear, a fist and a fall had none, and the round's began with two
     statues. You are kept for the last three seconds, and so is whoever has just hurt you and the fastest cars close by: where every
     part of them was, twenty-five times a second. Nothing is drawn, nothing is asked twice; at a death it is played back. */
  const HZ=25,KEEP=72,AFTER=2.5,watched=new Map();
  let clock=0,due=0,look=0,open=null,impact=null,aboard=null;
  const aircraft=()=>C.player._aircraft||C.cityCabinAircraft?.();
  const nodesOf=root=>{const L=[];root.traverse(o=>{if(o.isBone||o.isMesh&&!o.isInstancedMesh&&o.geometry)L.push(o);});return L;};
  // rigid: a car, a tank: where it is says where all of it is
  function watch(root,rigid,secs){
    if(!root?.traverse)return;
    let w=watched.get(root);
    if(!w){
      if(watched.size>=7&&root!==C.playerChar?.group&&root!==aboard)return;
      const nodes=rigid?[root]:nodesOf(root);if(!nodes.length)return;
      w={root,rigid:!!rigid,nodes,buf:new Float32Array(KEEP*16*nodes.length),at:new Float64Array(KEEP),n:0,until:0};
      watched.set(root,w);
    }
    w.until=Math.max(w.until,clock+(secs||1));
  }
  function keep(w){
    if(!w.rigid&&w.n%12===11){                       // (he has drawn a gun, put a coat on: the parts of him are others now)
      const L=nodesOf(w.root);
      if(L.length!==w.nodes.length){w.nodes=L;w.buf=new Float32Array(KEEP*16*L.length);w.n=0;}
    }
    const i=w.n%KEEP,N=w.nodes.length;
    // A rigid vehicle needs only its world transform, even on a large bomber.
    w.root.updateWorldMatrix(true,!w.rigid);
    for(let j=0;j<N;j++)w.buf.set(w.nodes[j].matrixWorld.elements,(i*N+j)*16);
    w.at[i]=clock;w.n++;
  }
  // what was kept of him, up to now, with room for what he does next
  function history(root,rigid){
    const w=watched.get(root),nodes=w?w.nodes:rigid?[root]:nodesOf(root),N=nodes.length,had=w?Math.min(w.n,KEEP):0;
    const cap=had+2+Math.ceil(AFTER*HZ),h={root,nodes,t0:clock,cap,n:had,buf:new Float32Array(cap*16*N),at:new Float32Array(cap)};
    for(let k=0;k<had;k++){
      const i=(w.n-had+k)%KEEP;
      h.buf.set(w.buf.subarray(i*N*16,(i+1)*N*16),k*N*16);h.at[k]=w.at[i]-clock;
    }
    more(h);
    return h;
  }
  const ZERO=new Float32Array(16);
  function more(h){
    if(h.n>=h.cap)return;
    const N=h.nodes.length,root=h.root;
    root.updateWorldMatrix(true,true);
    for(let j=0;j<N;j++){
      const o=h.nodes[j];
      let on=o===root||!!o.isBone;                   // (a gun let go, an arm shot off: it is not on him any more)
      if(!on){let p=o;while(p&&p!==root&&p.visible)p=p.parent;on=p===root;}
      h.buf.set(on?o.matrixWorld.elements:ZERO,(h.n*N+j)*16);
    }
    h.at[h.n++]=clock-h.t0;
  }
  function record(dt){
    if(C.game.mode!=="city"||C.game.state!=="playing"||!C.playerChar?.group){if(watched.size)watched.clear();open=impact=aboard=null;return;}
    // Only a crash in this simulation step owns the pre-breakup snapshot.
    // A surviving belly slide still carries the pilot until the actual exit.
    if(impact&&!(impact.craft.slide&&C.player._aircraft===impact.craft))impact=null;
    clock+=dt;
    if((due-=dt)>0)return;
    due=due<-1/HZ?0:due+1/HZ;
    if(open){
      if(clock-open.t0>AFTER)open=null;
      else for(const g of open.cast)if(g.hist&&!g.hist.ended)more(g.hist);
    }
    const P=C.player;
    if(P.dead){watched.clear();aboard=null;return;}              // (the next life starts from nothing)
    const plane=aircraft()?.group;
    if(aboard!==plane){
      if(aboard)watched.delete(aboard);
      aboard=plane;
    }
    // The walking rig is hidden and upright inside the plane. The pilot is a
    // separate, seated character below the airframe. Never film both bodies.
    if(P._aircraft)watched.delete(C.playerChar.group);
    else watch(C.playerChar.group,false,1);
    if(plane)watch(plane,true,1);
    if(P.driving&&P._vehicle?.group)watch(P._vehicle.group,true,1);
    if((look-=1/HZ)<=0){                             // the three nearest that come fast
      look=.2;
      if(!P.driving&&C.cityCars)for(let k=0,far=0;k<3;k++){
        let best=null,bd=30*30;
        for(const c of C.cityCars){
          if(!c.pos||!(Math.abs(c.v)>4)||c._deferred||!c.group)continue;
          const x=c.pos.x-P.pos.x,z=c.pos.z-P.pos.z,d=x*x+z*z;
          if(d<bd&&d>far){bd=d;best=c;}
        }
        if(!best)break;
        far=bd;watch(best.group,true,1);
      }
    }
    for(const w of watched.values()){if(w.until<clock||!w.root.parent&&w.root!==aboard)watched.delete(w.root);else keep(w);}
  }
  // The real projectile owns this bounded path. Keep the launch and decimate
  // alternate samples when full. No recording of the rest of the city.
  function sample(r,p,kind){
    if(!r.by?.pos||r.by.ghost||C.game.mode!=="city"||!valid(p))return;
    let a=r.replay;
    if(!a){
      const b=r.by;
      a=r.replay={kind,mun:r.mun||r.w?.mun,start:vec(b.pos),yaw:b.group?.rotation.y,
        turret:b.rig?.turret?.rotation.y,gun:b.rig?.gun?.rotation.x,
        xyz:new Float32Array(3*64),n:0,step:1,count:0};
    }
    if(a.count++%a.step)return;
    const q=a.xyz;
    if(a.n===q.length){
      for(let i=3;i<q.length/2;i+=3){q[i]=q[2*i];q[i+1]=q[2*i+1];q[i+2]=q[2*i+2];}
      a.n/=2;a.step*=2;
    }
    q[a.n++]=p.x;q[a.n++]=p.y;q[a.n++]=p.z;
  }
  // Snapshot the worn meshes before the death code removes gear or a limb.
  // Sharing the existing buffers also avoids cloning cyclic actor userData.
  function pose(root,at,yaw,skip,exterior){
    const group=new T.Group();
    root.updateWorldMatrix(true,true);
    const pivot=V().setFromMatrixPosition(root.matrixWorld);
    group.position.copy(at||pivot);
    if(Number.isFinite(yaw))group.rotation.y=yaw-root.rotation.y;
    const offset=new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z);
    function add(o){
      if(!o.visible&&o!==root&&o!==exterior?.pilot&&o!==exterior?.cabinShell||skip?.includes(o))return;      // (the root itself may be put away for a moment: far, or drawn with others)
      if(o.isMesh&&!o.isInstancedMesh&&o.geometry&&o.material){
        let m;
        if(o.isSkinnedMesh&&o.skeleton){             // (an animal is one skin over bones: the same skin, over bones that are only places)
          m=new T.SkinnedMesh(o.geometry,o.material);m.bindMode=o.bindMode;
          m._bones=o.skeleton.bones.map(b=>({of:b,matrixWorld:new T.Matrix4().copy(b.matrixWorld)}));
          m.bind(new T.Skeleton(m._bones,o.skeleton.boneInverses),o.bindMatrix);
          m.onBeforeRender=o.onBeforeRender;
        }else m=new T.Mesh(o.geometry._fleshOf||o.geometry,o.material);
        m.matrixAutoUpdate=false;m.matrix.multiplyMatrices(offset,o.matrixWorld);m.frustumCulled=false;
        m.renderOrder=o.renderOrder;m._posePart=o;group.add(m);
      }
      for(const child of o.children)add(child);
    }
    for(const child of root.children)add(child);
    if(root.isMesh&&root.geometry){
      const m=new T.Mesh(root.geometry,root.material);
      m.matrixAutoUpdate=false;m.matrix.multiplyMatrices(offset,root.matrixWorld);m._posePart=root;group.add(m);
    }
    return group;
  }
  // On the reliable hit event only. Ordinary NPCs already have a shared
  // network ID. The army runs on the host, so send the firing unit's recipe
  // instead. No meshes, player names, resources or executable URLs cross.
  const kinds=["Bullet","Shell","Missile","Rocket","Bomb"];
  const key=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,40}$/.test(s)&&!Object.hasOwn(Object.prototype,s)?s:undefined;
  const cm=x=>Math.round(x*100);
  const coords=p=>[cm(p.x),cm(p.y),cm(p.z)];
  const numbers=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(x=>Number.isSafeInteger(x)&&Math.abs(x)<=1e7);
  const point=a=>V().fromArray(a).multiplyScalar(.01);
  function pack(imp){
    const b=imp?.by,r=imp?.replay;
    if(!b?.group||!valid(b.pos)||b.ghost||b.hostActor||(!r&&!valid(imp.origin)))return;
    const i=kinds.indexOf(r?.kind||imp.shotKind||"Bullet");
    if(i<0)return;
    const q={k:i,w:key(imp.wkey||b.wid||b.weapon),p:coords(r?.start||b.pos),h:Math.round((r?.yaw??b.group.rotation.y)*1000)};
    if(b.nid>0)q.n=b.nid;
    else if((b.team==="red"||b.team==="blue")&&Number.isInteger(b.i)){
      q.a=b.team==="red"?1:2;q.i=b.i;q.c=key(imp.nation);
      if(b.vehicle){
        q.u=key(b.unitId);if(!q.u)return;
        const turn=r?.turret??b.rig?.turret?.rotation.y,gun=r?.gun??b.rig?.gun?.rotation.x;
        if(Number.isFinite(turn))q.r=[Math.round(turn*1000),Math.round((gun||0)*1000)];
      }
      else if(!q.w)return;
    }else return;
    if(valid(imp.at))q.t=coords(imp.at);
    if(!r)q.o=coords(imp.origin);
    else {
      if(!r.n||r.n>192||r.n%3)return;
      q.m=key(r.mun);
      // At most twelve evenly spaced points, including both ends. The
      // damage event supplies the exact final contact separately.
      q.v=[];
      const n=Math.min(12,r.n/3);
      for(let j=0;j<n;j++){
        const k=3*Math.round(j*(r.n/3-1)/Math.max(1,n-1));
        q.v.push(cm(r.xyz[k]),cm(r.xyz[k+1]),cm(r.xyz[k+2]));
      }
    }
    return q;
  }
  function unpack(m){
    const q=m.shot,net=C.net;
    if(!net?.guest()||m.id!==net.hostId||!q||!numbers(q.p,3)||!Number.isInteger(q.h)||Math.abs(q.h)>1e7||
       !Number.isInteger(q.k)||!kinds[q.k]||(q.t!=null&&!numbers(q.t,3)))return;
    const start=point(q.p),yaw=q.h*.001;
    let by;
    if(Number.isSafeInteger(q.n)&&q.n>0){
      by=C.netPuppetByNid?.(q.n);
      if(!by?.group||!valid(by.pos)||start.distanceTo(by.pos)>35)return;
    }else{
      if((q.a!==1&&q.a!==2)||!Number.isSafeInteger(q.i)||q.i<0||q.i>1e6)return;
      if(q.u!=null?(!key(q.u)||!C.unitKit?.has?.(q.u)):!key(q.w))return;
      by={pos:start,vehicle:!!q.u,unitId:q.u,armyUnit:true,kind:q.u?"vehicle":"soldier",
        _netRig:{i:q.i,side:q.a===1?"red":"blue",yaw,wid:key(q.w),nation:key(q.c),aim:numbers(q.r,2)?q.r:null}};
    }
    const hit={kind:"bullet",shotKind:kinds[q.k],wkey:key(q.w),start,yaw};
    if(q.t)hit.impact=point(q.t);
    if(q.v){
      const n=q.v.length;
      if(!(n>=3&&n<=36&&n%3===0&&numbers(q.v,n)))return;
      const xyz=new Float32Array(n);
      for(let j=0;j<n;j++)xyz[j]=q.v[j]*.01;
      if(start.distanceTo(V().fromArray(xyz))>65)return;
      hit.replay={xyz,n,start,yaw,kind:hit.shotKind,mun:key(q.m)};
    }else{
      if(!numbers(q.o,3))return;
      hit.origin=point(q.o);
      if(start.distanceTo(hit.origin)>65)return;
    }
    return {by,hit};
  }
  // Only a lethal hit builds a temporary rig, never for an ordinary shot,
  // a missed explosion, or a snapshot. Use only models already installed.
  function cast(by){
    const r=by._netRig;
    let group;
    if(by.vehicle){
      group=C.milModels?.build?.(by.unitId,{side:r.side,seed:r.i,nation:r.nation})?.group;
      const rig=group?.userData.rig;
      if(r.aim&&rig?.turret)rig.turret.rotation.y=r.aim[0]*.001;
      if(r.aim&&rig?.gun)rig.gun.rotation.x=r.aim[1]*.001;
    }else {
      // A guest may never load the host's battle simulation or its stage.
      const red=r.side==="red",variant=r.i*2+(red?0:1);
      let ch;
      try{ch=C.stage?.cast?.("soldier",{variant})?.userData?.charRig;}catch{}
      ch ||= C.makeCharacter?.({...C.heritageRoll?.(null,"cast|soldier|"+variant),torso:0x52563e,legs:0x444737,arms:0x52563e,collar:0x52563e,shoes:0x212121});
      if(!ch?.group)return;
      group=ch.group;
      const weapon=C.weaponById?.(r.wid)?.label;
      const kit=C.combatKit,nation=r.nation;
      if(kit?.wear&&kit.roleFor)try{
        kit.wear(ch,{nation,loadout:kit.roleFor({tier:"elite",wid:r.wid,i:r.i,nation}),
          mark:red?0xff5a3d:0x3fa8ff,seed:r.i*7+(red?1:2)});
      }catch{} // A missing loadout must not prevent the shot or respawn.
      if(weapon){
        group.position.copy(by.pos);group.rotation.y=r.yaw;
        C.actorAimAt?.({group,char:ch,pos:group.position,weapon,wid:r.wid,armed:true},C.player,0);
      }
    }
    if(!group)return;
    group.position.copy(by.pos);group.rotation.y=r.yaw;
    return group;
  }
  // Stage and unit builders can cache even unmarked parts. Never upload
  // their uncertain originals for a one-off pose. Own just a single copy
  // per unmarked buffer/material; maps and shared assets stay borrowed.
  function temporaryPose(a){
    const root=cast(a.by);
    if(!root)return null;
    const actor=pose(root),copies=a.owned=new Map();
    function own(o){
      if(!o||o._shared||!o.clone)return o;
      if(!copies.has(o))copies.set(o,o.clone());
      return copies.get(o);
    }
    for(const m of actor.children){
      if(m._posePart?.userData.keepAssets)continue;
      m.geometry=own(m.geometry);
      m.material=Array.isArray(m.material)?m.material.map(own):own(m.material);
    }
    return actor;
  }
  // somebody of the last seconds, as he can be played: a copy of him, and where every part of it was
  function player(root,rigid,skip,exterior){
    const g=pose(root,null,null,skip,exterior);
    if(!g.children.length)return null;
    const h=g.hist=history(root,rigid),col=new Map(h.nodes.map((o,i)=>[o,i]));
    g.home=vec(g.position);g.mid=vec(g.position);g.rigid=rigid;g.cur=0;
    const back=rigid&&new T.Matrix4().copy(root.matrixWorld).invert();
    for(const m of g.children){
      if(rigid)m._rel=new T.Matrix4().multiplyMatrices(back,m._posePart.matrixWorld);
      else m._col=col.has(m._posePart)?col.get(m._posePart):-1;
      if(m._bones)for(const b of m._bones)b.col=col.has(b.of)?col.get(b.of):-1;
    }
    return g;
  }
  function airPose(craft,point,quiet){
    if(!craft?.group||!C.playerChar||C.game.mode!=="city")return null;
    const root=craft.group,jet=player(root,true,[C.playerChar.group],root.userData);
    if(!jet)return null;
    // The root may not have been drawn at its final physics position yet.
    // Contact at a nose or wing is separate from the centre of the aircraft.
    const d=craft.sourceRec?.aircraftDims||craft.aircraftDims||root.userData.aircraftDims;
    const span=Math.max(d?.span||0,d?.length||0,craft.kind==="heli"?9:11);
    const crash=!!point;
    if(crash&&valid(craft.pos)&&craft===C.player._aircraft){
      const B=jet.hist.buf,i=(jet.hist.n-1)*16;
      B[i+12]=craft.pos.x;B[i+13]=craft.pos.y;B[i+14]=craft.pos.z;
    }
    jet.hist.ended=crash;
    return {craft,jet,span,crash,quiet,point:point&&vec(point),pilot:craft===C.player._aircraft};
  }
  // The strike can detach every visible mesh before damage even runs.
  // Never let an optional replay interrupt the crash simulation.
  function airImpact(craft,point,quiet){
    if(!craft||craft!==aircraft())return;
    try{impact=airPose(craft,point,quiet);}
    catch(e){impact=null;console.warn("[aircraft replay]",e);}
  }
  const M=new T.Matrix4();
  function put(g,t){                                  // him, t seconds after it (before it: less than nothing)
    const h=g.hist;if(!h)return;
    let i=Math.min(g.cur,h.n-1);
    while(i<h.n-1&&h.at[i+1]<=t)i++;while(i>0&&h.at[i]>t)i--;
    g.cur=i;
    const j=Math.min(h.n-1,i+1),k=j>i?sat((t-h.at[i])/(h.at[j]-h.at[i])):0,N=h.nodes.length,B=h.buf,H=g.home;
    const mix=(out,c)=>{const e=out.elements,a=(i*N+c)*16,b=(j*N+c)*16;for(let q=0;q<16;q++)e[q]=B[a+q]+(B[b+q]-B[a+q])*k;return e;};
    let x=0,y=0,z=0,n=0;
    if(g.rigid){const e=mix(M,0);g.mid.set(e[12],e[13]+.8,e[14]);}
    for(const m of g.children){
      if(g.rigid)m.matrix.multiplyMatrices(M,m._rel);
      else{
        if(m._col<0)continue;
        const e=mix(m.matrix,m._col);
        if(e[15]>.5){x+=e[12];y+=e[13];z+=e[14];n++;}
        if(m._bones)for(const b of m._bones)if(b.col>=0)mix(b.matrixWorld,b.col);
      }
      const e=m.matrix.elements;e[12]-=H.x;e[13]-=H.y;e[14]-=H.z;
      m.matrixWorldNeedsUpdate=true;
    }
    if(n)g.mid.set(x/n,y/n,z/n);
  }
  /* WHAT THERE IS TO PLAY OF THIS DEATH: you always; whoever did it, if it was somebody who stands in the world; what he sat in;
     the way of his round, if there was one. Never a guess: a killer nobody can point at is not in it. */
  function capture(by,hit,head){
    if(!C.playerChar?.group||!C.camera||C.game.mode!=="city")return null;
    const P=C.player,who=by&&(by.group||by._netRig)&&valid(by.pos)&&!by.ghost&&!by._gone&&!by._parked&&by!==P&&by!==C.city?.playerActor?by:null;
    const path=who&&hit?.replay,origin=who&&hit?.origin,shot=!!path||valid(origin);
    const points=[],lengths=[];
    let total=0;
    function push(p){
      const d=points.length?p.distanceTo(points[points.length-1]):0;
      if(points.length&&d<.001)return;
      total+=d;points.push(p);lengths.push(total);
    }
    const focus=vec(P.pos);
    focus.y+=(P.crouch ? .78:1.08)*(C.playerChar.stature||1);
    if(shot){
      if(path)for(let j=0;j<path.n;j+=3)push(V().fromArray(path.xyz,j));
      else push(vec(origin));
      const at=hit.point||hit.impact;
      if(valid(at)){
        push(vec(at));
        if(!path && hit.kind==="bullet")focus.copy(at);
      }
      else if(!path)push(vec(focus).addScaledVector(up,head ? .5:0));
      else return null;
      if(!(total>.7&&total<50000))return null;
    }
    const ride=[hit?.car,who?.inCar,who?._occCar].find(c=>c?.group?.parent&&valid(c.pos)&&c!==P._vehicle);
    const mine=P.driving&&P._vehicle?.group?.parent?P._vehicle:null;
    let actor=null;
    // (who sits at the wheel is in the car, and the car is what comes)
    const seated=ride&&!shot&&(who?.inCar||who?._occCar||ride.npcDriver===who);
    if(who&&!who._netRig&&!seated){
      if(path){actor=pose(who.group,path.start||who.pos,path.yaw);actor.mid=vec(actor.position);actor.mid.y+=1;}
      else actor=player(who.group,!!who.vehicle);
      if(!actor?.children.length)actor=null;
      if(shot&&!actor)return null;
    }
    const air=impact||airPose(aircraft());
    if(air?.crash&&air.craft.slide){
      // A belly landing can slide on for several seconds before the fatal hit.
      air.jet.hist=history(air.craft.group,true);
      air.jet.hist.ended=true;
      air.point.copy(air.craft.pos);
    }
    const body=player(C.playerChar.group);
    if(!body)return null;
    const skip=[seated?null:who?.group,C.playerChar.group],car=ride&&player(ride.group,true,skip),own=mine&&player(mine.group,true,skip);
    const cast=[actor,car,body,own,air?.jet].filter(Boolean);
    const boom=air?.crash?(air.quiet?null:air.point):!shot&&valid(hit?.boom)?vec(hit.boom):null;
    open={t0:clock,cast};
    return {by:who,actor,body,car,cast,air,rides:[ride,mine].filter(Boolean),focus,points,lengths,total,shot,boom,path:!!path,
      had:-(air?.jet||body).hist.at[0],kind:path?.kind||hit?.shotKind||(shot?"Bullet":"Scene"),
      mun:path?.mun,vehicle:!!who?.vehicle,blast:hit?.kind==="blast",weapon:hit?.wkey||who?.weapon||who?.wid};
  }
  // A pooled missile, shell or grenade uses its in-game model. The bright
  // tip and short afterglow keep even a rifle round visible on a phone.
  let ball,hot,glow,tail,amber;
  function light(color,opacity){
    if(!ball)ball=new T.SphereGeometry(1,10,6);
    return new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,toneMapped:false});
  }
  /* THE WAY IT CAME: a line from his muzzle to you that grows with the round and stays. It is so many points wide on the
     screen, near and far (a line of a metre's thousandth is not there at a hundred metres); what a wall covers of it is faint. */
  const WAYS=[[2.6,0xffe6ad,.95,true],[9,0xff7a2a,.3,true],[2,0xffa24d,.3,false]];
  let wayMats;
  function makeWay(a){
    const step=Math.max(a.total/40,.4);
    a.way=[vec(a.points[0])];a.wayAt=[0];
    for(let i=1;i<a.points.length;i++){
      const from=a.lengths[i-1],d=a.lengths[i]-from,n=Math.max(1,Math.ceil(d/step));
      for(let k=1;k<=n;k++){a.way.push(V().lerpVectors(a.points[i-1],a.points[i],k/n));a.wayAt.push(from+d*k/n);}
    }
    wayMats ||=WAYS.map(([,color,opacity,depthTest])=>new T.MeshBasicMaterial({color,opacity,transparent:true,depthTest,depthWrite:false,side:T.DoubleSide,toneMapped:false}));
    const n=a.way.length+1,index=[];
    for(let i=0;i<n-1;i++){const k=2*i;index.push(k,k+1,k+2,k+1,k+3,k+2);}
    a.lines=wayMats.map((mat,i)=>{
      const g=new T.BufferGeometry();
      g.setAttribute("position",new T.BufferAttribute(new Float32Array(n*6),3).setUsage(T.DynamicDrawUsage));g.setIndex(index);
      const m=new T.Mesh(g,mat);m.frustumCulled=false;m.renderOrder=60-i;a.root.add(m);
      return m;
    });
  }
  const q0=V(),q1=V(),fwd=V();
  function drawWay(a,traveled,pos){
    const cam=C.camera,e=cam.position,n=a.way.length;
    let k=1;while(k<n&&a.wayAt[k]<traveled)k++;
    cam.getWorldDirection(fwd);
    const point=2*Math.tan(cam.fov*Math.PI/360)/(window.innerHeight||800);
    for(let i=0;i<=k;i++){
      const p=i<k?a.way[i]:pos,l=i?(i-1<k?a.way[i-1]:p):p,r=i?p:(k>1?a.way[1]:pos);
      q0.subVectors(r,l);q1.subVectors(p,e);
      const wide=Math.max(.05,q1.dot(fwd))*point*.5;
      q0.cross(q1);if(q0.lengthSq()<1e-9)q0.copy(up);q0.normalize();
      for(let j=0;j<3;j++){
        const w=Math.max(.005,WAYS[j][0]*wide),at=a.lines[j].geometry.attributes.position;
        at.setXYZ(2*i,p.x+q0.x*w,p.y+q0.y*w,p.z+q0.z*w);at.setXYZ(2*i+1,p.x-q0.x*w,p.y-q0.y*w,p.z-q0.z*w);
      }
    }
    for(const m of a.lines){m.visible=traveled>0;m.geometry.setDrawRange(0,k*6);m.geometry.attributes.position.needsUpdate=true;}
  }
  function makeUI(){
    const el=(tag,id,on)=>{const e=document.createElement(tag);if(id)e.id=id;(on||document.body).appendChild(e);return e;};
    const panel=el("div","killReplay"),info=el("div","",panel),line=el("b","",info),meters=el("span","",info),skip=el("button","",panel);
    skip.type="button";skip.textContent=C.touchMode?"Skip":"Skip [Space]";skip.addEventListener("click",()=>jump());
    const him=el("div");him.className="kr-tag";const me=el("div");me.className="kr-tag kr-me";me.textContent="YOU";
    return {panel,line,meters,him,me};
  }
  // whose head that is, on the screen: a name over him, at the rim of the picture when he is outside it
  function tag(e,p,on,rim){
    if(on){
      v.copy(p).project(C.camera);
      const W=window.innerWidth||800,H=window.innerHeight||400,behind=v.z>1;
      let x=(behind?-v.x:v.x)*.5+.5,y=(behind?1:-v.y*.5+.5);
      if(behind||x<.02||x>.98||y<.1||y>.9){on=rim;y=Math.min(.6,Math.max(.2,y));}
      if(on){if(e.style.display!=="block")e.style.display="block";const w=(e.offsetWidth*.5+8)/W;x=Math.min(1-w,Math.max(w,x));y=Math.max(y,(live.low+30)/H);}
      if(on)e.style.transform=`translate(${(x*W).toFixed(1)}px,${(y*H).toFixed(1)}px) translate(-50%,-100%)`;
    }
    const d=on?"block":"none";if(e.style.display!==d)e.style.display=d;
  }
  // Hide only during the renderer's traversal. Nothing in gameplay sees a
  // missing mesh, and the original transform is never rewound in multiplayer.
  // (Hidden from the frame's own turn on: people and cars are gathered into
  // shared draws before the renderer walks the scene.)
  function mask(a){
    const scene=C.scene,pre=scene.onBeforeRender,post=scene.onAfterRender;
    const all=[a.by?.group,C.playerChar.group,...a.rides.map(c=>c.group)].filter(Boolean);
    let was=null;
    // The live wreck belongs to the running world. Hide only this flight's
    // wreck, and only before contact. The airbreak system can add pieces later.
    const hidden=[];
    function maskPlane(){
      if(!a.air?.jet.visible)return;
      const root=a.air.craft.group,site=C.airBreak?.site?.(root);
      function hideOne(o){if(o?.visible){hidden.push(o);o.visible=false;}}
      hideOne(root);hideOne(site?.group);
      if(site)for(const p of site.pieces)hideOne(p.g);
    }
    for(const c of a.rides){C.carInstances?.release?.(c);c._proxyRetry=1e12;}
    function away(){if(!was){was=all.map(o=>o.visible);for(const o of all)o.visible=false;maskPlane();}}
    function show(){if(was){all.forEach((o,i)=>{o.visible=was[i];});for(const o of hidden)o.visible=true;hidden.length=0;was=null;}}
    function hide(...args){pre?.apply(this,args);if(args[2]===C.camera&&!a.off)away();}
    function after(...args){if(args[2]===C.camera)show();post?.apply(this,args);}
    scene.onBeforeRender=hide;scene.onAfterRender=after;
    a.away=away;a.show=show;
    a.restore=()=>{show();for(const c of a.rides)c._proxyRetry=0;if(scene.onBeforeRender===hide)scene.onBeforeRender=pre;if(scene.onAfterRender===after)scene.onAfterRender=post;};
  }
  // text: { name, how } of whoever did it (city/death.js whoDidIt)
  function begin(a,text){
    if(!a||!C.scene||!C.player.dead)return false;
    stop();live=a;
    try{
      if(!a.shot&&a.had<(a.air?.crash ? .04 : .5)){stop();return false;}     // (nothing was kept of it, and there is no round to follow)
      a.text=text||{};
      a.root=new T.Group();a.root.name="Fatal shot replay";
      if(a.shot&&a.by._netRig){
        a.actor=temporaryPose(a);
        if(a.actor){a.actor.mid=vec(a.actor.position);a.actor.mid.y+=1;}
      }
      if(a.shot&&!a.actor?.children.length){stop();return false;}
      for(const g of [a.actor,...a.cast])if(g&&g.parent!==a.root)a.root.add(g);
      hot ||=light(0xfff4c3,1);glow ||=light(0xff923b,.58);
      a.flash=new T.Mesh(ball,hot);a.aura=new T.Mesh(ball,glow);a.flash.add(a.aura);a.aura.scale.setScalar(2.2);
      a.root.add(a.flash);
      if(a.shot){
        a.round=new T.Group();a.root.add(a.round);
        const shape=C.munitions?.shapeOf?.(a.mun)||({Missile:"atgm",Shell:"shell",Rocket:"pg7"})[a.kind];
        if(shape)a.model=C.munitions?.acquire?.(shape);
        if(a.model)a.round.add(a.model);
        if(a.kind==="Bullet"){
          // Short, depth-tested, tapered wake. No ribbon lingering behind
          // the shooter, through cover or over the victim after contact.
          tail ||= new T.ConeGeometry(.009,1,8).rotateX(-Math.PI/2).translate(0,0,-.5);
          amber ||= light(0xffb95b,.48);
          a.tip=new T.Mesh(ball,hot);a.tip.scale.set(.008,.008,.021);a.tip.position.z=-.021;
          a.wake=new T.Mesh(tail,amber);
        }else{
          const sz=a.model ? .056:.026;
          a.tip=new T.Mesh(ball,hot);a.tip.scale.set(sz,sz,sz*2.6);
          a.wake=new T.Mesh(ball,glow);a.wake.scale.set(sz*.82,sz*.82,a.model ? .68:.3);a.wake.position.z=-a.wake.scale.z;
          makeWay(a);
        }
        a.round.add(a.tip,a.wake);
        a.rest=vec(a.actor.position);
        // his last second (at a good half of its speed), a breath, the round, slowly, and you
        a.lead=a.path?0:Math.min(1.3,a.had);
        a.launch=a.lead>.3?a.lead/.55+.4:1.6;
        a.flight=2.2+Math.min(3.6,Math.log1p(a.total/20));
      }else{
        // the last two and a half seconds, slower and slower up to it
        a.lead=Math.min(2.6,a.had);
        a.launch=Math.max(0,a.lead-.6)/.75+Math.min(.6,a.lead)/.28;
        a.flight=0;
        if(a.air)stageFlight(a);else stage(a);
      }
      C.scene.add(a.root);
      mask(a);
      hud ||=makeUI();
      hud.line.textContent=a.text.name||"";hud.meters.textContent=a.text.how||"";hud.him.textContent=a.text.name||"";
      rewind(a);
      return true;
    }catch(e){stop();console.warn("[kill replay]",e);return false;}
  }
  function rewind(a){
    a.t=0;a.left=a.total;a.fired=a.landed=a.held=a.off=false;a.wide=null;a.eye=null;
    if(a.air){a.air.jet.visible=true;a.body.visible=!a.air.pilot;}
    a.root.visible=true;hud.panel.style.display="flex";
    a.low=(hud.panel.offsetTop||0)+(hud.panel.offsetHeight||0);      // (no name goes under it)
  }
  // from the start again, as often as he likes
  function again(){if(!live)return false;rewind(live);return true;}
  // straight to the last picture
  function jump(){if(live&&!live.held)live.t=Math.max(live.t,live.launch+live.flight+HOLD);}
  // off: the world as it goes on (city/death.js follows the man who did it)
  function show(on){
    const a=live;if(!a)return;
    a.off=!on;a.root.visible=on;
    if(!on){a.show();for(const e of [hud.panel,hud.him,hud.me])e.style.display="none";}
  }
  function stop(){
    if(!live)return;
    const a=live;live=null;
    a.restore?.();a.root?.removeFromParent();
    if(a.owned){
      for(const resource of a.owned.values())resource.dispose();
      a.owned.clear();
    }
    for(const m of a.lines||[])m.geometry.dispose();
    for(const g of a.cast)for(const m of g.children)if(m._bones)m.skeleton.dispose();
    if(a.model)C.munitions?.release?.(a.model);
    if(hud)for(const e of [hud.panel,hud.him,hud.me])e.style.display="none";
  }
  function along(a,d,out){
    let i=1;
    while(i<a.lengths.length-1&&d>a.lengths[i])i++;
    return out.lerpVectors(a.points[i-1],a.points[i],sat((d-a.lengths[i-1])/(a.lengths[i]-a.lengths[i-1])));
  }
  const HOLD=1.5,up=new T.Vector3(0,1,0),axis=V(),side=V(),target=V(),eye=V(),v=V(),f=V(),e2=V(),t2=V();
  const clear=(from,to)=>{const d=from.distanceTo(to);return C.camClearDist?Math.min(1,C.camClearDist(from.x,from.y,from.z,to.x,to.y,to.z,.17)/Math.max(.01,d)):1;};
  function near(from,to){const k=clear(from,to);if(k<1)to.lerpVectors(from,to,Math.max(.18/Math.max(.2,from.distanceTo(to)),k));return to;}
  // is he to be seen from there? (a thin wall lets the lens through, but nobody sees through it)
  const ray=new T.Raycaster(),way=V();
  function sees(eye,p){
    if(clear(p,eye)<.97)return false;
    const L=C.losBlockers,d=way.subVectors(p,eye).length();
    if(!L?.length||!C.losRaycast)return true;
    ray.set(eye,way.divideScalar(d));ray.far=d-.25;
    return !C.losRaycast(ray,L).some(h=>h.distance>.1);
  }
  /* THE LAST PICTURE OF A SHOT, which stays: him, you and the line between you. From the side when you stood close, over your
     shoulder to him, or over his to you: the first of these from which both of you are really to be seen. */
  function wide(a){
    const S=a.points[0],E=a.points[a.points.length-1],w={eye:V(),target:V()};
    axis.subVectors(E,S);axis.y=0;const D=axis.length();
    if(D<.5)axis.set(0,0,1);else axis.divideScalar(D);
    side.crossVectors(up,axis);
    const cam=C.camera,half=Math.tan(cam.fov*Math.PI/360)*Math.min(1.9,cam.aspect),off=(D*.5+1.6)/half+.6,slim=cam.aspect<1;
    if(off<34&&!a.blast)for(const s of [1,-1]){
      w.target.lerpVectors(S,E,.5);
      w.eye.copy(w.target).addScaledVector(side,s*off);w.eye.y=Math.max(S.y,E.y)+.5+D*.12;w.target.y-=.25;
      if(sees(w.eye,E)&&sees(w.eye,S))return w;
    }
    const between=()=>{
      v.subVectors(E,w.eye).normalize();f.subVectors(S,w.eye).normalize();
      w.target.copy(w.eye).add(v.add(f).normalize().multiplyScalar(6));
      return w;
    };
    const big=a.vehicle?3:1;
    for(const [P,k,back,out,high] of [[E,1,slim?4.2:3.5,slim?1.05:1.35,1.1],[S,-1,(slim?4:3.2)*big,(slim?1:1.25)*big,.75*big*big]])for(const s of [1,-1]){
      if(P===E&&a.blast)continue;
      w.eye.copy(P).addScaledVector(axis,k*back).addScaledVector(side,out*s);w.eye.y+=high;
      if(sees(w.eye,S)&&sees(w.eye,E))return between();
    }
    // (nobody sees both: then him, and the way it went; of a blast, you)
    const P=a.blast?E:S,k=a.blast?1:-1;
    let best=-1;
    for(const s of [1,-1]){
      e2.copy(P).addScaledVector(axis,k*3.5*big).addScaledVector(side,1.35*s*big);e2.y+=big;
      const c=clear(P,e2);if(c>best){best=c;w.eye.copy(e2);}
    }
    near(P,w.eye);
    return between();
  }
  // where to stand for a car, a bear, a fall: beside it, where nothing is in the way
  function stageFlight(a){
    const j=a.air.jet;
    put(j,0);a.at=vec(j.mid);
    put(j,-a.lead);v.subVectors(j.mid,a.at);v.y=0;
    if(v.lengthSq()<.1)v.set(-Math.sin(a.air.craft.heading||0),0,-Math.cos(a.air.craft.heading||0));
    const angle=Math.atan2(v.x,v.z);
    // A high rear quarter view leaves room for both wings and a vertical dive.
    let best=-1;
    a.spot=V();
    for(const h of [.82,-.82,.32,-.32,1.45,-1.45,2.4,-2.4]){
      e2.set(Math.sin(angle+h),.52,Math.cos(angle+h)).normalize();
      const k=clear(a.at,f.copy(a.at).addScaledVector(e2,flightDistance(a)));
      if(k>best){best=k;a.spot.copy(e2);if(k>.99)break;}
    }
  }
  function flightDistance(a){
    const cam=C.camera,half=Math.atan(Math.tan(cam.fov*Math.PI/360)*Math.min(1,cam.aspect));
    return .61*a.air.span/Math.max(.1,Math.sin(half));
  }
  function flightLens(a,after){
    const out=a.air.crash?ease(after/1.5):0;
    target.copy(a.air.jet.mid);
    if(out&&a.body.visible)target.lerp(a.body.mid,out);
    const d=flightDistance(a);
    eye.copy(target).addScaledVector(a.spot,d+(Math.min(d,7)-d)*out);
    near(target,eye);
  }
  function stage(a){
    const K=a.car||a.actor,b=V();
    put(a.body,0);b.copy(a.body.mid);
    if(K){put(K,-a.lead);v.subVectors(K.mid,b);}else{put(a.body,-a.lead);v.subVectors(a.body.mid,b);}
    v.y=0;if(v.lengthSq()<.2)v.set(Math.sin(C.playerChar.group.rotation.y),0,Math.cos(C.playerChar.group.rotation.y));
    v.normalize();
    put(a.body,-a.lead);
    const R=Math.min(11,5.6+.25*Math.abs(a.body.mid.y-b.y)+(a.boom?Math.min(4,.4*a.boom.distanceTo(b)):0));
    let best=-1;
    a.spot=V();a.at=b;
    for(const deg of [80,-80,55,-55,110,-110,145,-145,25,-25,180]){
      const h=Math.atan2(v.x,v.z)+deg*Math.PI/180;
      e2.set(b.x+Math.sin(h)*R,b.y+.75,b.z+Math.cos(h)*R);
      const k=clear(b,e2)-(sees(e2,b)?0:.5);
      if(k>best+.02){best=k;a.spot.copy(e2);if(k>.98)break;}
    }
    near(b,a.spot);
  }
  function sceneLens(a,after){
    const B=a.body.mid,K=(a.car||a.actor)?.mid,gone=Math.hypot(B.x-a.at.x,B.z-a.at.z),go=ease((gone-9)/14);
    // (in a car, or running: the lens goes with him, and arrives with him)
    eye.copy(a.spot);eye.x+=(B.x-a.at.x)*go;eye.z+=(B.z-a.at.z)*go;eye.y+=(B.y-a.at.y)*go;
    target.copy(B);
    if(K){const d=K.distanceTo(B);target.lerp(K,.4*(1-ease((d-7)/16)));}
    const h=after*.05;v.subVectors(eye,target);
    const far=v.length();if(far>5.2)v.multiplyScalar(1+(5.2/far-1)*ease(after/1.6)*(a.car?.4:1));      // (and closer, to the last picture)
    eye.y=target.y+v.y;
    eye.set(target.x+v.x*Math.cos(h)-v.z*Math.sin(h),eye.y,target.z+v.x*Math.sin(h)+v.z*Math.cos(h));
    near(target,eye);
  }
  function shotLens(a,since,u,after,pos){
    const end=a.points[a.points.length-1],k=a.vehicle?1:0,depart=ease(since/.5),arrive=ease(1-a.left/Math.min(10,a.total*.43)),late=Math.min(1,after);
    // Ease off the shooter's shoulder into a trailing lens, then drift
    // sideways at the hit so the victim stays visible past the projectile.
    const follow=a.model?2.95:1.36,blastOffset=a.blast?Math.min(26,end.distanceTo(a.focus)):0;
    const reach=(1-depart)*(k?8:2.7)+depart*follow+arrive*(1.1+blastOffset*.45);
    const flank=(1-depart)*(k?5.6:1.55)+depart*(a.model ? .94:.38)+arrive*(1.35+late*1.25);
    eye.copy(pos).addScaledVector(axis,-reach).addScaledVector(side,flank);
    eye.y+=.18+.22*(1-depart)+k*(1-depart)*1.9+arrive*(.8+.6*blastOffset);
    target.copy(pos).addScaledVector(axis,.55*depart-.6*(1-depart)-2.6*k*(1-depart));
    if(!k)target.lerp(t2.copy(a.actor.mid).setY(target.y),.6*(1-depart));      // (he may still be walking up to it)
    target.lerp(a.focus,arrive*.85);
    if(after>0&&a.body.mid.distanceTo(a.focus)<25){
      v.subVectors(a.body.mid,a.focus).multiplyScalar(ease(after/.13));
      target.add(v);eye.addScaledVector(v,.85);
    }
    // Pull back from the muzzle on a portrait screen so the shooter and
    // barrel fit beside each other before the lens follows the round.
    const narrow=Math.max(0,Math.min(1.7,1/C.camera.aspect-1));
    if(narrow>0)eye.lerpVectors(target,eye,1+narrow*((1-depart)*.95+.31*arrive));
    near(target,eye);
    const out=ease((after-1)/1.5);
    if(out>0){
      a.wide ||=wide(a);
      const sway=Math.sin((after-1)*.35)*.22;
      e2.copy(a.wide.eye).addScaledVector(side,sway);
      eye.lerp(e2,out);target.lerp(a.wide.target,out);
    }
  }
  function frame(a,dt){
    a.t+=dt;
    const since=a.t-a.launch,u=a.shot?sat(since/a.flight):since>=0?1:0,after=Math.max(0,since-a.flight);
    if(after>=HOLD&&!a.held){a.held=true;a.low=0;hud.panel.style.display="none";}
    // the clock of what was kept: before it, held while the round flies, and on, slowly, then as it was
    let t;
    if(after>0)t=after<2.25?after*.4:.9+(after-2.25);
    else if(since>=0)t=0;
    else if(a.shot)t=Math.min(0,-a.lead+a.t*.55);
    else{const slow=Math.min(.6,a.lead)/.28,left=a.launch-a.t;t=left>slow?-(.6+(left-slow)*.75):-left*.28;}
    for(const g of a.cast)put(g,t);
    if(a.air){
      a.air.jet.visible=!a.air.crash||after===0;
      // The first body sample is still the upright release marker. Wait for
      // the physics frames after separation before showing the pilot.
      a.body.visible=!a.air.pilot||a.air.crash&&t>=.12&&a.body.hist.n>1;
    }
    let traveled=0;
    const pos=a.shot?a.round.position:null;
    if(a.shot){
      const end=a.points[a.points.length-1],k=a.vehicle?1:0;
      traveled=a.total*ease(u);
      a.left=Math.max(0,a.total-traveled);
      along(a,traveled,pos);
      const ahead=Math.min(7,a.total*.1);
      along(a,traveled+ahead,f);along(a,traveled-ahead,v);
      axis.subVectors(f,v).normalize();
      side.crossVectors(up,axis);
      if(side.lengthSq()<1e-5)side.set(1,0,0);else side.normalize();
      a.round.visible=since>=0&&u<1;
      if(a.kind==="Bullet")a.wake.scale.z=Math.min(.55,traveled,a.left+.015);
      a.round.lookAt(v.copy(pos).add(axis));
      if(since>=0&&!a.fired){
        a.fired=true;
        if(a.kind==="Bullet"&&C.gunVoice)C.gunVoice(a.weapon||"sidearm",3);
        else C.sfx?.(a.vehicle?"explosion":"report",{volume:.42,ghost:true});
      }
      const recoil=ease(since/.065)*(1-ease((since-.065)/.32));
      a.actor.position.copy(a.rest).addScaledVector(axis,-recoil*(k ? .14:.07));
      const bullet=a.kind==="Bullet", flashTime=bullet ? .085:.16;
      a.flash.visible=(since>=0&&since<flashTime)||(!bullet&&u===1&&after<.19);
      if(a.flash.visible){
        a.flash.position.copy(u===1?end:a.points[0]);
        const r=u===1 ? (a.blast?1.6:.11)*(1-ease(after/.19))
          : (bullet ? .074:k ? .67:.17)*(1-ease(since/flashTime));
        a.flash.scale.setScalar(Math.max(.001,r));
      }
    }else{
      a.left=0;
      a.flash.visible=!!a.boom&&since>=0&&since<.5;
      if(a.flash.visible){a.flash.position.copy(a.boom);a.flash.scale.setScalar(.3+2.6*ease(since/.12)*(1-ease((since-.12)/.38)));}
    }
    if(u===1&&!a.landed&&since>=0){a.landed=true;if(a.blast||a.boom)C.sfx?.("explosion",{volume:.66,ghost:true});}
    if(a.shot)shotLens(a,since,u,after,pos);else if(a.air)flightLens(a,after);else sceneLens(a,after);
    const cam=C.camera;cam.position.copy(eye);cam.lookAt(target);cam.updateMatrixWorld();
    if(a.lines)drawWay(a,traveled,pos);
    // who is who
    const K=a.actor||a.car;
    if(K){t2.copy(K.mid);t2.y+=a.vehicle||K.rigid?1.9:1.25;}
    tag(hud.him,t2,!!K&&!!a.text.name&&(since<.4||after>.6),a.held);
    t2.copy(a.air?.jet.visible?a.air.jet.mid:a.body.mid);t2.y+=.75;
    tag(hud.me,t2,a.shot?a.held||since>.4&&a.left>4:!!K&&since<0,false);
    a.away();
  }
  C.onAlways(53.71,record);
  C.onAlways(-99.5,()=>{live?.show?.();});             // (a frame nobody drew: they are back before anything asks for them)
  C.onUpdate(-1000,()=>{live?.show?.();});
  C.onAlways(53.72,dt=>{
    if(!live)return;
    if(C.game.mode!=="city"||!C.player.dead||!["playing","paused"].includes(C.game.state)){stop();return;}
    if(live.off)return;
    try{frame(live,C.game.state==="paused"?0:Math.min(.1,dt));}
    catch(e){stop();console.warn("[kill replay]",e);}
  });
  window.addEventListener("keydown",e=>{
    if(!live||live.held||live.off||!(e.code==="Space"||e.key===" "||e.key==="Enter"))return;
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)jump();
  },true);
  C.killReplay={sample,pack,unpack,capture,begin,stop,again,skip:jump,show,watch,airImpact,active:()=>!!live,
    running:()=>!!live&&!live.held&&!live.off,held:()=>!!live&&live.held,
    state:()=>live&&({kind:live.kind,total:live.total,left:live.left,n:live.points.length,t:live.t,held:!!live.held,lead:live.lead,position:vec(live.shot?live.round.position:live.air?.jet.visible?live.air.jet.mid:live.body.mid)})};
})(window.CBZ,window.THREE);
