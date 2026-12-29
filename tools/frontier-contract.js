(async()=>{
  const C=CBZ,F=C.frontier,A=F.arena,Z=C.cityZillow;
  __speed.step(30);
  const p=F.plots[0],lot=Z.recById(p.id)?.lot,was=C.game.cash;
  const v={pos:C.player.pos.toArray(),destinations:typeof F.destinations==="function"?F.destinations().length:null,mayors:F.towns.map(t=>t.mayor?.name),
    station:C.cityPoliceStation()?.name,gov:C.govComplexes?.map(s=>[s.id,s.cx,s.cz]),dogs:C.cityDogs.length,
    wildlife:C.cityWildlifeList().length,pads:F.plots.map(t=>[t.id,F.height(t.x,t.z)]),
    planes:C.cityOriginPlanes?.().map(p=>p.name),ask:Z.buyPriceOf(p.id),was};
  try{
    v.atlasGone=!document.getElementById("ft-open")&&!document.getElementById("ft-atlas");
    v.rename=F.rename(0,"North Test");
    const H=C.homes,plot=()=>C.cityPlots.ofLot(lot),order=()=>!!plot()&&H.order(plot(),H.spec({k:"deco",st:24,s:H.streetSide(plot())})).ok;v.notOwned=!order();
    C.player.pos.set(p.x,0,p.z-22);
    v.bought=Z.buyByLot(lot);v.remaining=C.game.cash;v.price=Z.lastMessage();__speed.step(90);C.game.cash=1000;
    v.noCredit=!order();C.game.cash=5e6;
    v.tower=order();for(let i=0;i<40&&!(H.standing()[0]?.q.p>=1);i++){H.skip(60);__speed.step(10);}const tb=H.standing()[0]?.b;v.stories=tb?.storeys;v.lift=!!tb?.lift;
    v.noDouble=!order();v.after=C.game.cash;
    __speed.step(60);
    v.saved=JSON.parse(localStorage.getItem("CBZ_FRONTIER_SURVEY_1"));v.legacy=localStorage.getItem("CBZ_CITY_WORLD_V2");
    v.registry=Z.isOwned(p.id);
    v.tour=[];
    for(const t of [...F.towns,{name:"Fort",x:-2920,z:-2350},{name:"Bridge",x:4100,z:1900},{name:"Mansion",x:770,z:-910}]){
      C.player.pos.set(t.x,F.height(t.x,t.z)+.2,t.z);__speed.step(48);
      v.tour.push([t.name,C.player.pos.toArray(),C.cityWaterAt(t.x,t.z),C.cityPeds.length,__speed.errN]);
    }
    C.player.pos.set(-3100,0,-2216);
    await C.fortBrandtFleet.ensure();
    await C.milModels.load(["b2_spirit"]);
    __speed.step(120);
    v.fleet=C.fortBrandtFleet.state();
    v.vehicles=C.cityMilitaryVehicles.map(r=>r.model?.name);
    v.mounted=C.games.live();
    v.planesAfter=C.cityOriginPlanes?.().map(p=>p.name);
    v.strategic=!!C.strategicB2Rec?.();
    v.savedWorld=JSON.parse(localStorage.getItem("CBZ_FRONTIER_WORLD_V2"))?.assets?.realtyOwned;
    v.phone=__speed.memRead().phone;
  }catch(e){v.err=String(e.stack).slice(0,550)}
  return v;
})()
