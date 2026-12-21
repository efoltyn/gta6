(() => {
  const C=window.CBZ,F=C.frontier,A=F.arena;
  __speed.step(120);
  return {maxStoreys:Math.max(...A.lots.map(l=>l.building?.storeys||0)),built:F.plots.filter(p=>p.building).length,level:F.level,player:C.player.pos.toArray(),mode:C.game.mode,cash:C.game.cash,costs:F.costs,buildings:A.lots.length,
    core:A.lots.filter(l=>l.grid).map(l=>[l.plan?.use,l.building?.storeys,l.building?.shop?.kind]),
    shops:A.shopLots.length,towns:F.towns.map(t=>[t.name,t.shops?.map(l=>l.building?.shop?.kind),t.site?.rect]),
    actual:C.settlements?.map(t=>t.name),plots:F.plots.length,houses:A.homeLots.length,peds:C.cityPeds.length,cars:C.cityCars.length,
    gov:C.govComplexes?.map(s=>[s.id,s.cx,s.cz]),roads:C.cityHighways().map(r=>[r.built,r.path?.[0],r.path?.[1]]),
    dogs:C.cityDogs.length,wildlife:C.cityWildlifeList().length,errors:__speed.errs,settle:__speed.memRead().phone};
})()
