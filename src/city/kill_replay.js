// Replay only a shot carried through the actual damage event. No global
// "last shooter" and no second invocation of hit detection or blast damage.
(function(C,T){
  "use strict";
  if(!C||!T||C.killReplay)return;
  const V=()=>new T.Vector3(),vec=p=>V().copy(p);
  const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z);
  const sat=x=>Math.min(1,Math.max(0,x)),ease=x=>{x=sat(x);return x*x*(3-2*x);};
  let live=null,hud;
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
  function pose(root,at,yaw){
    const group=new T.Group();
    root.updateWorldMatrix(true,true);
    const pivot=V().setFromMatrixPosition(root.matrixWorld);
    group.position.copy(at||pivot);
    if(Number.isFinite(yaw))group.rotation.y=yaw-root.rotation.y;
    const offset=new T.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z);
    function add(o){
      if(!o.visible)return;
      if(o.isMesh&&!o.isInstancedMesh&&o.geometry&&o.material){
        const m=new T.Mesh(o.geometry._fleshOf||o.geometry,o.material);
        m.matrixAutoUpdate=false;m.matrix.multiplyMatrices(offset,o.matrixWorld);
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
  function capture(by,hit,head){
    if((!by?.group&&!by?._netRig)||!valid(by.pos)||by.ghost||by._gone||by._parked||by===C.player||by===C.city?.playerActor||
       !C.playerChar?.group||!C.camera||C.game.mode!=="city")return null;
    const path=hit?.replay,origin=hit?.origin;
    if(!path&&!valid(origin))return null;
    const points=[],lengths=[];
    let total=0;
    function push(p){
      const d=points.length?p.distanceTo(points[points.length-1]):0;
      if(points.length&&d<.001)return;
      total+=d;points.push(p);lengths.push(total);
    }
    if(path)for(let j=0;j<path.n;j+=3)push(V().fromArray(path.xyz,j));
    else push(vec(origin));
    const victim=vec(C.player.pos),focus=vec(victim);
    focus.y+=(C.player.crouch ? .78:1.08)*(C.playerChar.stature||1);
    const at=hit.point||hit.impact;
    if(valid(at))push(vec(at));
    else if(!path)push(vec(focus).addScaledVector(up,head ? .5:0));
    else return null;
    if(!(total>.7&&total<50000))return null;
    const actor=by._netRig?null:pose(by.group,path?.start||hit.start||by.pos,path?.yaw??hit.yaw);
    const body=pose(C.playerChar.group);
    if((actor&&!actor.children.length)||!body.children.length)return null;
    return {by,actor,body,focus,points,lengths,total,kind:path?.kind||hit.shotKind||"Bullet",
      mun:path?.mun,vehicle:!!by.vehicle,blast:hit.kind==="blast",weapon:hit.wkey||by.weapon||by.wid};
  }
  // A pooled missile, shell or grenade uses its in-game model. The bright
  // tip and short afterglow keep even a rifle round visible on a phone.
  let ball,hot,glow;
  function light(color,opacity){
    if(!ball)ball=new T.SphereGeometry(1,10,6);
    return new T.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,toneMapped:false});
  }
  function makeUI(){
    const panel=document.createElement("div"),info=document.createElement("div"),line=document.createElement("span"),
      meters=document.createElement("b"),skip=document.createElement("button");
    panel.style.cssText="position:fixed;z-index:85;top:calc(env(safe-area-inset-top,0px) + 14px);left:50%;transform:translateX(-50%);width:min(440px,85vw);display:flex;align-items:center;gap:12px;color:#f4fbff;font:600 14px/1.25 Fredoka,system-ui,sans-serif;pointer-events:none";
    info.style.cssText="flex:1;min-width:0;padding:10px 14px;background:#07121de6;border-left:3px solid #ffbb66;border-radius:3px 11px 11px 3px";
    line.style.cssText="display:block;color:#ffcf8b;white-space:nowrap;text-overflow:ellipsis;overflow:hidden";
    meters.style.cssText="font-size:20px;font-variant-numeric:tabular-nums";
    skip.style.cssText="pointer-events:auto;touch-action:manipulation;border:1px solid #ecf6ff7a;border-radius:10px;min-height:44px;padding:8px 13px;color:white;background:#07121de6;font:inherit;cursor:pointer";
    skip.type="button";skip.textContent=C.touchMode?"Skip":"Skip [Space]";
    skip.addEventListener("click",()=>stop());
    info.append(line,meters);panel.append(info,skip);document.body.appendChild(panel);
    return {panel,line,meters};
  }
  // Hide only during the renderer's traversal. Nothing in gameplay sees a
  // missing mesh, and the original transform is never rewound in multiplayer.
  function mask(a){
    const scene=C.scene,pre=scene.onBeforeRender,post=scene.onAfterRender;
    const source=a.by.group,player=C.playerChar.group;
    let wasSource,wasPlayer,masked=false;
    function hide(...args){
      pre?.apply(this,args);
      if(masked||args[2]!==C.camera)return;
      wasSource=source?.visible;wasPlayer=player.visible;masked=true;
      if(source)source.visible=false;player.visible=false;
    }
    function show(){
      if(masked){if(source)source.visible=wasSource;player.visible=wasPlayer;masked=false;}
    }
    function after(...args){if(args[2]===C.camera)show();post?.apply(this,args);}
    scene.onBeforeRender=hide;scene.onAfterRender=after;
    a.restore=()=>{show();if(scene.onBeforeRender===hide)scene.onBeforeRender=pre;if(scene.onAfterRender===after)scene.onAfterRender=post;};
  }
  function begin(a,label){
    if(!a||!C.scene||!C.player.dead)return false;
    stop();live=a;
    try{
      a.t=0;a.launch=.8;a.flight=1.1+Math.min(3.2,Math.log1p(a.total/20)*.8);a.left=a.total;
      a.root=new T.Group();a.root.name="Fatal shot replay";
      if(a.by._netRig)a.actor=temporaryPose(a);
      if(!a.actor?.children.length){stop();return false;}
      a.root.add(a.actor,a.body);
      hot ||=light(0xfff4c3,1);glow ||=light(0xff923b,.58);
      a.round=new T.Group();a.root.add(a.round);
      const shape=C.munitions?.shapeOf?.(a.mun)||({Missile:"atgm",Shell:"shell",Rocket:"pg7"})[a.kind];
      if(shape)a.model=C.munitions?.acquire?.(shape);
      if(a.model)a.round.add(a.model);
      const sz=a.model ? .056:.026;
      a.tip=new T.Mesh(ball,hot);a.tip.scale.set(sz,sz,sz*2.6);
      a.wake=new T.Mesh(ball,glow);a.wake.scale.set(sz*.82,sz*.82,a.model ? .68:.3);a.wake.position.z=-a.wake.scale.z;
      a.round.add(a.tip,a.wake);
      a.flash=new T.Mesh(ball,hot);a.aura=new T.Mesh(ball,glow);a.flash.add(a.aura);a.aura.scale.setScalar(2.2);
      a.root.add(a.flash);C.scene.add(a.root);
      a.rest=vec(a.actor.position);a.fall=[];a.track=vec(a.focus);
      a.partOrigin=vec(a.body.position);
      mask(a);
      hud ||=makeUI();hud.panel.style.display="flex";
      hud.line.textContent="REPLAY  ·  "+(label||a.by.name||"")+"  ·  "+a.kind;
      return true;
    }catch(e){stop();console.warn("[kill replay]",e);return false;}
  }
  function stop(){
    if(!live)return;
    const a=live;live=null;
    a.restore?.();a.root?.removeFromParent();
    if(a.owned){
      for(const resource of a.owned.values())resource.dispose();
      a.owned.clear();
    }
    if(a.model)C.munitions?.release?.(a.model);
    if(hud)hud.panel.style.display="none";
  }
  function along(a,d,out){
    let i=1;
    while(i<a.lengths.length-1&&d>a.lengths[i])i++;
    return out.lerpVectors(a.points[i-1],a.points[i],sat((d-a.lengths[i-1])/(a.lengths[i]-a.lengths[i-1])));
  }
  const up=new T.Vector3(0,1,0),axis=V(),side=V(),target=V(),eye=V(),v=V(),f=V();
  // While the lens is back at the muzzle, the live physics solver is
  // already throwing the victim. Capture its first 0.85 s at up to 30 Hz.
  // Each sample contains just the visible parts of this one rig.
  function recordFall(a){
    if(a.t>.85||a.t<a.fall.length/30||a.fall.length>=26)return;
    const rig=C.playerChar.group,parts=a.body.children,o=a.partOrigin;
    rig.updateWorldMatrix(true,true);
    const q=new Float32Array(16*parts.length+3);
    let x=0,y=0,z=0;
    for(let j=0;j<parts.length;j++){
      const k=j*16,part=parts[j]._posePart;
      part.matrixWorld.toArray(q,k);
      x+=q[k+12];y+=q[k+13];z+=q[k+14];
      q[k+12]-=o.x;q[k+13]-=o.y;q[k+14]-=o.z;
    }
    const n=parts.length;
    q[16*n]=x/n;q[16*n+1]=y/n;q[16*n+2]=z/n;
    a.fall.push(q);
  }
  function playFall(a,after){
    const i=Math.min(a.fall.length-1,Math.round(after*30));
    if(i<0||i===a.lastPose)return;
    const q=a.fall[i],parts=a.body.children;
    a.lastPose=i;
    for(let j=0;j<parts.length;j++){
      parts[j].matrix.fromArray(q,j*16);
      parts[j].matrixWorldNeedsUpdate=true;
    }
    v.fromArray(q,parts.length*16);
    if(v.distanceTo(a.focus)<25)a.track.copy(v);
  }
  function frame(a,dt){
    a.t+=dt;recordFall(a);
    const since=a.t-a.launch,u=sat(since/a.flight),after=Math.max(0,since-a.flight);
    if(after>.84){stop();return;}
    const traveled=a.total*ease(u),end=a.points[a.points.length-1];
    a.left=Math.max(0,a.total-traveled);
    const m=Math.ceil(a.left);
    if(m!==a.last){hud.meters.textContent=m+" m to impact";a.last=m;}
    const pos=along(a,traveled,a.round.position);
    const look=Math.min(7,a.total*.1);
    along(a,traveled+look,f);along(a,traveled-look,v);
    axis.subVectors(f,v).normalize();
    side.crossVectors(up,axis);
    if(side.lengthSq()<1e-5)side.set(1,0,0);else side.normalize();
    a.round.visible=since>=0&&u<1;
    a.round.lookAt(v.copy(pos).add(axis));
    const k=a.vehicle?1:0,depart=ease(since/.38),arrive=ease(1-a.left/Math.min(10,a.total*.43));
    if(since>=0&&!a.fired){
      a.fired=true;
      if(a.kind==="Bullet"&&C.gunVoice)C.gunVoice(a.weapon||"sidearm",3);
      else C.sfx?.(a.vehicle?"explosion":"report",{volume:.42,ghost:true});
    }
    const recoil=ease(since/.065)*(1-ease((since-.065)/.32));
    a.actor.position.copy(a.rest).addScaledVector(axis,-recoil*(k ? .14:.07));
    a.flash.visible=(since>=0&&since<.16)||(u===1&&after<.19);
    if(a.flash.visible){
      a.flash.position.copy(u===1?end:a.points[0]);
      const r=u===1?(a.blast?1.6:.11)*(1-ease(after/.19)):(k ? .67:.17)*(1-ease(since/.16));
      a.flash.scale.setScalar(Math.max(.001,r));
    }
    if(u===1){
      if(!a.landed){a.landed=true;if(a.blast)C.sfx?.("explosion",{volume:.66,ghost:true});}
      playFall(a,after);
    }
    // Ease off the shooter's shoulder into a trailing lens, then drift
    // sideways at the hit so the victim stays visible past the projectile.
    const follow=a.model?2.95:1.36,blastOffset=a.blast?Math.min(26,end.distanceTo(a.focus)):0;
    const reach=(1-depart)*(k?8:2.7)+depart*follow+arrive*(1.1+blastOffset*.45);
    const flank=(1-depart)*(k?5.6:1.55)+depart*(a.model ? .94:.38)+arrive*(1.35+after*1.25);
    eye.copy(pos).addScaledVector(axis,-reach).addScaledVector(side,flank);
    eye.y+=.18+.22*(1-depart)+k*(1-depart)*1.9+arrive*(.8+.6*blastOffset);
    target.copy(pos).addScaledVector(axis,.55*depart-.6*(1-depart)-2.6*k*(1-depart));
    target.lerp(a.focus,arrive*.85);
    if(after>0){
      v.subVectors(a.track,a.focus).multiplyScalar(ease(after/.13));
      target.add(v);eye.addScaledVector(v,.85);
    }
    // Pull back from the muzzle on a portrait screen so the shooter and
    // barrel fit beside each other before the lens follows the round.
    const narrow=Math.max(0,Math.min(1.7,1/C.camera.aspect-1));
    if(narrow>0)eye.lerpVectors(target,eye,1+narrow*((1-depart)*.95+.31*arrive));
    if(C.camClearDist){
      const d=eye.distanceTo(target),clear=C.camClearDist(target.x,target.y,target.z,eye.x,eye.y,eye.z,.17);
      if(clear<d&&d>.01)eye.lerpVectors(target,eye,Math.max(.18,clear)/d);
    }
    const cam=C.camera;cam.position.copy(eye);cam.lookAt(target);cam.updateMatrixWorld();
  }
  C.onAlways(53.72,dt=>{
    if(!live)return;
    if(C.game.mode!=="city"||!C.player.dead||!["playing","paused"].includes(C.game.state)){stop();return;}
    try{frame(live,C.game.state==="paused"?0:Math.min(.1,dt));}
    catch(e){stop();console.warn("[kill replay]",e);}
  });
  window.addEventListener("keydown",e=>{
    if(!live||e.repeat||!(e.code==="Space"||e.key===" "||e.key==="Enter"))return;
    e.preventDefault();stop();
  },true);
  C.killReplay={sample,pack,unpack,capture,begin,stop,active:()=>!!live,
    state:()=>live&&({kind:live.kind,total:live.total,left:live.left,n:live.points.length,t:live.t,position:vec(live.round.position)})};
})(window.CBZ,window.THREE);
