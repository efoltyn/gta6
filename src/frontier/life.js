(function(C){
  "use strict";
  const F=C.frontier;if(!F)return;
  // Three stories run here. The Executive's card is the Juniper start (Frontier
  // saves are stamped "exec", so the id stays); the Pilot is Gang City's own
  // airborne opening with its full aircraft list; the President wakes in the
  // White House that stands there (nation.js: the country he governs); three more begin in a town each (nation.js F.lives).
  // The other prologues require
  // landmarks (the Apex, airport or cruise ship) that do not exist here.
  C.CONFIG.CITY_HITMAN_CAMPAIGN=false;
  const title=document.querySelector("#title .mode-city-only");
  if(title){
    title.querySelector(".hub-kicker").textContent="SIXTEEN TOWNS    /    ONE LIFE";
    title.querySelector(".logo").innerHTML='FRONT<span class="z">IER</span>';
    title.querySelector(".sub").textContent="A coach puts you down by the road with forty dollars. It will be dark at eight.";
    for(const b of title.querySelectorAll("#originSelect .origin-btn")){
      if(b.dataset.origin==="exec")b.querySelector("b").textContent="The Settler";
      else if(b.dataset.origin!=="pilot"&&b.dataset.origin!=="president"&&!(F.lives&&F.lives[b.dataset.origin]!=null))b.style.setProperty("display","none","important");
    }
  }
  const survey=[
    ["Juniper East",236,-659,900,0],["Willow Corner",-241,-741,1800,1],["North Gate",42,-956,2300,2],
    ["Salt Flats West",2220,-658,1400,0],["Pinecrest Lodge",-42,-3070,3200,3],
    ["Westhaven Orchard",-2190,-742,1700,1],["Harbor View",42,1730,5000,2],
    ["Lantern Point",5150,1942,6500,0],["Mesa Heights",2358,1710,2500,3],["Coldwater Pass",-2250,-2942,2900,1]
  ];
  if(F.expanded)for(let i=8;i<F.places.length;i++){
    const [name,x,z]=F.places[i];
    survey.push([name+" Acres",x+114,z+45,1100+100*i,0]);
  }
  // Each lot is 48 m square. Its survey sign stands on the road frontage (n is
  // the outward normal, toward the road); a route stops just inside the sign,
  // never at the middle of a building; the plots.js address post stands
  // beside the sign once the lot is yours.
  F.plots=survey.map(([label,x,z,price,side],i)=>{
    const nx=[0,0,-1,1][side],nz=[-1,1,0,0][side];
    return {label,x,z,price,side,id:"survey-"+i,nx,nz,
      sign:{x:x+nx*24,z:z+nz*24},front:{x:x+nx*23,z:z+nz*23},
      post:{x:x+nx*22.4-nz*8,z:z+nz*22.4+nx*8,yaw:Math.atan2(nx,nz)}};
  });
  const cash=n=>"$"+Math.round(n).toLocaleString("en-US");
  const dist=p=>Math.hypot(C.player.pos.x-p.x,C.player.pos.z-p.z);
  const note=s=>C.city.note(s,3);
  const route=(x,z,label)=>{
    if(C.fullMap?.setWaypoint)C.fullMap.setWaypoint(x,z,label,{exact:true});
    else C.citySetWaypoint?.(x,z,label);
  };
  // A chosen word on a button prints as written (city/verbword.js keeps the
  // first word only, and "Build $450" does not say what gets built).
  const asIs=s=>{C.cityVerbWord?.keep?.(s);return s;};
  function forest(A){
    /* WHAT GROWS WHERE. Firs stood in squares of 340 metres, as many in one as in the next by the throw of a dice, from the harbour
       to the edge of the sand. Now a place is asked what weather it has (world.js F.climate), and that says what stands there:

         the snow country   fir under snow, thick behind the crest, thin and small toward the north shore
         its near side      fir
         the wet west       fir on the heights and in the damp hollows, oak below
         the middle         oak: groves in the hollows, one by itself on open pasture
         the warm south     oak and cypress by the shore, palms along the last hundred metres
         the dry edge       juniper, wide apart, the oaks among them gone to straw
         the desert         no trees. A saguaro here and there on stony ground, a dead one now and then

       Groves have edges where the ground does (two sizes of noise), not where a square ends. */
    const S=F.landSample,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);},woods={fir:[],firSnow:[],oak:[],oakGold:[],juniper:[],cypress:[],palm:[],saguaro:[],dead:[]},phone=C.deviceClass==="phone",step=phone?27:21;
    if(S)for(let gx=-3820;gx<3820;gx+=step)for(let gz=-4080;gz<3200;gz+=step){
      const a=H(gx,gz,0x91),b=H(gz,gx,0x92),x=gx+(a-.5)*step*1.7,z=gz+(b-.5)*step*1.7,r=H(x,z,0x93),q=H(z,x,0x94);
      const c=F.climate(x,z),e=c.e,n=c.s,grove=S(0,x/690+.21,z/690+.63)*.55+S(0,x/213+.4,z/213)*.45;let kind="",want=0,h=0;
      const dry=sm(1050,1550,e+260*(q-.5)),desert=sm(1500,1800,e+160*(q-.5)),cold=-n+150*(q-.5);
      if(cold>1930){kind="firSnow";want=sm(.47,.58,grove)*.85+.02;want*=1-.75*desert;want*=1-.8*sm(3050,3700,cold);h=(7+9*r)*(1-.45*sm(3000,3700,cold));}
      else if(desert>.5){if(q<.035){kind="dead";want=.10;h=3.5+3*r;}else{kind="saguaro";want=.055*sm(.42,.66,grove);h=3.2+4.6*r;}}
      else if(dry>.5){kind=q<.16?"oakGold":"juniper";want=.05+.22*sm(.44,.66,grove);h=kind==="juniper"?2.6+2.6*r:5+3.5*r;}
      else{
        const west=1-sm(-2600,-900,x+500*(grove-.5)),south=sm(1500,2300,z+500*(grove-.5)),up=cold>1500;kind=q<(up?.75:west*.55+.03)?"fir":"oak";
        want=.012+(.74+.2*west)*sm(.54-.07*west,.63-.06*west,grove);h=kind==="fir"?8+9*r:6+5.5*r;if(south>.4&&q>.80)kind="cypress",h=6+6*r;
      }
      if(r*.999>=want*(phone?.8:1))continue;
      const shore=F.coast(x,z);if(shore<18)continue;
      if(shore<150&&z>1300&&cold<0&&desert<.5&&q<.6){kind="palm";h=7+4*r;}else if(shore<50)continue;
      const wide=kind==="oak"||kind==="oakGold"?6:0;if(F.roadGap(x,z)<17+wide||F.clearance(x,z)<34)continue;
      if(F.lands&&F.lands.edge(x,z)<25)continue;                                                // (a border is kept clear, wall or none)
      const y=F.height(x,z);if(y>240||F.reservedAt?.(x,z,6+wide)||(F.cuts||[]).some(f=>f(x,z)))continue;                     // (nor on a road cut into the hill: estate_south.js F.cutRoad)
      // (a cliff grows no trees: they stood out of rock faces on their sides)
      if(Math.max(Math.abs(F.height(x+7,z)-F.height(x-7,z)),Math.abs(F.height(x,z+7)-F.height(x,z-7)))>15)continue;
      if(F.woodAt&&y>46&&z<=-1180)continue;                                                                                   // (the range has a wood of its own: trees.js F.highWood)
      woods[kind].push({x,y,z,h,tint:.76+.46*H(x,z,0x95)});
    }
    F.groves=()=>{const o={};for(const k in woods)o[k]=woods[k].length;return o;};
    for(const k in woods)F.grow?.(A.root,k,woods[k]);              // (trees.js)
    F.farLand?.(A.root);
    if(F.highWood)C.sliceAt({minX:-9000,maxX:9000,minZ:-9000,maxZ:9000},()=>F.highWood(A.root),{name:"high wood",pure:true,defer:true,gen:()=>F.highWoodSteps(A.root)});
    // (the woods round a town, when one comes near: trees.js)
    F.towns.forEach((t,i)=>{const L=t.layout,W=L&&L.def.woods;if(!W||!F.treesFor)return;const r=W.reach+W.step*2;
      C.sliceAt({minX:t.x-r,maxX:t.x+r,minZ:t.z-r,maxZ:t.z+r},()=>F.treesFor(A.root,i),{name:"town woods "+i,pure:true,defer:true,gen:()=>F.treesForSteps(A.root,i)});});
  }
  const buildOptions=[{floors:1,cost:450,title:"Cabin"},{floors:6,cost:5500,title:"Apartments"},{floors:24,cost:32000,title:"Skyscraper"}];
  function raise(p,k){
    if(p.building)return;
    const plan=buildOptions[k];if(!plan)return;
    const side=p.side,nx=[0,0,1,-1][side],nz=[1,-1,0,0][side];
    const n=plan.floors,w=n===1?14:26,d=n===1?12:24;
    const b=C.cityMakeBuilding(F.arena.root,p.x,p.z,w,d,n,n===1?0xe0b878:0xb4c7cd,side,
      {facade:n===1?"house":"office",stairs:true,dress:{style:n>6?"artdeco":"stone"}});
    if(!b)throw Error("No building returned");
    b.name=p.label+" "+plan.title;b.side=side;
    b.door={x:p.x-nx*(w/2-1.6),z:p.z-nz*(d/2-1.6),nx,nz};
    const lot={cx:p.x,cz:p.z,w:48,d:48,building:b,kind:"residence",i:700+F.plots.indexOf(p),j:0};
    if(n>1){
      C.cityLiftPick?.(b);
      C.cityLiftBuild?.(lot);
      if(!F.arena.elevatorLots.includes(lot))F.arena.elevatorLots.push(lot);
    }else C.cityHouse?.furnish(b,lot);
    p.building=b;
    C.markCollidersDirty?.();F.signs.forEach(f=>f());
  }
  F.construct=(p,k)=>{
    if(!F.plots.includes(p)||!buildOptions[k]||p.building||!C.cityZillow.isOwned(p.id)||dist(p)>46)return false;
    const plan=buildOptions[k],g=C.game;
    if(g.cash<plan.cost){note("Bring "+cash(plan.cost)+" in cash");return false;}
    raise(p,k);g.cash-=plan.cost;
    F.data.deeds[F.plots.indexOf(p)]=k;
    F.save();C.cityWorldCommit();C.cityHudDirty?.();note(plan.title+" complete");return true;
  };
  F.buildOptions=buildOptions;
  F.land=A=>{
    forest(A);
    F.plots.forEach((p,i)=>{
      F.sign(A,p.sign.x,p.sign.z,Math.atan2(p.nx,p.nz),()=>p.label,()=>p.building?"BUILT  /  "+p.building.storeys+" FLOORS":"LAND   •   LOT "+(i+1),4);
      if(Number.isInteger(F.data.deeds[i]))raise(p,F.data.deeds[i]);
    });
  };
  /* ---- THE LOT, AT THE LOT. The survey sign is the lot's own sign: walk up
     to it (or tap it) and its verbs are the market's and the builder's. For
     sale, E buys it through the city ledger (city/zillow.js, the same deed
     the phone's Zillow sells). Yours and bare it says Build, and then what:
     a cabin, apartments, a skyscraper, each with its price. Built, the sign
     has nothing left to offer. */
  const recOf=p=>C.cityZillow?.recById?.(p.id)||null;
  const owns=p=>!!C.cityZillow?.isOwned?.(p.id);
  F.lotZone={id:"frontier-lot",kind:"frontier-lot",radius:4.6,thumb:true,near:3.6,
    find(px,pz){
      if(F.level<3)return null;
      let best=null,bd=4.6*4.6;
      for(const p of F.plots){const dx=p.sign.x-px,dz=p.sign.z-pz,d2=dx*dx+dz*dz;if(d2<bd){bd=d2;best=p;}}
      if(!best)return null;
      // one target per sign: the card's hysteresis compares identity
      const t=best.tgt||(best.tgt={pos:{x:best.sign.x,y:F.height(best.sign.x,best.sign.z)+1.9,z:best.sign.z},x:best.sign.x,z:best.sign.z,plot:best});
      t.name=best.label;
      return t;
    },
    options:[
      {id:"frontier-lot-buy",slot:"e",prio:4,campaignSafe:true,
        label:t=>"Buy "+cash(C.cityZillow.buyPriceOf(t.plot.id)),
        canShow:t=>{const r=recOf(t.plot);return !!(r&&C.cityZillow.canBuy(r));},
        onSelect:t=>{const r=recOf(t.plot);if(r&&C.cityZillow.buyByLot(r.lot))C.cityPlots?.sync?.();}},
      // (Build, and then what: city/interactions.js then)
      {id:"frontier-lot-build",slot:"e",prio:3,campaignSafe:true,label:()=>"Build",canShow:t=>!t.plot.building&&owns(t.plot),
        next:t=>buildOptions.map((o,k)=>({id:"frontier-lot-build-"+k,label:asIs(o.title+" "+cash(o.cost)),fn:()=>F.construct(t.plot,k)}))}
    ]};
  C.interactions?.registerZone(F.lotZone);
  C.interactions?.describe?.("frontier-lot",t=>{
    const p=t&&t.plot;if(!p)return {label:"Survey lot",note:""};
    if(p.building){const n=p.building.storeys,f=n+(n===1?" floor":" floors");return {label:p.label,note:owns(p)?"yours, "+f:f};}
    return {label:p.label,note:owns(p)?"your land":"land for sale, "+cash(C.cityZillow?.buyPriceOf?.(p.id)||p.price)};
  });
  /* THE DEED, ON THE PHONE (city/phone.js Zillow, an owned survey lot): the
     same three buildings. The builder works at the lot, so from anywhere else
     a button routes you there instead. Returns [{label, run() -> {ok, msg}}]. */
  F.deedActions=p=>{
    if(!F.plots.includes(p)||p.building||!owns(p))return [];
    return buildOptions.map((o,k)=>({
      label:"Build "+o.title+" ("+cash(o.cost)+")",
      run(){
        if(dist(p)>46){route(p.front.x,p.front.z,p.label);return {ok:false,msg:"Build at the lot. GPS set to "+p.label+"."};}
        if(F.construct(p,k))return {ok:true,msg:o.title+" complete on "+p.label+"."};
        return {ok:false,msg:C.game.cash<o.cost?"Bring "+cash(o.cost)+" in cash.":"Could not build here."};
      }}));
  };
  const mayors=F.mayors=[["Iris Grant","f"],["Raul Vega","m"],["June Park","f"],["Sam Ellis","m"],["Tessa Lin","f"],["Drew Costa","m"],["Ruth Snow","f"],["Leon West","m"],
    ["Hazel Banks","f"],["Jules Stone","m"],["Anton Hayes","m"],["Lena Cross","f"],["Marie Sol","f"],["Bill Sharp","m"],["Rita Cole","f"],["Cam Bell","m"],["Ines Marchetti","f"]];
  function citizens(){
    const rng=C.seedStream("frontier-mayors");
    for(const t of F.towns){
      const at=t.layout?.def.mayor,seat=F.seatFront?.(t.id),x=seat?seat.x:t.x+(at?at.x:t.id?8.2:12.5),z=seat?seat.z:t.z+(at?at.z:t.id?-13:-18);     // (before his own house: seats.js)
      const p=C.cityMakePed(x,z,rng,{name:mayors[t.id][0],gender:mayors[t.id][1],job:"Mayor of "+t.name,archetype:"resident",behavior:"wander",wealth:.85,aggr:.1});
      if(!p)continue;
      p.name=mayors[t.id][0];p.nameKnown=true;p.frontierMayor=t.id;
      C.interactions?.registerFor(p,F.renameVerb);
      t.mayor=p;F.arena.root.add(p.group);if(!C.cityPeds.includes(p))C.cityPeds.push(p);
    }
    for(const [x,z] of [[4100,1000],[4600,2700],[-4400,1500],[-4900,500],[6100,-900],[5500,300],[5000,1900],[0,1900],[2400,-700]]){
      let shore=z;while(F.coast(x,shore)>-12&&shore<z+1450)shore+=3;
      if(F.coast(x,shore)>-8)continue;
      const model=C.cityEcon.carByName("Speedboat");if(!model)continue;
      const car=C.cityMakeCar(x,shore,0,false,model,0);
      if(car){car.ai=false;car.v=car.baseV=0;car.road=null;}
    }
    const car=C.cityMakeCar(18,-692,Math.PI/2,false,C.cityEcon.carByName("Sedan"),0);
    if(car){car.ai=false;car.v=car.baseV=0;car.road=null;}
  }
  F.rename=(i,text)=>{
    const t=F.towns[i],s=String(text).replace(/[<>\x00-\x1f]/g,"").trim().slice(0,22);
    if(!s||!t||dist(t)>85)return false;
    F.data.names[i]=s;t.name=s;
    const seat=C.polity?.get(F.townId?F.townId(i):"");if(seat)seat.name=s;
    if(t.mayor)t.mayor.job="Mayor of "+s;
    if(t.site)t.site.name=s;
    if(t.region)t.region.name=s;
    F.save();F.signs.forEach(f=>f());return true;
  };
  /* ---- THE TOWN REGISTER IS THE MAYOR. Ask a town's mayor, in his town,
     and he takes the new name. The name is typed into the platform's own
     text field (window.prompt: the phone's keyboard, a desktop dialog); the
     game has no text entry of its own. F.rename keeps the rules: within
     85 m of the town, 22 characters, no markup. A dead mayor renames nothing
     until the next life seats a new one. */
  function askName(t){
    if(typeof window.prompt!=="function")return null;
    document.exitPointerLock?.();
    const release=()=>{if(C.keys)for(const k in C.keys)C.keys[k]=false;};
    release();
    let s=null;
    try{s=window.prompt("New name for "+t.name,t.name);}catch(_){s=null;}
    release();
    return s;
  }
  const townOf=p=>p&&Number.isInteger(p.frontierMayor)?F.towns[p.frontierMayor]:null;
  F.renameVerb={id:"frontier-rename-town",prio:6,campaignSafe:true,
    label:p=>asIs("Rename "+(townOf(p)?.name||"town")),
    canShow:p=>{const t=townOf(p);return !!(t&&!p.dead&&t.mayor===p&&dist(t)<=190&&!(F.chairTalks&&F.chairTalks(p)));},
    onSelect:p=>{
      const t=townOf(p);if(!t)return;
      const s=askName(t);if(s==null)return;
      const was=t.name;
      if(F.rename(t.id,s)){if(t.name!==was)note("Welcome to "+t.name);}
      else note("A town needs a name");
    }};
  /* ---- WHERE YOU CAN GO. The full map and the phone read this to offer
     Frontier's destinations; no DOM. Lots route to their survey sign. */
  /* What the towns are known for, from their plans (towns.js): the map had their names and their motels, and whoever did not
     happen to drive past never learned that there is an airfield, a prison or a lift. */
  const KNOWN=[["prison","The county prison","fort","under the bluff"],["auction","The auction yard","carlot","cars, nine to six"],["strip","The airfield","airfield","planes for sale on the apron"],["port","The container port","port",""],
    ["wheel","The pier and the wheel","racepark",""],["border","The border","sealed","the arms stay down"],["oil","The oil field","gas","a flare that never goes out"],["surplus","The surplus yard","hardware","what the fort has lost"],
    ["sawmill","The mill","mill","planks"],["light","The lighthouse","light",""],["mine","The mine","mine",""]];
  let sights=null;
  F.sights=()=>{
    if(sights)return sights;if(!F.layoutOf)return[];const L=[];
    F.places.forEach(([,X,Z],i)=>{const D=(F.layoutOf(i)||{}).def;if(!D)return;
      for(const [k,label,icon,note] of KNOWN){const q=D[k];if(q)L.push({x:X+(q.x||0),z:Z+(k==="strip"?D.tower?D.tower.z:(q.z0+q.z1)/2:q.z||0),label,icon,note,kind:"place"});}
      if(D.ski)L.push({x:X+D.ski.base[0],z:Z+D.ski.base[1],label:"The chair lift",icon:"lift",note:"up for twelve dollars, down for nothing",kind:"place"});});
    for(const a of F.airports||[])if(a.ap){const p=a.ap.toWorld(a.ap.plan?(a.ap.plan.x0+a.ap.plan.x1)/2:0,a.ap.kerbZ);L.push({x:p.x,z:p.z,label:a.q.name,icon:"airfield",note:"flights to "+F.airports.filter(b=>b!==a).map(b=>b.q.city).join(", "),kind:"place"});}
    return sights=L;
  };
  F.destinations=()=>{
    const out=F.towns.map((t,i)=>({x:t.x,z:t.z,label:t.name,kind:"town",i}));if(F.lands)for(const q of F.lands.cross)out.push({x:q.x,z:q.z,label:F.lands.short(q.a)+" and "+F.lands.short(q.b),kind:"post"});
    // every motel, by its office door (Juniper's is Gang City's own, on its grid)
    for(const m of C.cityMotels?.()||[]){const d=m.lot.building.door;out.push({x:d.x,z:d.z,label:m.name,kind:"motel"});}
    if(F.level>=3){
      // the ledger is asked only once it exists: asking first would build it
      // in the middle of the world build, before every lot is there
      const Z=F.arena?.realty?C.cityZillow:null,deeds=C.game.cityRealtyOwned||{};
      F.plots.forEach((p,i)=>{
        const d={x:p.front.x,z:p.front.z,label:p.label,kind:"lot"};
        if(Z?Z.isOwned(p.id):!!deeds[p.id])d.owned=true;
        if(p.building)d.built=buildOptions[F.data.deeds[i]]?.title||p.building.name;
        out.push(d);
      });
      for(const l of F.homes){const b=l.building,door=b&&b.door;
        out.push({x:door?door.x:l.cx,z:door?door.z:l.cz,label:b?b.name:"Home",kind:"home"});}
    }
    if(F.level>=5)out.push({x:-2920,z:-2350,label:"Fort Brandt",kind:"landmark"});
    if(F.level>=6)for(const site of C.govComplexes||[]){const s=(F.capitals||[]).find(q=>q.id===site.def.id);out.push(s?{x:s.x,z:s.gate+12,label:s.name,kind:"landmark"}:{x:site.cx,z:site.cz,label:site.def.name,kind:"landmark"});}      // (by the name people use, and to the gate)
    for(const q of F.sights())out.push(q);
    if(F.vane&&F.vane.built)out.push({x:F.vane.x+F.vane.way.x1+4,z:F.vane.z,label:F.vane.name,kind:"landmark"});
    if(F.renner&&F.renner.built)out.push({x:F.renner.x+F.renner.wall.x1+14,z:F.renner.z+F.renner.gate.z,label:F.renner.name,kind:"landmark"});
    return out;
  };
  F.life=()=>{
    let run=false;
    C.onUpdateSorted(48,()=>{
      if(C.game.mode!=="city"||C.game.state!=="playing"){run=false;return;}
      if(run)return;
      run=true;
      // (a phone keeps them asleep, off the roster: after every pause there were sixteen more)
      const has=new Set();if(C.cityPersonsEach)C.cityPersonsEach(p=>{if(Number.isInteger(p.frontierMayor))has.add(p);});else for(const p of C.cityPeds)if(Number.isInteger(p.frontierMayor))has.add(p);
      if(!F.towns.some(t=>t.mayor&&has.has(t.mayor)))citizens();
    });
  };
})(window.CBZ);
