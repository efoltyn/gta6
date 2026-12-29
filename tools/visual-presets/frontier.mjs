const subjects = [
  ["main","Juniper • First blocks",[95,75,-543],[0,2,-701]],
  ["shops","Main Street • Walkable stores",[3,3,-681],[-39,3,-705]],
  ["lot","Juniper East • Surveyed land",[285,22,-592],[220,6,-672]],
  ["built","Juniper East • 24 floors",[285,46,-566],[236,35,-659]],
  ["meadow","High Meadow • Drive east",[840,9,-722],[1090,5,-690]],
  ["dunes","Salt Flats • Eastern approach",[1970,42,-740],[2400,2,-700]],
  ["range","Frostback • Northbound",[32,230,-1550],[490,240,-2240]],
  ["snow","Pinecrest • Winter road",[62,45,-3010],[0,0,-2890]],
  ["island","Lantern Key • Causeway",[4780,100,1760],[4990,1,1900]]
].map(([id,label,eye,target])=>({id,label,eye,target,focus:label}));
async function stage(input){
  const C=window.CBZ,wait=n=>new Promise(r=>setTimeout(r,n)),s=input.subject;
  if(!window._surveyReady){
    C.CONFIG.CITY_HITMAN_CAMPAIGN=false;
    for(let i=0;i<600&&!C.bootComplete;i++)await wait(200);
    if(C.game.state!=="playing")C.startRun();
    if(!C.city?.arena||C.game.mode!=="city")return {ok:false,err:"City did not load"};
    window.requestAnimationFrame=()=>0;
    await wait(300);
    window._surveyReady=true;
    if(C.frontier?.plots.some(p=>p.building))return {ok:false,err:"New game already has player buildings"};
    const canvas=C.renderer.domElement;
    for(const el of document.body.children)if(el!==canvas&&!el.contains(canvas))el.style.visibility="hidden";
  }
  const F=C.frontier;
  if(input.side==="after"&&!F)return {ok:false,err:"Frontier missing"};
  C.player.pos.set(s.target[0],C.city.arena.groundHeightAt(s.target[0],s.target[2])+.2,s.target[2]);
  if(F&&s.id==="built"){
    const p=F.plots[0],H=C.homes,lot=C.cityZillow.recById(p.id).lot;C.game.cash=5e6;
    if(!H.standing().length){
      C.cityZillow.buyByLot(lot);for(let k=0;k<90;k++)C.stepSim(1/60);
      const plot=C.cityPlots.ofLot(lot);if(!plot||!H.order(plot,H.spec({k:"deco",st:24,s:H.streetSide(plot)})).ok)return {ok:false,err:"Tower did not build"};
      for(let k=0;k<60&&H.standing()[0].q.p<1;k++){H.skip(60);C.stepSim(1/60);}
    }
  }
  for(let k=0;k<48;k++){C.player.hp=100;C.stepSim(1/60);}
  for(const el of document.body.children)if(el!==C.renderer.domElement&&!el.contains(C.renderer.domElement))el.style.visibility="hidden";
  const camera=C.camera;
  camera.aspect=input.width/input.height;camera.fov=61;camera.far=9000;camera.updateProjectionMatrix();
  camera.position.set(...s.eye);camera.lookAt(...s.target);camera.updateMatrixWorld(true);
  C.skySync?.();
  for(let i=0;i<3;i++)C.renderer.render(C.scene,camera);
  return {ok:true,metrics:{drawCalls:C.renderer.info.render.calls},eye:camera.position.toArray(),
    tower:C.homes?.standing()[0]?.b?.storeys,lift:!!C.homes?.standing()[0]?.b?.lift};
}
export default {id:"frontier",title:"Frontier • A country to build",description:"Matched locations in deployed Gang City and the new Frontier map. A new character buys Juniper East and builds a tower there.",
  beforeLabel:"GANG CITY",afterLabel:"FRONTIER",viewport:{width:1050,height:630},readyExpression:"window.THREE && window.CBZ && CBZ.CONFIG && CBZ.game",
  urlParams:{seed:90210,mode:"city"},afterParams:{frontier:1},stageTimeoutMs:360000,metrics:{drawCalls:{label:"Draw calls",better:"lower"}},subjects,stage};
