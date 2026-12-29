// Director camera for a disposable, running game in shoot.mjs. The only scene,
// lens, lighting, world streaming, water and renderer are the playable game's.
// Set up the action in a local group before transforming into map coordinates.
(() => {
  const A=window.ActionArt={}, C=CBZ, T=THREE, V=T.Vector3;
  const shots=new Map();
  A.list=()=>{
    for(const k of ['cast','air','sea','street']) A[k]?.(A);
    return [...shots.keys()];
  };
  A.shot=(name,opts,build)=>shots.set(name,{opts,build});
  const PI=Math.PI;
  // [map X, ground / altitude, map Z, local yaw, game day phase].
  const maps={
    'dust-run':[2404,null,1198,-2.68,.449],
    'red-line':[2413,null,554,-1.02,.207],
    'the-detail':[770,.30,-923,0,.21],
    lockdown:[150,null,501,2.95,.34],
    'last-word':[25.4,160,-748,3.4,.454],
    freefall:[38.414,160,-774.25,PI,.426],
    nightmares:[151,null,496,2.99,.523],
    'night-run':[149.5,null,399.4,3.04,.545],
    redline:[146,null,440,PI,.37],
    'broken-arrow':[465,890,1250,0,.447],
    'fox-two':[241,70,571,.3,.38],
    'sea-hawks':[170,'sea',3520,'open',.24],
    departure:[0,'sea',4100,'open',.27],
    tender:[0,'sea',4100,'open',.485],
    offshore:[0,'sea',4100,'open',.475],
    intercept:[0,'sea',4100,'open',.50],
    beachhead:[750,'sea',2889,PI,.22]
  };
  function findLocation(name,portrait){
    if(name==='broken-arrow'&&portrait)return [200,1040,941,0,.447];
    if(name==='vault'){
      C.streamEnsurePoint?.(264,457,65);
      C.roomHere?.({x:264,y:.28,z:457});
      const v=C.cityVaults().find(v=>v.lot?.building?.name==='GRAND EXCHANGE' && v.group.parent);
      if(!v)throw Error('Vault unavailable');
      const inward=v.group.getWorldDirection(new V()).negate();
      return [v.x,v.y,v.z,Math.atan2(inward.x,inward.z),.29];
    }
    if(!maps[name])throw Error('No real location for '+name);
    return maps[name];
  }
  const rig=window.artRig ||= {};
  // The regular camera is solved at order 50. Publish our lens before
  // frustum culling, streaming and shadows, as well as for the final draw.
  if(!rig.bound){
    C.onAlwaysSorted(50.01,()=>rig.frame?.());
    rig.bound=true;
  }
  const sea=(x,z)=>C.citySeaHeightAt(x,z);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  A.take=async function(name,w,h,format,over={}){
    if(!C.city.arena||C.game.state!=='playing')throw Error('Need a running city');
    const shot=shots.get(name);
    if(!shot)throw Error('Unknown take '+name);
    const opts={...shot.opts,...(h>w?shot.opts.portrait:w===h?shot.opts.icon:null),...over};
    const [x,y,z,yaw,phase]=opts.site||findLocation(name,h>w);
    const R=C.renderer, camera=C.camera;
    const prev=rig.last;
    const newSite=!prev||Math.hypot(prev.x-x,prev.z-z)>40;
    const group=new T.Group(),free=[],tracks=[];
    const turn=yaw==='open'?-Math.atan2(opts.at[0]-opts.eye[0],opts.at[2]-opts.eye[2]):yaw;
    const alt=()=>y==='sea'?sea(x,z):y??C.floorAt(x,z);
    const rotate=v=>v.applyAxisAngle(new V(0,1,0),turn);
    const ground=(a,b)=>{const p=rotate(new V(a,0,b));return sea(x+p.x,z+p.z)-alt();};
    const pin=new V(x,alt(),z);
    const eye=rotate(new V(...opts.eye)),aim=rotate(new V(...opts.at));
    const follower=opts.follow||(name==='freefall'?[0,0,-1]:null);
    const follow=follower?rotate(new V(...follower)):eye;
    if(![...pin.toArray(),turn].every(Number.isFinite))throw Error('Invalid camera location');
    C.dayPhase(phase);
    rig.frame=()=>{
      camera.aspect=w/h;camera.fov=opts.fov;camera.updateProjectionMatrix();
      camera.position.copy(pin).add(eye);camera.up.set(0,1,0);
      camera.lookAt(aim.clone().add(pin));camera.rotateZ(opts.roll||0);camera.updateMatrixWorld(true);
    };
    function position(){
      C.player.pos.copy(pin).add(follow);
      C.player.vy=0;
      rig.frame();
    }
    position();
    C.streamEnsurePoint?.(x,z,opts.radius||140,350);
    pin.y=alt();
    if(opts.room||name==='last-word'||name==='freefall')C.roomHere?.({x,y:pin.y+.1,z:z+follow.z});
    // Use the simulation's own debris and detonation effects. Freeze them
    // across aspect ratios so the phone captures the same instant.
    const blast=name==='broken-arrow', glass=name==='freefall';
    async function step(frames){
      for(let i=0;i<frames;i++){
        position();C.stepSim(1/30);
        if(i%6===5)await wait(12);
      }
    }
    const repeatFlight=name==='fox-two'&&prev?.name===name&&rig.flares;
    const frozen=blast&&rig.burst||glass&&rig.glass;
    await step(repeatFlight?1:opts.frames??(frozen?0:newSite?22:7));
    if(blast&&!rig.burst){
      C.strategicNukeDetonate(150,495,{byPlayer:false});
      await step(97);
      if(!C.nukeFxDebug()?.activeCount)throw Error('Missing blast');
      rig.burst=true;
    }
    if(glass&&!rig.glass){
      const pane=C.cityGlassRecs.find(g=>g&&Math.abs(g.x-x)<.08&&Math.abs(g.z-z)<.08&&Math.abs(g.y-pin.y-1.6)<.15);
      if(!pane)throw Error('Missing Apex office window');
      C.cityBreakPane(pane,{x,y:pin.y+1.28,z,dx:Math.sin(turn),dz:Math.cos(turn),power:1.1});
      await step(4);
      rig.glass=true;
    }
    if(newSite)C.streamEnsurePoint?.(x,z,110,480);
    pin.y=alt();
    position();
    function syncSky(){
      C.skySync?.();
      const sky=C.skyDome?.parent;
      if(sky?.position&&sky!==C.scene){sky.position.copy(camera.position);sky.updateMatrixWorld();}
      const coast=C.shoreCurrent?.();
      coast?.tick?.(camera.position.x,camera.position.z,1.6);
      coast?.strip?.tick?.(camera.position.x,camera.position.z);
      C.waterDriveCommonUniforms?.(C.citySeaUniforms);
    }
    // Simulate the approach in world space, through the helm's own wake
    // path. The field, breaking foam and ballistic spray advance together.
    async function runIn(){
      C.waterWakeReset();
      const dt=1/30;
      for(let i=68;i>=0;i--){
        position();
        for(const boat of tracks){
          const back=i*dt*boat.v;
          boat.pos.set(boat.end.x-back*Math.sin(boat.heading),0,boat.end.z-back*Math.cos(boat.heading));
          if(!C.waterWakeFor(boat,dt))throw Error('Wake disabled');
        }
        C.stepSim(dt);
        if(i%6===0)await wait(8);
      }
      pin.y=alt();
      for(const boat of tracks){
        const p=boat.model.position;
        p.y=ground(p.x,p.z);
      }
      position();
      syncSky();
      const fx=C.waterFxAudit();
      if(!fx.field?.gain||!fx.field.tracks||fx.field.failed) throw Error('Missing hull tracks '+JSON.stringify(fx));
      return fx;
    }
    syncSky();
    let seed=opts.seed||1452;
    const s={C,T,opts,free,camera,actor:A.actor,surface:ground,scene:group,
      countermeasures(model){
        if(repeatFlight)return;
        // Fly in to this frame and let the game's flare and smoke systems
        // integrate the burst with the same gravity and drag as the seeker.
        const v=rotate(new V(0,0,128).applyQuaternion(model.quaternion));
        const start=rotate(model.position.clone()).add(pin).addScaledVector(v,-.29);
        C.airFight.flares(model,...start.toArray(),...v.toArray());
        for(let i=0;i<15;i++){position();C.stepSim(.29/15);}
        position();syncSky();
        rig.flares=true;
      },
      sail(model,key,throttle){
        const spec=C.marineHulls.spec(key);
        const v=spec.cruiseMs*throttle;
        const planing=spec.canPlane?Math.max(0,Math.min(1,(v/spec.planeMs-.75)/.85)):0;
        tracks.push({model,end:rotate(model.position.clone()).add(pin),pos:new V(),heading:turn+model.rotation.y,
          v,_throttle:throttle,_planing:planing,_hullSpec:spec});
      },
      bed(a,b){const p=rotate(new V(a,0,b));return C.frontier.bedY(x+p.x,z+p.z)-pin.y;},
      rand:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296),
      add(o,x=0,y=0,z=0,yaw=0,scale=1){
        o.position.set(x,y,z);o.rotation.y=yaw;if(scale!==1)o.scale.setScalar(scale);
        group.add(o);return o;
      },
      glow(x,y,z,r,color,opacity=.85){
        const cv=document.createElement('canvas');cv.width=cv.height=96;
        const c=cv.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);
        g.addColorStop(0,'#fff');g.addColorStop(.18,'#ffffff70');g.addColorStop(1,'#ffffff00');
        c.fillStyle=g;c.fillRect(0,0,96,96);const map=new T.CanvasTexture(cv);free.push(map);
        return s.add(new T.Sprite(new T.SpriteMaterial({map,color,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending})),x,y,z,0,r);
      }};
    const player=C.playerChar?.group,visible=player?.visible;
    const old=Math.random;
    try{
      Math.random=s.rand;
      if(!opts.empty)await shot.build(s);
      Math.random=old;
      if(tracks.length){
        // Airframes choose their cabin and exterior from world distance
        // during the run-in. Establish the location before those ticks.
        group.position.copy(pin);group.rotation.y=turn;group.updateMatrixWorld(true);
        R.setPixelRatio(1);R.setSize(w,h,false);
        for(const boat of tracks)boat._trim=-boat.model.rotation.x;
        rig.wake=await runIn();
        if(!rig.wake.field.foamSum){
          // The first field after a long camera move may still be compiling.
          await step(30);
          rig.wake=await runIn();
          if(!rig.wake.field.foamSum)throw Error('Missing surface wake');
        }
      }
      group.traverse(o=>{if(o.isLight)o.visible=false; if(o.isMesh&&!o.material?.transparent){o.castShadow=true;o.receiveShadow=true;}});
      group.position.copy(pin);group.rotation.y=turn;
      C.scene.add(group);group.updateMatrixWorld(true);
      if(player)player.visible=false;
      R.shadowMap.needsUpdate=true;R.setPixelRatio(1);R.setSize(w,h,false);
      rig.frame();
      if(!C.renderFrame())throw Error('Game render failed');
      const calls=R.info.render.calls,tris=R.info.render.triangles;
      const image=R.domElement.toDataURL('image/'+format,format==='webp'?.85:.92);
      rig.last={name,x,y:pin.y,z,turn,phase};
      return {image,calls,tris,...(tracks.length&&{drops:rig.wake.drops,foam:rig.wake.field.foamSum}),errors:R.getContext().getError(),bytes:Math.round(image.length*.75),site:rig.last};
    }finally{
      Math.random=old;group.removeFromParent();
      if(player)player.visible=visible;
      for(const resource of free)resource.dispose();
    }
  };
})();
