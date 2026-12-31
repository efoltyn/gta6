/* WHAT A COUNTRY BUILDS WHEN IT IS AFRAID.

   Missiles, then an aeroplane nobody sees, then the bomb. Each is a programme: so much money, a day's share at a time out of
   the country's own treasury, and so many days at the least; dear for a town, and rare. And each stands somewhere, so it can
   be lost:
     missiles   the launching pads       two at a time
     the B-2    the first hangar         one
     the bomb   the ammunition bunker    one, after two hours of play and more
   HIT where it is made, half of it is gone, and nothing goes on until the place stands again (town_bases.js). STOLEN: the plans
   lie in the office of the base. Whoever takes them sets the work back, and somebody who cannot stand that country pays for
   them at his own gate, and gets on faster with his.

   USED only in a war (town_wars.js). A launcher fires at the other's base or his town, for real: the missile leaves its pad,
   flies low over the country and comes down (city/aircraft.js cityCruiseMissile). The bomb only by somebody who is losing his
   own gate, or has been hit by one. Who is there is told: the telephone, the sirens, a minute and a half and more to be
   somewhere else. What it hits stays broken while there is war (city/demolition.js). And nobody forgives a bomb: all the others
   turn on him, and his victim answers if he can.
     CBZ.townArms { state(), start(i, what), of(i), fire(i, j), day(d) }      kept with the city: cityWorld.townArms
   LOAD: after town_bases.js, realm.js, town_wars.js                                                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||C.townArms)return;
  const max=Math.max,min=Math.min,hyp=Math.hypot,R=()=>F.realm||null,PW=()=>C.polwar,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},you=()=>C.player&&C.player.pos&&!C.player.dead?C.player.pos:null;
  // cost, the least days, the size of base it needs, where it is made (module, part), what one says when it is there
  const WHAT={missiles:{cost:12e3,days:10,size:3,at:[2,11],done:n=>n+" has shown off two new missiles at a military parade."},b2:{cost:6e4,days:40,size:3,at:[2,5],done:n=>"A stealth bomber has been spotted landing in "+n+"."},bomb:{cost:9e4,days:60,size:2,at:[1,11],done:n=>"An underground blast near "+n+" last night may have been a nuclear test, experts say."}};
  const WARN=95,PART=(m,p)=>C.baseShapes[["post","camp","field"][m]].parts.find(q=>q.id===p);
  const id=i=>R().id(i),mil=i=>PW()&&PW().militaryOf(id(i)),name=i=>R().short?R().short(i):F.places[i][0],news=s=>{if(C.cityFeed)C.cityFeed(s,null,{app:"news",from:"City Desk"});},tell=(s,who)=>{if(C.speech&&C.speech.phone)safe(()=>C.speech.phone(s,{name:who,secs:max(3,s.length*.066)}));};
  const hash=(a,b,c)=>C.hash01?C.hash01(a*7.3+b,b*3.1+c,0x6b0+c):.5,has=(m,k)=>Math.floor(m/Math.pow(2,k))%2===1;
  const fresh=()=>({v:1,p:{7:{k:"bomb",put:27e3,days:18}},plans:null,told:0});let spare=null;
  const book=()=>{const w=C.cityWorldEnsure?safe(C.cityWorldEnsure,null):null;if(!w)return spare||(spare=fresh());if(!w.townArms||w.townArms.v!==1)w.townArms=fresh();return w.townArms;},of=i=>book().p[i]||null;
  const down=(i,k)=>{const b=F.bases[i],[m,p]=WHAT[k].at;return!!b&&has(b.hurt[m],p);};
  function can(i,k){const m=mil(i),q=R().of(i);if(!m||q.over!=null)return false;if(R().size(i,"base")<WHAT[k].size)return false;return k==="missiles"?(m.missiles||0)<8:k==="b2"?!(m.b2>0)&&(m.missiles||0)>1:!(m.warheads>0)&&!(q.wealth<.55);}      // (a bomb takes more than a mountain and a grudge: the rich ones only)
  function start(i,k){if(!R()||!WHAT[k]||of(i)||!can(i,k))return false;book().p[i]={k,put:0,days:0};return true;}
  // which of them a country wants next, if it wants any at all
  function wants(i,d){const a=R().of(i).temper;if(!a||a.arms<.5||hash(i,d,1)>.07)return null;for(const k of ["missiles","b2","bomb"])if(can(i,k)&&(k!=="missiles"||(mil(i).missiles||0)<4))return k;return null;}
  function build(i){
    const q=of(i),w=WHAT[q.k];if(down(i,q.k)){if(!q.hit){q.hit=1;q.put=Math.round(q.put*.5);}return;}q.hit=0;if(q.stop>0){q.stop--;return;}const n=Math.round(min(w.cost/w.days,w.cost-q.put));if(n>0&&!R().pay(i,n,w.name))return;q.put+=n;q.days++;if(q.put<w.cost-1||q.days<w.days)return;
    const m=mil(i);if(q.k==="missiles")m.missiles=(m.missiles||0)+2;else if(q.k==="b2")m.b2=(m.b2||0)+1;else m.warheads=(m.warheads||0)+1;delete book().p[i];news(w.done(name(i)));
  }

  // ---------------------------------------------------------------- used
  const AIR=[];
  function target(j,salt){
    const b=F.bases[j],p=you(),his_=F.moves?F.moves.foe(j):-1,E=F.recon&&his_>=0?F.recon.known(his_,j).filter(q=>/missiles|planes|ammo|armour/.test(q.k)):[];if(E.length&&hash(j,salt,5)<.8){const q=E[Math.floor(hash(j,salt,6)*E.length)%E.length];return{x:q.x,z:q.z,what:"the base"};}if(b&&b.size&&hash(j,salt,2)<.55){const L=[];for(let m=0;m<b.size;m++)for(const q of C.baseShapes[["post","camp","field"][m]].parts)if(has(b.here[m],q.id)&&!has(b.hurt[m],q.id)&&q.hp<200&&!/wall|flag/.test(q.name))L.push(q);if(L.length){const q=L[Math.floor(hash(j,salt,3)*L.length)%L.length],w=b.at(q.x,q.z);return{x:w.x,z:w.z,what:"the base"};}}
    const [,x,z]=F.places[j],his=l=>!!(C.cityOwnsLot&&C.cityOwnsLot(l)||C.cityHome&&C.cityHome.hasKey&&C.cityHome.hasKey(l)),L=(C.city&&C.city.arena&&C.city.arena.lots||[]).filter(l=>l&&l.building&&!l.demolished&&Math.abs(l.cx-x)<300&&Math.abs(l.cz-z)<300&&!/hospital|school|cityhall/.test(l.kind||"")&&!his(l)&&!(p&&hyp(l.cx-p.x,l.cz-p.z)<45));
    if(!L.length)return{x:x+30*(hash(j,salt,4)-.5),z:z+90,what:"the town"};const l=L[Math.floor(hash(j,salt,5)*L.length)%L.length];return{x:l.cx,z:l.cz,what:l.building.name||"the town"};
  }
  const there=j=>{const p=you();return!!p&&R().at(p.x,p.z)===j;};
  /* A minute and a half before: whoever is in that town hears it on the telephone and from the roofs. */
  function warn(j,s){if(!there(j))return;tell(s,"Civil defence, "+name(j));if(C.warHome&&C.warHome.siren)C.warHome.siren(true);}
  function fire(i,j,now){
    const m=mil(i),b=F.bases[i];if(!m||!(m.missiles>0)||!b||!C.cityCruiseMissile||down(i,"missiles")&&!(F.under&&F.under.ready(i)))return false;const pad=[11,12,13].map(p=>PART(2,p)).find(q=>!has(b.hurt[2],q.id))||PART(2,11),a=b.at(pad.x,38),salt=Math.round((C.now||0)/1000)%9973,t=target(j,salt);m.missiles--;
    const o={from:{x:a.x,z:a.z},target:{x:t.x,z:t.z},delay:now?1:WARN,byPlayer:false,by:null,site:"town:missile",onImpact:()=>{const L=AIR.findIndex(q=>q.h===h);if(L>=0)AIR.splice(L,1);}},h=safe(()=>C.cityCruiseMissile(o),null);if(!h){m.missiles++;return false;}AIR.push({h,i,j});warn(j,"EMERGENCY ALERT: "+name(i)+" has launched a missile at us. Stay away from the army base and get to shelter now.");news(name(i)+" has launched a missile at "+name(j)+".");return true;
  }
  function bomb(i,j){
    const m=mil(i),b=F.bases[i];if(!m||!(m.warheads>0)||!(m.b2>0)||!b||!C.cityStrikeFlight)return false;const [,x,z]=F.places[j],t={x:x+40*(hash(i,j,6)-.5),z:z+40*(hash(i,j,7)-.5)};m.warheads--;AIR.push({bomb:true,t:WARN+15,i,j,x:t.x,z:t.z});warn(j,"EMERGENCY ALERT: A nuclear bomber from "+name(i)+" is heading here. This is not a drill. Get out of town now.");news(name(i)+" has sent a stealth bomber toward "+name(j)+".");return true;
  }
  function fly(q){
    const b=F.bases[q.i],f=safe(()=>C.cityStrikeFlight({x:q.x,z:q.z,jets:1,bombs:1,airframe:"b2",kind:"nuke",from:{x:b.x,z:b.z},by:null,byPlayer:false,stateAct:true,side:"enemy",label:name(q.j),onImpact:(im,fl,n)=>{if(n!==1)return;after(q.i,q.j,im.x,im.z);}}),null);if(!f){const m=mil(q.i);if(m)m.warheads++;return false;}return true;
  }
  // nobody forgives it
  function after(i,j,x,z){
    if(F.baseBlast)F.baseBlast(x,z,{power:14,radius:20});if(F.under&&F.under.near(j,x,z)<70)F.under.hit(j,"nuke");const m=mil(j);if(m){m.soldiers=Math.round(m.soldiers*.6);m.nuked=(C.worldDay?C.worldDay():0);}if(j&&R().worn){R().worn(j,"base",.7);R().worn(j,"house",.8);}
    for(let k=0;k<F.places.length;k++)if(k!==i&&R().sour)R().sour(k,i,-50,"the bomb");news(name(i)+" has dropped a nuclear bomb on "+name(j)+".");
    // who was his friend goes to war for it, if he is at peace
    if(PW())for(let k=0;k<F.places.length;k++)if(k!==i&&k!==j&&R().allied(j,k)&&!PW().activeWarFor(id(k))&&!PW().activeWarFor(id(i))){PW().declareWar(id(k),id(i),{});break;}
  }
  // ---------------------------------------------------------------- a day of all of them
  function day(d){
    if(!F.on||!R()||!PW()||!F.bases)return;for(let i=1;i<F.places.length;i++){const y=R().yours&&R().yours(i);if(of(i)){if(R().of(i).over!=null)delete book().p[i];else build(i);}else if(!y){const k=wants(i,d);if(k)start(i,k);}}
    for(const w of PW().allWars()){if(!w.fronts||!w.fronts[0])continue;for(const s of [0,1]){const i=R().index(w.sides[s]),j=R().index(w.sides[1-s]);if(i<=0||j<0||R().yours&&R().yours(i))continue;const m=mil(i),p=s?1-w.fronts[0].position:w.fronts[0].position;
      if(m.warheads>0&&m.b2>0&&!AIR.some(q=>q.bomb)&&(p<.24&&hash(i,d,8)<.5||m.nuked!=null&&d-m.nuked>1&&d-m.nuked<9)){if(bomb(i,j)){m.nuked=null;continue;}}if(m.missiles>0&&d-w.startedDay>1&&AIR.length<2&&hash(i,d,9)<.28)fire(i,j);}}
  }

  // ---------------------------------------------------------------- the plans
  /* In the office of the base, on the table under the map. Who has them is written to by the one who can stand that country least. */
  function buyer(i){let b=-1,l=1e9;for(let k=0;k<F.places.length;k++){if(k===i||R().of(k).over!=null||!F.bases[k]||F.bases[k].size<2)continue;const v=R().likes(i,k);if(v<l){l=v;b=k;}}return b;}
  function near(){const p=you();if(!p)return null;const B=book();for(const b of F.bases){if(!b||!b.size)continue;if(of(b.i)&&!of(b.i).stop&&!B.plans){const q=b.at(45.4,37.7);if(hyp(q.x-p.x,q.z-p.z)<2.2)return{what:"take",b,x:q.x,z:q.z};}if(B.plans&&B.plans.to===b.i&&hyp(b.gate.x-p.x,b.gate.z-p.z)<9)return{what:"give",b,x:b.gate.x,z:b.gate.z};}return null;}
  const price=()=>{const q=book().plans;return q?q.pay:0;},money=n=>"$"+Math.round(n).toLocaleString("en-US");
  function take(z){const i=z.b.i,q=of(i);if(!q)return;const to=buyer(i),w=WHAT[q.k];q.stop=8;const B=book();B.plans={from:i,k:q.k,to,pay:Math.round((3e3+min(27e3,q.put*.3))/500)*500};if(C.sfx)safe(()=>C.sfx("paper"));if(F._bases&&F._bases.G)F._bases.G.angry(z.b);if(to>=0)LATER.push({t:45,f:()=>{if(B.plans)tell("We know you have the plans from "+name(i)+". Bring them to our base in "+name(to)+" and we'll pay you "+money(B.plans.pay)+", no questions asked.","Army intelligence, "+name(to));if(B.plans&&C.fullMap&&C.fullMap.setWaypoint)safe(()=>C.fullMap.setWaypoint(F.bases[to].gate.x,F.bases[to].gate.z,"The gate in "+name(to),{exact:true}));}});}
  function give(z){const B=book(),q=B.plans;if(!q)return;B.plans=null;if(C.city&&C.city.addCash)C.city.addCash(q.pay);if(C.sfx)safe(()=>C.sfx("coin"));R().sour&&R().sour(q.from,q.to,-12,"the plans");const p=of(q.to);if(p&&p.k===q.k)p.put=min(WHAT[q.k].cost,p.put+WHAT[q.k].cost*.35);else if(!p&&can(q.to,q.k))book().p[q.to]={k:q.k,put:WHAT[q.k].cost*.35,days:Math.round(WHAT[q.k].days*.35)};}
  const LATER=[];let wired=false,last=-1;const token={x:0,z:0,pos:null,q:null};
  function wire(){const I=C.interactions;if(wired||!I||!I.registerZone)return;wired=true;I.registerZone({id:"town-plans",kind:"plans",prio:58,radius:9,find:()=>{const q=near();if(!q)return null;token.x=q.x;token.z=q.z;token.q=q;return token;},options:[
    {id:"plans-take",slot:"e",label:"Take the plans",canShow:()=>!!token.q&&token.q.what==="take",onSelect:()=>take(token.q)},{id:"plans-give",slot:"e",label:()=>"Hand over the plans, "+money(price()),canShow:()=>!!token.q&&token.q.what==="give",onSelect:()=>give(token.q)}]});}
  let acc=0;function step(dt){for(let k=LATER.length-1;k>=0;k--)if((LATER[k].t-=dt)<=0)safe(LATER.splice(k,1)[0].f);for(let k=AIR.length-1;k>=0;k--){const q=AIR[k];if(q.bomb&&(q.t-=dt)<=0){AIR.splice(k,1);fly(q);}else if(q.h&&!q.h.alive&&q.h.impact!==undefined&&q.h.launched)AIR.splice(k,1);}
    if((acc+=dt)<1)return;acc=0;if(!C.game||C.game.mode!=="city"||!F.on||!R())return;wire();if(C.worldIsMine&&!C.worldIsMine())return;const d=C.worldDay?C.worldDay():0;if(d!==last){const f=last<0;last=d;if(!f)day(d);}}
  if(C.onUpdate)C.onUpdate(46.6,step);
  C.townArms={start,of,fire,bomb,day,step,WHAT,after,state:()=>({programmes:Object.entries(book().p).map(([i,q])=>name(i)+" "+q.k+" "+Math.round(q.put/WHAT[q.k].cost*100)+"%"),air:AIR.length,plans:book().plans})};
})(window.CBZ);
