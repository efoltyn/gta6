/* FRONTIER IS A COUNTRY, and this is what is in it.

   city/polity.js built Gang City's five cities and three states here as well, at Gang City's coordinates, and every run
   began by throwing the sixteen towns out again: whoever governed governed Goldspire and Neon Reef, Lantern Key was
   Veridia's ground and Coldwater was Mbeya's, and the police of the Republic turned back at the bridge.

     THE STATES     Frostback, High Meadow, Amber, the South Coast: a governor each, a mayor to every town
     THE FORT       where it stands here
     THE LINE       behind the crossing at Salt Flats it is Kesh's ground, the Saltlands: their army stands there (F.reserved
                    base-east), and whoever is wanted in the Republic is not wanted there
     THE OTHERS     lie over the sea, as in Gang City; nobody can go there from here

     F.nation()      { name, states: [{ id, name, rect, towns: [{ id, name, rect }] }], fort: rect }   polity.js asks at every run
     F.townId(i)     what town i is called in the polity (Juniper keeps the capital's id: the banks and the markets ask for it)
     F.holder(id)    who sits in a town's hall from the first day: { name, gender }, or null
     F.saltlands     { minX, maxX, minZ, maxZ }
     F.armyGate(id)  where another country's army comes out onto our road (city/frontline.js), or null. F.fortAdar: their base
                     stands. Before it does nobody marches: a column out of an empty desert is worse than no war
   LOAD: after city/polity.js, city/countries.js, src/frontier/world.js, places.js                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const STATES=[["liberty","High Meadow",[0,3,13,14]],["frostback","Frostback",[6,15,2,9,8]],["amber","Amber",[1,10,7,11]],["coast","the South Coast",[12,4,5,16]]];
  F.townId=i=>i?"frontier"+i:"libertyville";
  const name=i=>F.name?F.name(i):F.places[i][0];
  // a town's own ground once it is drawn (towns.js), its middle before that
  const rect=i=>{const [,x,z]=F.places[i],t=F.towns&&F.towns[i],q=t&&t.layout&&t.layout.rect,r=q&&!i?{minX:Math.min(q.minX,x-180),maxX:Math.max(q.maxX,x+180),minZ:Math.min(q.minZ,z-132),maxZ:Math.max(q.maxZ,z+132)}:q;return r?{cx:(r.minX+r.maxX)/2,cz:(r.minZ+r.maxZ)/2,hx:(r.maxX-r.minX)/2,hz:(r.maxZ-r.minZ)/2}:{cx:x,cz:z,hx:i?132:180,hz:132};};
  const union=L=>{let a=1e9,b=-1e9,c=1e9,d=-1e9;for(const r of L){a=Math.min(a,r.cx-r.hx);b=Math.max(b,r.cx+r.hx);c=Math.min(c,r.cz-r.hz);d=Math.max(d,r.cz+r.hz);}return{cx:(a+b)/2,cz:(c+d)/2,hx:(b-a)/2,hz:(d-c)/2};};
  F.nation=()=>{
    const states=[];for(const [id,nm,L] of STATES){const towns=L.filter(i=>F.places[i]).map(i=>({id:F.townId(i),i,name:name(i),rect:rect(i),start:i&&F.realm?F.realm.start(i):null}));if(towns.length)states.push({id,name:nm,rect:union(towns.map(t=>t.rect)),towns});}
    return{name:F.realm?F.realm.name(0):"Republic of Frontier",states,fort:{cx:-3160,cz:-2350,hx:240,hz:250}};
  };
  // the mayors who stand in their towns are the ones who hold the office (life.js)
  F.holder=id=>{const i=F.places.findIndex((p,k)=>F.townId(k)===id),m=i>=0&&F.mayors&&F.mayors[i];return m?{name:m[0],gender:m[1]}:null;};

  // ---- behind the crossing. (the fence stands at 2650; some metres of nobody's sand after it: a wall, if a President orders one, stands there)
  // South of it the line steps back behind Marigold's wells (2842)
  const S=F.saltlands={minX:2676,maxX:3690,minZ:-1200,maxZ:250};
  F.nationLand=A=>{
    C.registerCityRegion(A,{name:"The Saltlands",subtitle:"Kingdom of Kesh",biome:"desert",country:"kesh",minX:S.minX,maxX:S.maxX,minZ:S.minZ,maxZ:S.maxZ});
    C.registerCityRegion(A,{name:"The Saltlands, south",biome:"desert",country:"kesh",mapLabel:false,minX:2920,maxX:S.maxX,minZ:S.maxZ,maxZ:1500});};
  const K=(C.COUNTRIES||[]).find(c=>c.id==="kesh"),base=(F.reserved||[]).find(q=>q.id==="base-east");
  if(K&&base){
    const cap=K.settlements.find(s=>s.capital);
    Object.assign(cap,{name:"Fort Adar",subtitle:"Kesh's border command",cx:base.x,cz:base.z,hx:240,hz:250});
    K.settlements=[cap];K.states=K.states.map(s=>Object.assign({},s,{settlementIds:s.settlementIds.filter(id=>id===cap.id)})).filter(s=>s.settlementIds.length);
    K.wealthLevel=.6;                                                                    // (from a half on they come in armour: frontline.js unitsFor)
  }
  // the Sons of the Dune, for the President's people (city/presidency.js cellPlace): their camps, and the stalls of the Mercado
  F.cell={town:"Salt Flats",market:"the market in Salt Flats",den:"a camp in the Amber Desert",land:"the Amber Desert",at:{x:2512,z:-574}};
  F.armyGate=id=>id==="kesh"&&F.fortAdar?{x:3390,z:-150}:null;
  /* THREE MORE BEGINNINGS, in towns that had nobody: the Debtor in Cape Harbor, the Marked man at Lantern Key, the Hustler in
     Juniper. Gang City's own openings, people and tomorrows (city/firstpeople.js, workoff.js, payback.js, packet.js) */
  F.lives={debtor:4,wick:5,hustler:0};
  F.motelOf=life=>{const i=F.lives[life],m=i?(F.motels||[]).find(q=>q.town===i):null;return m&&m.lot&&m.lot.building?m.lot:null;};
  if(C.polity&&C.polity.reset)C.polity.reset();                                        // (the records were made when polity.js was read: before there was a Frontier)
})(window.CBZ);
