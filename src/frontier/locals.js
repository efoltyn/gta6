/* THE SAME FACES. Whoever sits on the bench, stands by the fire, keeps the door of the bar is the same
   person tomorrow (a post's body is drawn from its place: city/occupy.js). What was missing is that they
   had no hours, bathers at four in the morning, and that nobody ever knew you.

   They know you by how often they have seen you come by (again counts when a few hours of theirs have gone:
   five minutes of yours, or a night slept). First a look. Then a word. Then a name. After that they tell you
   something, and what they tell is true of their town. If you have robbed a shop there they know that too,
   and it is the only thing they will talk about, once, and then not for three days. Who is dead stays
   dead, and somebody else has his place on the bench, or nobody.

     F.localHours(job, tag, kind)     when somebody of that trade is there: [from, to, from, to ...]
     F.localOn(id, h)                 is he there at this hour, and alive
     F.local(ped, {id, town, job})    this body is he (street.js posts them)
     F.localSays(rec, town, h, bad)   what he says to you this time, "" for only a look
   Kept with the life: F.data.locals                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game||{},LIVE=new Map(),WHO=new Map(),day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  // Original place names survive a mayor renaming a town. Household size and foot traffic
  // are separate from appearance. The census counts real doors, including new flats as they open.
  // Each row is [chance of two adults, daytime foot traffic multiplier, skin weights, dark hair share].
  // Eight colours from city/peds.js, present in every town. No profession or disposition uses this table.
  const PEOPLE={
    "Juniper":     [.79,2.55,[14,12,13,15,15,13,10, 8],.63],
    "Salt Flats":  [.74,2.10,[ 6, 6,10,27,26,13, 7, 5],.82],
    "Pinecrest":   [.70,2.20,[27,22,18,12, 9, 5, 4, 3],.43],
    "Westhaven":   [.85,2.35,[ 9,13,17,21,19,10, 6, 5],.68],
    "Cape Harbor": [.72,2.05,[19,17,14, 9, 9,10,11,11],.55],
    "Lantern Key": [.66,2.95,[ 8, 7,10,11,15,19,17,13],.74],
    "Coldwater":   [.78,1.90,[23,19,22,14, 9, 5, 5, 3],.52],
    "Mesa Verde":  [.81,2.25,[ 4, 5, 9,18,24,20,12, 8],.80],
    "Red Bluff":   [.68,2.00,[12,15,24,19,13, 8, 5, 4],.65],
    "Iron Pass":   [.73,1.85,[16,11,13,17,18,11, 8, 6],.61],
    "Marigold":    [.80,2.40,[ 5, 8,13,24,19,13,10, 8],.76],
    "Copper Bend": [.69,1.75,[ 9,11,10,14,17,15,13,11],.72],
    "Southport":   [.76,2.75,[ 6, 7, 8,10,14,17,20,18],.78],
    "Orchard Row": [.89,1.95,[13,12,16,25,16, 8, 6, 4],.69],
    "Rivergate":   [.84,3.00,[11,12,10,12,13,15,14,13],.67],
    "Timberline":  [.76,1.80,[21,24,16,11,12, 7, 5, 4],.46],
    "Port Dawn":   [.82,2.85,[ 4, 5, 6, 8,12,19,25,21],.85],
    "Saltlands":   [.77,2.00,[ 3, 4, 7,15,28,23,13, 7],.86]
  };
  const tones=[0xe5bfad,0xe8c4b4,0xdfb7a3,0xd0a389,0xba8b6f,0x845c45,0x6b4937,0x583d2e];
  const profiles=new Map();
  for(const [name,[pair,street,weights,dark]] of Object.entries(PEOPLE)){
    profiles.set(name,{pair,street,
      skin(u){let n=u*100;for(let k=0;k<weights.length;k++)if((n-=weights[k])<0)return tones[k];return tones[7];},
      hair(u){return u<dark*.5?0x121315:u<dark?0x2a2018:u<dark+(1-dark)*.5?0x4a3526:u<dark+(1-dark)*.78?0x7a4a2e:0xa87c47;}
    });
  }
  F.populationOf=town=>profiles.get(town);
  F.populationAt=(x,z)=>{
    const i=F.lands?.at(x,z);
    return profiles.get(i===F.places.length?"Saltlands":F.places[i]?.[0]);
  };
  const AGAIN=2.6,now=()=>day()*24+(hour()+18)%24,mem=()=>{const d=F.data||(F.mem0=F.mem0||{});return d.locals||(d.locals={});},heard=()=>{const d=F.data||(F.mem0=F.mem0||{});return d.heard||(d.heard={});};
  F.localsAnew=()=>{if(F.data){delete F.data.locals;delete F.data.heard;}F.mem0=null;for(const q of LIVE.values())q.p.nameKnown=false;};
  // ---------------------------------------------------------------- their hours
  const ALWAYS=/border guard|gate guard|vagrant|drifter|lighthouse|scrapper/,HOURS=[[/bather|lifeguard|ice cream/,[9.5,18.5]],[/ski|lift hand|tourist/,[9,19.5]],[/broker|clerk|bank|salesman|customs|bail|fishmonger|surplus|recruit|visitor|teller/,[8.5,18]],[/newspaper/,[6.5,18]],[/old |retired|veteran/,[8.5,20.5]],[/farm|picker|sawyer|logger|yard hand|roughneck|engineer|miner|mechanic|fuel hand|fisherman|deckhand|docker/,[6.5,19]]];
  F.localHours=(job,tag,kind)=>{const j=String(job||"");if(tag==="stock")return[6,21];if(ALWAYS.test(j))return[0,24];if(kind==="bar"||kind==="casino")return/doorman/.test(j)?[17.5,26]:[15.5,25.5];if(/fire$/.test(tag||""))return[5.2,9,16,25];for(const [r,h] of HOURS)if(r.test(j))return h;return[7.5,21];};
  const within=(L,h)=>{for(let k=0;k+1<L.length;k+=2)if(h>=L[k]&&h<L[k+1]||h+24>=L[k]&&h+24<L[k+1])return true;return false;};
  F.localPlan=(id,o)=>{WHO.set(id,o);o.hours=o.hours||F.localHours(o.job,o.tag,o.kind);return o;};
  F.localOn=(id,h)=>{const o=WHO.get(id),m=mem()[id];return !!o&&!(m&&m.dead)&&within(o.hours,h==null?hour():h);};
  // ---------------------------------------------------------------- what there is to say (every line is true of its town)
  const TALK=F.localTalk={
    1:["Half the people in town are waiting on some kind of permit. The other half work at the coffee shops.","The border gate stays shut if you've got cops on you. Otherwise you can drive right through.","Watch out for trucks with a black kite on the door. That's a militia, and they rob people. Don't stop for them."],
    2:["Tourists come here for two weeks and buy everything. I'm not complaining.","There are polar bears up on the north coast. I'm serious. Don't go hiking up there without a gun.","If you want real diamonds, go to Silver Fir. Everywhere else, get them checked first."],
    3:["The car auction runs nine to six. If you've got one to sell, park it in the marked spot and they'll take care of it.","You can sell a car here without the title. You only get half price, but they don't ask questions.","Old Mrs. Vane lives out on that rock in the bay. You can drive there at low tide, but don't get stuck."],
    4:["If you need a gun, try Harpoon & Gun. They've got the best selection around here.","Sorry about the smell. The herring boats came in today.","The fog's so bad some mornings you can't see the end of the pier. Slow down if you're driving."],
    5:["Don't go to the Golden Lantern thinking you'll win. I lost two hundred bucks in there last week.","You should ride the Ferris wheel. You can see all the way to the bridge from up there.","The casino staff are really nice to you until you run out of money."],
    6:["There's a trail behind the depot that comes out where the fort's fence is down. You didn't hear that from me.","The surplus store sells army gear cheap. A lot of it walks right out of the fort.","That shooting's just the army practicing. You get used to it."],
    7:["The oil company owns everything here. The gas station, the diner, even my apartment.","That gas flare burns all night. I had to buy blackout curtains.","Friday's payday, and it gets rowdy. I'd be out of the bars by nine."],
    8:["They've got searchlights on the prison towers. Stay out of them at night, because they'll shoot.","Most people in town are here to visit somebody in the prison.","That lawyer with the \"Free by Friday\" sign? My cousin hired him two years ago. He's still in."],
    9:["You can buy dynamite at Blasting Supply. They don't even ask what it's for.","Good luck getting a seat at the Last Shift after the mine lets out.","Careful on the mountain road. Those ore trucks can't stop on the way down."],
    10:["See the planes with the signs on them? Those are for sale, if you've got the cash.","There's a whole airplane graveyard past the runway. Hundreds of them.","You should see it after it rains. The whole desert turns orange with flowers. People get married out there."],
    11:["Ever since the smelter closed there's no work here. Most people my age have moved away.","We get plenty of trucks driving through. Nobody ever stops.","We used to have a school here. Now the kids ride a bus for an hour."],
    12:["Pay the shipping clerk two hundred and fifty bucks and he'll tell you what's in the containers.","If you need off-the-books work, ask for Holub. He's in the hiring hall from one to five.","Some rich guy throws a party every Friday at that big house in the cove. You have to dress up to get in."],
    13:["We've got six buildings and a sheriff. Mostly he chases kids out of the orchards.","People come for the apple harvest in the fall, and some of them end up staying. That's how I got here.","We don't get a lot of visitors. I heard your car coming two minutes ago."],
    14:["Stay out of Ash Alley at night. People get mugged there.","School gets out at three, so please slow down around here.","You should see the houses up on Crown Hill. I can't even afford to park there."],
    15:["That smoke's from the sawmill. It gets in your clothes and never comes out.","There's nothing but woods past the edge of town, and there are wolves out there.","This is pretty much it. One street, one mill, and one bar."],
    16:["How'd you even get here? There's no road.","The last ferry's just before midnight. Miss it and you're stuck here until morning.","Half the stuff on this island is smuggled. The guy at the pier gets paid not to look."]};
  // what he did elsewhere and people talk about: told by two of them, then it is old
  const Q=n=>F.first&&F.first[n]||null,D=n=>F[n]&&F[n].D||null,NEWS=F.localNews=[
    ["load",14,()=>!!(F.first&&F.first.load==="done"),"Were you the one who drove that pickup through with two guys chasing it? That was crazy."],
    ["loadrob",14,()=>!!(F.first&&F.first.load==="robbed"),"Some woman's going around asking if anybody's seen her pickup. Gray-green, she said."],
    ["vane",3,()=>!!(D("vane")&&D("vane").gone),"Did you hear old Mrs. Vane died? It's strange not seeing the light on out there."],
    ["holub",12,()=>!!(D("renner")&&(D("renner").done||0)>=2),"I heard you work for Holub. I don't want any trouble."],
    ["hunt",12,()=>!!(D("renner")&&D("renner").hunt),"Two guys came by asking about you. I told them I'd never seen you, but you should be careful."],
    // what one hears of a place before one has been there (what came of it, its own file says: captives.js, voss.js, night_boat.js)
    ["caged",10,()=>!Q("desert"),"There's a woman in Mesa Verde whose brother got kidnapped by some militia. She's offering three thousand dollars to get him back."],
    ["yard",15,()=>!Q("north"),"There's a woman who hangs around outside the prison in Red Bluff. She'll pay four thousand dollars to anyone who can get her brother out."],
    ["nightboat",12,()=>!!(D("renner")&&!D("renner").gone),"There's a smuggler's boat that comes in at midnight on Mondays and Thursdays with its lights off. It sets off every dog on the coast."]];
  const nice=s=>String(s||"").toLowerCase().replace(/(^|[\s&-])([a-z])/g,(m,a,b)=>a+b.toUpperCase()),hail=h=>h<11.5?"Morning.":h<17.5?"Afternoon.":"Evening.";
  F.localSays=(rec,town,h,bad)=>{
    if(bad){rec.bad=day();return["I heard you robbed "+bad+". Get away from me.","Everybody knows you robbed "+bad+".","This was a safe street until you robbed "+bad+"."][(rec.k||0)%3];}
    if(rec.bad!=null&&day()-rec.bad<3)return"";
    const n=++rec.n;if(n===1)return"";if(n===2)return hail(h);
    if(n===3&&!rec.first)return["Hey, you're back.","Hey, good to see you again.",hail(h)+" How's it going?"][(rec.k||0)%3];
    if(n===3)return[hail(h)+" "+rec.first+", since we keep meeting.","I keep running into you. I'm "+rec.first+".","I'm "+rec.first+", by the way. I've seen you around."][(rec.k||0)%3];
    const K=heard();for(const [id,t,on,line] of NEWS)if(t===town&&(K[id]||0)<2&&!(rec.told||"").includes(id)&&on()){K[id]=(K[id]||0)+1;rec.told=(rec.told||"")+" "+id;return line;}
    const L=TALK[town]||[],k=rec.t||0;if(k<L.length){rec.t=k+1;return L[(k+(rec.k||0))%L.length];}return hail(h);
  };
  // the shop he robbed in this town, by its own ledger (city/racket.js), or null
  F.badName=town=>{const T=F.towns&&F.towns[town];if(!T||!T.shops||!C.cityVendorRefuses)return null;for(const l of T.shops){let r=false;try{r=!!C.cityVendorRefuses({vendor:l});}catch(e){}if(r&&l.building&&l.building.name)return nice(l.building.name);}return null;};
  // ---------------------------------------------------------------- the bodies
  F.local=(p,o)=>{
    if(!p||!o||!o.id)return;const M=mem();if(M[o.id]&&M[o.id].dead)delete M[o.id];              // (a shop goes on when its keeper is dead: the next one knows nothing of you)
    const r=M[o.id]||(M[o.id]={n:0,d:-99,k:Math.floor(H(o.id.length*3.1+[...o.id].reduce((a,c)=>a*31+c.charCodeAt(0)&65535,7),o.town||0,0xc1)*997)});
    if(o.job==="keeper"){r.first="";p._local=o.id;LIVE.set(o.id,{p,o,r});return;}                // (the city names him by his trade)
    if(r.name)p.name=r.name;else if(p.name)r.name=String(p.name);r.first=String(r.name||"").split(" ")[0]||"Sam";p.nameKnown=r.n>=3;p._local=o.id;LIVE.set(o.id,{p,o,r});
  };
  const free=p=>p&&!p.dead&&!p._gone&&!p._dormant&&!(p.ko>0)&&!p.rage&&!p.restraint&&!(p.alarmed>0)&&!/flee|fight|confront|surrender/.test(p.state||"");
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.82,dt=>{
    if((acc+=dt||0)<.5)return;acc=0;const P=C.player,you=P&&P.pos;if(!you||P.dead||g.mode!=="city"||g.state&&g.state!=="playing")return;
    for(const [id,q] of LIVE){
      const p=q.p;if(p.dead){if(!q.r.dead){q.r.dead=true;if(F.save)try{F.save();}catch(e){}}LIVE.delete(id);continue;}if(p._gone||!p._dormant&&C.cityPeds&&C.cityPeds.indexOf(p)<0){LIVE.delete(id);continue;}
      if(now()-q.r.d<AGAIN||P.driving||(g.wanted|0)>0||!p.pos||Math.abs(p.pos.x-you.x)>5||Math.abs(p.pos.z-you.z)>5||Math.abs((p.pos.y||0)-(you.y||0))>1.6||!free(p)||C.cityHasGun&&C.cityHasGun())continue;
      if(C.npcOccluded&&C.camera&&C.npcOccluded(p.pos.x,p.pos.y||0,p.pos.z,C.camera))continue;
      q.r.d=now();p._faceT=1.5;const s=F.localSays(q.r,q.o.town,hour(),F.badName(q.o.town));if(q.r.first)p.nameKnown=q.r.n>=3;if(s&&C.citySay)F.speak(p,s,Math.min(7,2+s.length*.05));if(F.save)try{F.save();}catch(e){}break;
    }
    // whoever keeps a shop here knows you as well
    const i=F.townHere?F.townHere(you.x,you.z):-1,T=i>=0&&F.towns&&F.towns[i];if(T&&T.shops)for(let k=0;k<T.shops.length;k++){const l=T.shops[k],v=l.building&&l.building.vendor;if(v&&!v._local&&v.pos&&Math.abs(v.pos.x-you.x)<7&&Math.abs(v.pos.z-you.z)<7)F.local(v,{id:"keeper:"+i+":"+nice(l.building.name),town:i,job:"keeper"});}
  });
  F.localsLive=LIVE;
})(window.CBZ);
