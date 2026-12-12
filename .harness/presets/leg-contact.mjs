export default {
  id: "leg-contact", title: "Gang City · Foot contact",
  beforeLabel: "Previous build", afterLabel: "Local build",
  viewport: { width: 1080, height: 680 }, readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 }, stageTimeoutMs: 300000,
  subjects: [
    {id:"down",label:"Delayed fall during arrest · cuffing"},
    {id:"rise",label:"Same arrest · recovery"},
    {id:"wall",label:"Running to a wall · last stride"}
  ],
  metrics:{depth:{label:"Shoe penetration (cm)"}},
  stage: async function stage(input) {
    const C = window.CBZ, T = window.THREE, id = input.subject.id;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const step = n => { for (let i=0;i<n;i++) { C.hitstop=0; C.slowmo=0; C.stepSim(1/30); } };
    if (!window.legScene) {
      while (!C.bootComplete) await wait(200);
      C.CONFIG.CITY_HITMAN_CAMPAIGN=false;
      C.setCityOrigin("hustler",true);
      document.getElementById("playBtn").click();
      while(C.game.state!=="playing") await wait(200);
      C.dayPhase?.(0.35); await wait(3000);
      window.requestAnimationFrame=()=>0; await wait(500);
      const road=C.city.arena.roads.filter(r=>r.len<1500).sort((a,b)=>b.len-a.len)[0];
      const x=road.x-(road.vertical?0:road.len*.20), z=road.z-(road.vertical?road.len*.20:0);
      C.player.pos.set(x+3,C.floorAt(x,z)||0,z+2); step(18);
      let seed=13279;
      const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const p=C.npcLife.spawnCity("carOccupant",{x,z,rng});
      p.controlled=true; p.group.rotation.y=0; p.group.visible=true;
      step(10);
      const ch=C.playerChar, dt=1/60;
      C.vitals=null;
      C.player.pos.copy(p.pos); C.player.pos.z+=3;
      ch.group.position.copy(C.player.pos); ch.group.rotation.set(0,0,0);
      ch.group.visible=true;
      const cop={kind:"cop",char:p.char,group:p.char.group,pos:p.char.group.position,hp:100};
      cop.group.visible=true; cop.pos.copy(p.pos); C.cityCops=[cop];
      const advance=n=>{for(let i=0;i<n;i++){
        C.now+=dt*1000; C.game.elapsed+=dt;
        C.animChar(ch,0,dt); C.animChar(p.char,0,dt);
        C.arrest.tick(dt); C.verbs.update(dt);
      }};
      advance(4); C.arrest.tase(cop,{chance:1}); advance(20);
      const h=C.arrest.take(cop,{subdued:true,force:true,goal:()=>({x,z:z+12})});
      window.legScene={p,ch,advance,h,render:C.renderer.render,x,z,frame:0};
    }
    const s=window.legScene, ch=s.ch, wall=id==="wall";
    if(!wall){
      const frame=id==="rise"?360:180;
      s.advance(frame-s.frame); s.frame=frame;
    } else {
      s.p.group.visible=false; ch.group.visible=false;
      const p=s.p, x=s.x+6, z=s.z, y=C.floorAt(x,z)||0;
      const panel=new T.Mesh(new T.BoxGeometry(3,2.4,.08),new T.MeshStandardMaterial({color:0x976952,side:T.DoubleSide}));
      panel.position.set(x,y+1.2,z+.38); C.scene.add(panel);
      C.colliders.push({minX:x-1.5,maxX:x+1.5,minZ:z+.34,maxZ:z+.42,y0:y,y1:y+2.4});
      C.markCollidersDirty();
      const runner=C.npcLife.spawnCity("carOccupant",{x,z,rng:()=>.47});
      s.runner=runner.char; runner.group.rotation.set(0,0,0); runner.group.visible=true;
      for(let i=0;i<=72;i++){
        runner.group.position.set(x,y,z+(i-72)*5/60); C.now+=1000/60;
        C.animChar(runner.char,5,1/60);
      }
    }
    const actor=wall?s.runner:ch;
    const target=actor.group.position.clone(); target.y+=wall ? .81 : .52;
    const cam=new T.PerspectiveCamera(40,1080/680,.01,600);
    cam.position.copy(target).add(new T.Vector3(wall?3.3:3.8,.52,wall ? -.3 : 1.1));
    cam.lookAt(target); cam.updateMatrixWorld(true);
    const canvas=C.renderer.domElement;
    document.querySelectorAll("body > *").forEach(el=>{if(el!==canvas&&!el.contains(canvas))el.style.visibility="hidden"});
    C.renderer.setRenderTarget(null); s.render.call(C.renderer,C.scene,cam);
    C.renderer.render=()=>{};
    const q=new T.Vector3(); let d=0;
    for(const shoe of actor.skinSlots.shoes) shoe.traverseVisible(m=>{
      if(!m.isMesh)return;
      const a=m.geometry.attributes.position;
      for(let i=0;i<a.count;i++){
        q.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
        d=Math.max(d,wall?q.z-s.z-.34:actor.group.position.y-q.y);
      }
    });
    await wait(200);
    return {ok:true,metrics:{depth:Math.round(d*100),phase:s.h?.phase||"none"}};
  }
};
