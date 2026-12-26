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
  const tones=[0xeebd98,0xf0c39a,0xe8b58c,0xd8a177,0xc08a5a,0x8a5a3a,0x6b4a32,0x5a3c28];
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
    1:["Half of this town waits for a paper. The other half sells them coffee.","The arms stay down when the law is behind you. Anybody else drives through.","There are men in the desert with a black kite on their cars. If they wave, do not stop."],
    2:["The hotel people stay two weeks and buy everything twice.","White bears, up on the north coast. People laugh until they have seen one.","Silver Fir has honest stones. I would not say that of every town."],
    3:["The auction is in the yard, nine to six. Leave your own car in the marked bay and they sell it for you.","No papers, half the price. Nobody asks more than that.","That rock out in the bay is the old lady Vane's. You drive out when the tide lets you."],
    4:["Harpoon & Gun sells more guns than harpoons these days.","You can smell what sort of day it was. Today it was herring.","If you hear the bell and see nothing, that is the good kind of fog."],
    5:["Nobody leaves the Golden Lantern with more than he brought.","From the top of the wheel you see the bridge, and everybody who comes over it.","They are nicer to you here in the mornings. By night they know what you have left."],
    6:["Behind the depot there is a trail. Where it comes out, the fort's fence lies flat. I did not say that.","The surplus yard sells what the fort has lost.","You get used to the shooting. It is when it stops that one looks up."],
    7:["The company owns the pumps, the diner and most of the roofs.","That flare never goes out. First you miss the stars, then you stop.","Payday is loud. Be somewhere else by nine."],
    8:["The lamps on the towers walk about at night. Do not walk where they walk.","Half the street is visiting. The other half has been visited.","Free by Friday, it says. He does not say which."],
    9:["Blasting Supply sells you what you want and does not ask what for.","When the shift is over there is no chair free in the Last Shift. That is the joke. It was better once.","The road is steep and the trucks are old. Give them room."],
    10:["The planes on the apron with a board on them are for sale. Bring money, not a story.","There is more aeroplane lying dead past the runway than flying over it.","After rain it all goes orange. One week. People marry in it."],
    11:["The smelter shut, and they forgot to tell us to leave.","The trucks do not stop here. The people in them look, though.","There used to be a school. There used to be a lot of things."],
    12:["The tally clerk knows what is in the boxes. For two hundred and fifty, so do you.","Holub sits in the hiring hall from one till five. For the sort of work nobody writes down.","The big house in the cove. Fridays they come in evening dress."],
    13:["Six buildings and a sheriff. That is how many apples go missing.","Pickers come in autumn. Some of them never quite go.","You can hear a car from here for two minutes before it comes. We all look."],
    14:["Keep out of Ash Alley after dark. They are not bad people. They are hungry.","School is out at three. Mind how you drive.","Up on Crown Hill the lawns have more light than the Bottoms has rooms."],
    15:["The burner goes day and night. You will smell of it till Sunday.","Past the last lamp it is only forest, and there are wolves in it.","One street, one mill, one bar. You choose the order."],
    16:["Nobody comes here by mistake. There is no road.","The last boat goes before midnight. After that you are one of us till morning.","Everything on this island came over the pier, and somebody was paid for looking away."]};
  // what he did elsewhere and people talk about: told by two of them, then it is old
  const Q=n=>F.first&&F.first[n]||null,D=n=>F[n]&&F[n].D||null,NEWS=F.localNews=[
    ["load",14,()=>!!(F.first&&F.first.load==="done"),"Somebody came through the gate with a loaded pickup and two men behind him. That was you, wasn't it."],
    ["loadrob",14,()=>!!(F.first&&F.first.load==="robbed"),"There is a woman asking everybody for a grey green pickup."],
    ["vane",3,()=>!!(D("vane")&&D("vane").gone),"The old lady on the rock is dead. There is no light out there any more."],
    ["holub",12,()=>!!(D("renner")&&(D("renner").done||0)>=2),"You do things for Holub. Then I have not seen you."],
    ["hunt",12,()=>!!(D("renner")&&D("renner").hunt),"There were two men here asking what you look like. I said I had never seen you. I had."],
    // what one hears of a place before one has been there (what came of it, its own file says: captives.js, voss.js, night_boat.js)
    ["caged",10,()=>!Q("desert"),"They hold somebody in a cage out in the sand. His sister sits in Mesa Verde with three thousand dollars."],
    ["yard",15,()=>!Q("north"),"There is a woman in Red Bluff, before the prison. Her brother is inside, and she has four thousand dollars."],
    ["nightboat",12,()=>!!(D("renner")&&!D("renner").gone),"Mondays and Thursdays the dogs along the coast bark at midnight. There is no light out there. There is a boat."]];
  const nice=s=>String(s||"").toLowerCase().replace(/(^|[\s&-])([a-z])/g,(m,a,b)=>a+b.toUpperCase()),hail=h=>h<11.5?"Morning.":h<17.5?"Afternoon.":"Evening.";
  F.localSays=(rec,town,h,bad)=>{
    if(bad){rec.bad=day();return["They say you cleaned out "+bad+". Walk on.","I know what you did at "+bad+". So does everybody.","We had a quiet street until you went into "+bad+"."][(rec.k||0)%3];}
    if(rec.bad!=null&&day()-rec.bad<3)return"";
    const n=++rec.n;if(n===1)return"";if(n===2)return hail(h);
    if(n===3&&!rec.first)return["Back again. Good.","You again. That is how I like it.",hail(h)+" The same as last time?"][(rec.k||0)%3];
    if(n===3)return[hail(h)+" "+rec.first+", since we keep meeting.","You are about a good deal. "+rec.first+".",rec.first+" is the name. You have a face one remembers."][(rec.k||0)%3];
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
