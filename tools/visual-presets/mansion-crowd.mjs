// One real protest, followed from the street into the back ranks and through
// the opening. Replay the same camera coordinates on the two builds.
async function stage(input) {
  const C = window.CBZ, wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const s = input.subject, pub = C.presidentPublic;
  if (!window.__gateRun) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    C.CONFIG.GANG_PERSIST = false;
    const until = performance.now()+140000;
    while (C.game.state !== "playing" || !C.city?.arena?.root || C.cardUp) {
      if (performance.now()>until) return {ok:false,err:"City did not start"};
      if (C.bootComplete && C.game.state !== "playing") {
        document.querySelector('[data-mode="city"]')?.click();
        document.getElementById("playBtn")?.click();
      }
      await wait(250);
    }
    window.requestAnimationFrame = () => 0;
    await wait(500);
    const canvas = C.renderer.domElement;
    for (const el of document.body.children) if (!el.contains(canvas)) el.style.visibility = "hidden";
    C.dayPhase?.(.32);
    C.game.invuln = 9999;
    const site = C.govComplexes.find(g=>g.id==="execmansion");
    C.player.pos.set(site.cx,0,site.rect.maxZ+10);
    for(let i=0;i<18;i++) C.stepSim(1/60);
    pub._reset();
    if (!pub._protestNow(85)) return {ok:false,err:"No gate crowd"};
    window.__gateRun = {p:pub._state().prot.pen};
  }
  const p = window.__gateRun.p, camera=C.camera;
  const spot = (l,d,h) => {
    const x=p.gate.x+p.along.x*l+p.out.x*d,z=p.gate.z+p.along.z*l+p.out.z*d;
    return [x,(C.cityGroundHeightAt?.(x,z)||0)+h,z];
  };
  const pos=input.referenceStage?.pos || spot(...s.pos);
  const target=input.referenceStage?.target || spot(...s.target);
  const fix=()=>{
    C.player.vel?.set(0,0,0); C.player.vy=0; C.player.grounded=true;
    C.player.pos.set(...spot(s.pos[0],s.pos[1],.03));
    if(C.playerChar?.group) C.playerChar.group.visible=false;
    camera.position.set(...pos); camera.lookAt(...target); camera.fov=s.fov;
    camera.aspect=input.width/input.height;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true); C.skySync?.();
  };
  fix();
  if(s.id==="avenue") {
    // Give the actual incremental street planner 230 placement slices.
    for (let i=0;i<230;i++) { C.mob._step(1/30); if(i%40===0) await wait(5); }
  }
  const id=pub._state().prot.mob;
  if(s.id==="pressure"){C.mob.setAnger(id,.95);C.mob.confront(id);}
  // Trigger only the transition for this view. Natural gate timing is
  // measured separately by tools/president-uprising-check.mjs.
  if(s.id==="opening") pub._stormGate();
  const samples=[];
  for(let i=0;i<s.frames;i++){
    if(C.game.state==="paused") C.resumeGame?.();
    C.hitstop=0; C.slowmo=0;
    const begin=performance.now();
    C.stepSim(1/30);
    samples.push(performance.now()-begin);
    fix();
  }
  const render=()=>{ fix(); C.renderer.render(C.scene,camera); };
  render();
  const a=C.mob.audit(), rear=C.crowdRest.audit().find(e=>e.id===id);
  const metrics={front:a.agents,rear:rear?.live||0,rigs:a.rigs,promoted:rear?.promoted||0,
    tickMs:+samples.sort((a,b)=>a-b)[Math.floor(samples.length/2)].toFixed(1)};
  window.__cbzVisualCompare={render,metrics:()=>metrics};
  return {ok:a.agents>0,metrics,pos,target};
}
export default {
  id:"mansion-crowd",title:"The crowd outside the Executive Mansion",
  description:"Street density, individual spectators, gate pressure and movement through the opening.",
  method:"Seed 90210. Same protest and matched cameras. The last two views force the gate open to compare movement. Counts refer to simulated people across the scene.",
  viewport:{width:1280,height:720},readyExpression:"window.CBZ && CBZ.game && CBZ.mob && CBZ.stepSim && CBZ.presidentPublic",
  urlParams:{mode:"city",seed:90210},stageTimeoutMs:240000,
  metrics:{front:{label:"Active crowd"},rear:{label:"Rear ranks"},rigs:{label:"Full bodies"},promoted:{label:"Rear interactions"},tickMs:{label:"Median simulation step (ms)",better:"lower"}},
  subjects:[
    {id:"avenue",label:"Looking across the avenue",pos:[-20,-3,25],target:[0,46,1],fov:66,frames:18},
    {id:"faces",label:"Faces behind the barriers",pos:[3,5.5,1.67],target:[2,12,1.42],fov:50,frames:16},
    {id:"back",label:"Among the back rows",pos:[1,73,2.2],target:[0,63,1.3],fov:65,frames:22},
    {id:"pressure",label:"The front presses forward",pos:[9,1,3.3],target:[0,9,1.4],fov:54,frames:96},
    {id:"opening",label:"First people through",pos:[-13,-8,6],target:[0,3,1],fov:63,frames:45},
    {id:"flow",label:"Following the first wave",pos:[-13,-8,6],target:[0,3,1],fov:63,frames:105}
  ],stage
};
