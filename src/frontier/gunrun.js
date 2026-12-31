/* ARLEN FITCH, IMPORT AND EXPORT. A desk in the belly of a dead airliner in Marigold's boneyard, two telephones, and he has never
   carried a crate in his life. Countries that buy rifles need somebody who drives them there. He knows who buys, and he knows
   you. (The loads: arms.js. Who else wants them: convoy.js)

   BY ROAD   a Longhauler stands at the seller's gate, thirty-six crates in it; or three pickups with a gun on each, and you drive
             the first. To the buyer's gate. The road between belongs to nobody.
   BY AIR    an Atlas beside a runway, two gun trucks or a tank chained down in it. Down again on the other's field, and stand still.
   RELABEL   cartridges from a country nobody may buy from, forty years old. The crates have to say something else before they
             arrive. Twice the money. Whoever opens one that was not painted knows at once; the others find out later, or never.
   What arrives is what is paid. What does not arrive, somebody has. After the third load a man from the government asks about him.

   He also buys: rifles that fell off somebody else's lorry, and gold (goldhouse.js), without a question and for less than half.

     F.gunrun.offers()   what he has today     F.gunrun.take(o)   that one     F.gunrun.job()   the one you have, or null
     F.gunrun.handOver() at the gate           F.gunrun.sell(car) what he pays for what lies in it
   Kept in the life's own record: F.data.gun.   LOAD: after convoy.js, airports.js, street.js                                    */
(function(C){
  "use strict";
  const F=C&&C.frontier,A=F&&F.arms,V=F&&F.convoy,L=C&&C.loads;if(!A||!V||!L)return;
  const g=C.game||{},Q=F.realm,M=F.moves,short=Q.short,{hypot,max,min,round,floor,sin,cos,PI}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[gunrun]",e);return d;}};
  const P=()=>C.player,me=()=>C.player&&C.player.pos,D=(a,b)=>hypot(a.x-b.x,a.z-b.z),day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,now=()=>C.worldDay?C.worldDay():day()+hour()/24,$=n=>"$"+round(n).toLocaleString("en-US"),note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||3);},say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||3.4)),unseen=(x,z)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:max(0,F.height(x,z))+1.4,z}),gps=(q,t)=>{const A_=C.phoneApps;if(A_&&A_.gps)safe(()=>A_.gps(q.x,q.z,t));},ring=o=>{if(C.phoneApps&&C.phoneApps.ring)safe(()=>C.phoneApps.ring(o));},text=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:who(),text:t,priority:2}));},pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(round(n));if(C.sfx)C.sfx("coin");};
  // (his book is this life's: a new life is a stranger to him)
  const B=()=>{const d=F.data;return d.gun||(d.gun={met:0,done:0,job:0,pay:0,mark:0,cool:-9,law:0,by:"fitch",hot:[]});},save=()=>{if(F.save)safe(()=>F.save());},who=()=>B().by==="pell"?"Nora Pell":"Arlen Fitch";
  const YARD={x:F.places[10][1]+342,z:F.places[10][2]-154};
  const job=()=>B().job?A.job(B().job):null,S={stand:null,men:[],plane:null,paint:0,mx:null};

  // ---------------------------------------------------------------- what he has today
  const FIELD=i=>(F.airports||[]).find(a=>a.spec&&a.spec.city===F.places[i][0]),near=i=>M.foe(i)<0,dist=(a,b)=>A.path(A.gate(a),A.gate(b)).len;
  const plain=j=>!!j&&j.st==="wait"&&!j.by&&Q.size(j.a,"base")>0;
  function offers(){
    const d=day(),n=B().done,O=[],mil=i=>i!==16&&F.bases&&F.bases[i]&&F.bases[i].size>0;
    // one that is waiting for a driver anyway: what two countries have agreed on
    const w=A.jobs().find(j=>plain(j)&&!j.air&&mil(j.b));let a=-1,b=-1,k="guns";
    if(w){a=w.a;b=w.b;k=w.kind;}else{const L_=[];for(let i=0;i<Q.N;i++)for(let q=0;q<Q.N;q++){if(i===q||!mil(i)||!mil(q)||Q.head(i)===Q.head(q)||M.foe(i)===q||Q.likes(i,q)<-20)continue;const s=dist(i,q);if(s<1500||s>9500)continue;L_.push([i,q,H(i*17+q,d*3+n,0xe1)+(M.foe(q)>=0?.6:0)]);}L_.sort((x,y)=>y[2]-x[2]);if(L_[0]){[a,b]=L_[0];k=H(a+b,d+n,0xe2)<.3&&Q.size(a,"base")>1?"techs":"guns";}}
    if(a>=0){const s=dist(a,b),war=M.foe(b)>=0;O.push({id:"road",a,b,kind:k,j:w?w.id:0,pay:round((k==="techs"?31e3:23e3)+s*5.2+(war?14e3:0))});
      if(n>=2&&k==="guns"&&!w){let c=-1;for(let i=0;i<Q.N;i++)if(i!==a&&i!==b&&i!==16&&(c<0||Q.likes(b,i)<Q.likes(b,c)))c=i;O.push({id:"mark",a,b,kind:"guns",mark:c+1,pay:round((23e3+s*5.2)*2.2)});}}
    // by air: between two fields, the island among them
    const fs=[0,11,12,16].filter(i=>FIELD(i)),from=fs.filter(i=>i!==16&&mil(i)),L_=[];for(const i of from)for(const q of fs)if(i!==q&&Q.head(i)!==Q.head(q)&&M.foe(i)!==q&&Q.likes(i,q)>=-30)L_.push([i,q]);
    if(n>=1&&L_.length){const [i,q]=L_[floor(H(d,n,0xe3)*L_.length)],tank=n>=3&&H(d,n,0xe4)<.4,s=hypot(F.places[i][1]-F.places[q][1],F.places[i][2]-F.places[q][2]);O.push({id:"air",a:i,b:q,kind:tank?"tanks":"techs",air:1,pay:round((tank?118e3:62e3)+s*9)});}
    for(const o of O)o.pay=round(o.pay*(B().by==="pell"?1.4:1)/500)*500;return O;}
  const LABEL=o=>(o.id==="air"?"Fly ":o.id==="mark"?"Relabel ":"Drive ")+"$"+round(o.pay/1000)+"k";
  function tells(o){const a=short(o.a),b=short(o.b);return o.id==="mark"?"Ammunition from "+short(o.mark-1)+" that's forty years old. "+b+" isn't allowed to buy from them, so the paperwork says it's from "+a+". Stop on the way and paint over the crates. "+$(o.pay)+".":o.air?(o.kind==="tanks"?"One tank":"Two gun trucks")+" loaded in a cargo plane at the runway in "+a+". Fly it to "+b+". "+$(o.pay)+".":(o.kind==="techs"?"Three pickups with machine guns on the back":"Thirty-six crates of rifles and ammo")+", from "+a+" to "+b+(M.foe(o.b)>=0?". They're at war, so they're paying extra. ":". ")+$(o.pay)+".";}
  function take(o){
    const b=B();if(job()||!o)return null;let j=o.j?A.job(o.j):null;if(j&&plain(j)){j.by="you";}else{j=A.order(o.a,o.b,{kind:o.kind,air:o.air,you:1});if(o.air&&o.kind==="techs")j.load={techs:2,ammo:0};if(o.kind==="tanks")j.load={tanks:1,ammo:0};}
    j.due=now()+1.6;b.job=j.id;b.pay=o.pay;b.mark=o.mark||0;b.painted=0;b.air=o.air?1:0;b.met=1;save();const q=o.air?berthAir(o.a):berth(o.a);gps(q,o.air?"Atlas":"Lorry");S.stand=null;return j;}
  function quit(why){const j=job(),b=B(),run=V.run;if(run&&j&&run.j===j)V.drop();if(j&&j.st!=="done"&&j.st!=="lost"){if(j.st==="wait"&&why==="off"){j.by="";j.t0=now()+.05;}else A.lose(j,why==="stole"?"you":null,null);}b.job=0;if(why!=="off"&&why!=="paid")b.cool=day()+(why==="stole"?6:1);S.stand=null;tidy();save();}

  // ---------------------------------------------------------------- where it stands
  function berth(i){const b=F.bases[i],h=Math.atan2(b.ux,b.uz);for(const [x,z] of [[50,-25],[4,-25],[64,-25],[28,-36],[50,-36],[-8,-25]]){const q=b.at(x,z);if(!C.citySemiFits||C.citySemiFits(q.x,q.z,h))return{x:q.x,z:q.z,h};}const q=b.at(50,-25);return{x:q.x,z:q.z,h};}
  function local(i,x,z){const a=FIELD(i).ap,p=a.toWorld(x,z),q=a.toWorld(x+10,z);return{x:p.x,z:p.z,h:Math.atan2(q.x-p.x,q.z-p.z)};}
  const berthAir=i=>local(i,-300,56),drop=i=>i===16?local(i,-250,30):local(i,-280,56),onField=(i,q)=>{const r=FIELD(i)&&FIELD(i).rect;return!!r&&q.x>r.minX&&q.x<r.maxX&&q.z>r.minZ&&q.z<r.maxZ;};
  // (made a piece at a time before they are wanted: posted(by, n, at) says when. frontier/convoy.js ready does the same for a truck's men)
  const AHEAD=[];
  function posted(by,n,q){for(let k=0;k<n;k++)if(!AHEAD[k]||AHEAD[k].by!==by)AHEAD[k]={by,H:{},t:performance.now()};let all=true;for(let k=0;k<n;k++){const e=AHEAD[k];if(performance.now()-e.t<4e3&&!F.soldier(by,{x:q.x,z:q.z},{src:"gunrun",pieces:true},e.H,true))all=false;}return all;}
  function posts(by,q,n,spread){const L_=[];for(let k=0;k<n;k++){const x=q.x+(k-(n-1)/2)*(spread||2.4),z=q.z+(k%2)*1.6,e=AHEAD[k],H_=e&&e.by===by&&e.H.J&&e.H.J.done?e.H:null,m=F.soldier(by,{x,z,face:Math.atan2(q.fx-x||0,q.fz-z||1)},{src:"gunrun",pieces:true},H_);AHEAD[k]=null;if(m){F.roadmen.walk(m,x,z);m._gunrun=1;L_.push(m);}}return L_;}
  function tidy(){for(const m of S.men)if(m&&!m.dead)V.leave({crew:[m]},null);S.men=[];if(S.car&&!S.car.player&&!V.run)V.leave({crew:[],car:S.car},null);S.car=null;if(S.rigs)for(const r of S.rigs)V.leave(r,null);S.rigs=null;S.cargo=null;}
  function putRoad(j){
    const q=berth(j.a),p=me(),d=D(q,p);if(d>300||d<30||!unseen(q.x,q.z)||C.npcMintSafe&&d<60||![posted(j.a,2,q),j.kind!=="techs"||[2,3,4,6,7].map(k=>V.ready(j.a,k,1,q)).every(Boolean)].every(Boolean))return false;let c=null;S.rigs=[];
    if(j.kind==="techs"){for(let k=0;k<3;k++){const w={x:q.x-sin(q.h)*(k*8.5-8),z:q.z-cos(q.h)*(k*8.5-8)},r=V.rig(j.a,w,q.h,{gun:1,men:k?2:0,k:k*3});if(!r)break;F.roadmen.stop(r.car);if(!k){c=r.car;const m=V.man(j.a,w.x,w.z,2,"gun");if(m)V.aboard(r,m,"gun");c.owned=true;c._lent=1;}S.rigs.push(r);}S.cargo=S.rigs.map(r=>({k:"techs",rec:r.car}));}
    else{c=C.cityPlaceSemi&&C.cityPlaceSemi(q.x,q.z,q.h,"arms");if(c){A.load(c,j);c.owned=true;c._lent=1;if(B().mark)for(const b of L.inCar(c))b.goods.tone=0xd98d78;}S.cargo=null;}
    if(!c)return false;S.car=c;const s={x:q.x+cos(q.h)*3.6+sin(q.h)*5,z:q.z-sin(q.h)*3.6+cos(q.h)*5,fx:q.x,fz:q.z};S.men=posts(j.a,s,2);S.stand="road";return true;}
  function putAir(j){
    const q=berthAir(j.a),d=D(q,me());if(d>620||d<70||!unseen(q.x,q.z)||!posted(j.a,2,q))return false;S.stand="air";S.rigs=null;S.cargo=[];
    const got=rec=>{if(S.car===rec||B().job!==j.id)return;S.car=rec;rec.owned=true;rec.hot=false;S.fill=j;};const r=safe(()=>C.citySpawnMilitaryUnit("a400m",q.x,q.z,q.h,{hot:false,nation:Q.id(j.a),name:"Atlas",onReady:got}),null);if(r&&r.pos)got(r);const s={x:q.x+cos(q.h)*9,z:q.z-sin(q.h)*9,fx:q.x,fz:q.z};S.men=posts(j.a,s,2);return true;}
  // chained down, one behind the other
  function fill(){
    const j=S.fill,rec=S.car,h=rec&&rec.hold;if(!j||!h||h.inert)return;S.fill=null;const q=rec.group.rotation.y;
    if(j.kind==="tanks"){const w=h.worldOf(0,1.6,4),t=safe(()=>C.citySpawnMilitaryUnit("m1_abrams",w.x,w.z,q,{y:w.y,hot:false,nation:Q.id(j.a),onReady:r=>chain(r,w)}),null);if(t&&t.pos)chain(t,w);return;}
    for(let k=0;k<2;k++){const w=h.worldOf(0,1.6,8-k*7.4),r=V.rig(j.a,w,q,{gun:1,men:0});if(!r)continue;F.roadmen.stop(r.car);chain(r.car,w);S.rigs=S.rigs||[];S.rigs.push(r);}
    function chain(r,w){if(!r||S.cargo.some(x=>x.rec===r))return;r.pos.x=w.x;r.pos.y=w.y;r.pos.z=w.z;if(r.group){r.group.position.set(w.x,w.y,w.z);r.group.rotation.y=q;r.group.updateMatrixWorld(true);}r.owned=true;h.latchVehicle(r);S.cargo.push({k:j.kind,rec:r});}}
  // he has it: from here on it is out in the open
  function start(j){
    const air=S.stand==="air",goal=air?drop(j.b):A.gate(j.b);j.st="you";j.t0=now();const rigs=air?[]:(S.rigs||[]).slice(1),run=V.mine(j,S.car,{air,goal,cargo:S.cargo,rigs,plane:air?q=>onField(j.b,q):null});if(S.rigs&&S.rigs[0]&&!air)run.rigs.unshift(S.rigs[0]);S.rigs=null;say(S.men[0],"It's all there. You can count it when you drop it off.");for(const m of S.men)V.leave({crew:[m]},null);S.men=[];S.stand="out";gps(goal,short(j.b));
    const r=run.raids[0];if(r&&H(j.id,3,0xe5)<.55)S.warn={t:16,who:r.q.who};save();return run;}

  // ---------------------------------------------------------------- at the other end
  const total=l=>A.worth(l)||1;
  function reception(run){if(S.men.length||D(run.car.pos,run.goal)>(run.air?900:330))return;const q=run.goal,o=run.air?{x:q.x+16,z:q.z+12}:q;if(!unseen(o.x,o.z)||C.npcMintSafe&&!C.npcMintSafe(o.x,o.z,60)||!posted(run.j.b,3,o))return;S.men=posts(run.j.b,{x:o.x,z:o.z,fx:run.car.pos.x,fz:run.car.pos.z},3);}
  function ready(){const run=V.run,j=job();if(!run||!j||run.j!==j||V.raid&&V.raid.run===run)return false;const c=run.car,v=Math.abs(c.v||0);if(run.air)return!!run.down&&S.t>14;return D(c.pos,run.goal)<44&&v<1.2;}
  function handOver(){
    const run=V.run,j=job();if(!ready())return null;const b=B(),l=V.left(run),k=min(1,total(l)/total(j.load)),m=S.men.find(p=>p&&!p.dead);
    // the crates say where they come from
    if(b.mark&&!b.painted&&k>0){say(m,"These are from "+short(b.mark-1)+". It's stamped on every crate. We can't take these.",4.5);if(F.favor)F.favor(j.b,-6,"You tried to sell us ammo from people we don't deal with.","label");Q.sour(j.b,j.a,-6);j.st="lost";j.who=null;j.end=day();V.drop();b.job=0;S.stand=null;tidy();for(const q of L.inCar(run.car))q.goods.job=0;run.car.owned=true;save();return{paid:0};}
    const n=round(b.pay*k);if(k<=.02){say(m,"There's nothing in here.");quit("lost");return{paid:0};}
    A.land(j,l);pay(n);say(m,k>.97?["It's all here. Nice work.","Count's good. Take a different road home, just in case."][j.id%2]:"Some of it's missing, so you're not getting the full amount.",4);note($(n)+(k<.97?" for what is left of it.":"."),4);
    if(F.favor){F.favor(j.b,6,"When he says he'll deliver something, he delivers it.","arms");F.favor(j.a,3,"He drives for us.","arms");}
    const car=run.car,men=S.men.slice(0,2);V.drop();b.job=0;b.done++;b.cool=day();if(b.mark){b.sold=(b.sold||0)+1;b.hot.push([day()+2+floor(H(j.id,1,0xe6)*4),j.b,b.mark-1]);}
    if(!run.air){car.owned=false;car._lent=0;if(P()._vehicle===car&&C.cityExitVehicle)safe(()=>C.cityExitVehicle());if(L.inCar(car).length&&men.length){const g0=F.bases[j.b].at(28,9);for(const q of L.inCar(car))q.goods.job=0;F.carryOff(men,car,{x:g0.x,z:g0.z},36,()=>{});}S.after={car,t:0,men:S.men,rigs:run.rigs};}else{if(run.car.hold&&run.car.hold.openRamp)safe(()=>run.car.hold.openRamp());S.after={car,t:0,men:S.men,rigs:[],cargo:run.cargo,air:1};}
    S.men=[];S.car=null;S.cargo=null;S.stand=null;save();return{paid:n};}
  // it is theirs now, and goes when nobody looks
  function afterwards(dt){const q=S.after;if(!q)return;q.t+=dt;const d=D(q.car.pos,me());if(q.t<20||d<(q.air?260:120)||!unseen(q.car.pos.x,q.car.pos.z)||q.car.player||V.atWheel({car:q.car,air:q.air}))return;S.after=null;for(const r of q.rigs)V.leave(r,null);for(const m of q.men)V.leave({crew:[m]},null);if(q.air){for(const x of q.cargo||[])if(x.rec&&x.rec.group){safe(()=>q.car.hold.release(x.rec));bin(x.rec);}bin(q.car);}else V.leave({crew:[],car:q.car},null);}
  function bin(r){if(C.cityCars&&C.cityCars.includes(r)){r.owned=false;V.goneCar(r);return;}if(r.group&&r.group.parent)r.group.parent.remove(r.group);if(r.hold&&r.hold.dispose)safe(()=>r.hold.dispose());r.destroyed=true;r.taken=true;}

  // ---------------------------------------------------------------- he paints: fourteen seconds, standing by it, with nobody about
  const canPaint=()=>{const run=V.run,b=B();return!!(run&&b.mark&&!b.painted&&!P().driving&&D(run.car.pos,me())<11&&Math.abs(run.car.v||0)<.5&&!S.paint&&!(V.raid&&V.raid.run===run));};
  function painting(dt){const run=V.run;if(!S.paint)return;if(!run||P().driving||D(run.car.pos,me())>13){S.paint=0;note("I can still read the old name on some of these.",2.4);return;}S.paint+=dt;const L_=L.inCar(run.car),n=floor(min(1,S.paint/14)*L_.length);for(let i=0;i<n;i++)L_[i].goods.tone=0xb9ad8c;if(S.paint>=14){S.paint=0;B().painted=1;save();note("Painted over. They're from "+short(run.j.a)+".",3);}}

  // ---------------------------------------------------------------- he buys
  const forSale=c=>c?L.inCar(c).filter(b=>b.goods&&(A.IDS.includes(b.goods.id)||b.goods.id==="gold")&&!b.goods.burnt&&!(B().job&&b.goods.job===B().job)):[],CUT=.42,GCUT=.08,GDAY=3e6;       // (gold: goldhouse.js. Everybody knows whose stamp that is)
  const yours=()=>{const p=me();let b=null,bd=26;for(const c of C.cityCars||[])if(c&&!c.dead&&c.pos&&(c.player||c.owned||c.stolen)&&forSale(c).length){const d=D(c.pos,p);if(d<bd){bd=d;b=c;}}return b;};
  function sell(c){const L_=forSale(c);if(!L_.length)return 0;const q=B(),d=day();if(!q.gold||q.gold[0]!==d)q.gold=[d,0];let n=0,left=0,au=0;for(const b of L_){const v=F.GOODS[b.goods.id].worth;if(b.goods.id==='gold'){if(q.gold[1]+v*GCUT>GDAY){left++;continue;}q.gold[1]+=v*GCUT;n+=v*GCUT;au=1;}else n+=v*CUT;L.gone(b);}S.gold=left?2:au;n=round(n/50)*50;if(n)pay(n);note(n?$(n)+".":"Three million a day.",3);save();return n;}

  // ---------------------------------------------------------------- his voice
  const GREET=["Fitch.","Hey. What do you need?","There's my best driver.","Glad you picked up. I've got something for you."];
  function line(){const j=job(),b=B();if(j)return j.st==="you"?"You've still got my cargo. Call me when it's delivered.":(b.air?"The plane's parked at the runway in ":"The truck's parked at the base gate in ")+short(j.a)+". It's been waiting on you.";if(day()<b.cool&&b.cool<900)return"Not this week. The cops are asking questions, so I'm laying low.";return b.by==="pell"?"This is Pell. What can I do for you?":GREET[(b.done+day())%GREET.length];}
  function choices(then){
    const j=job(),b=B(),done=l=>({ok:true,line:l});if(j)return j.st==="you"?[]:[{id:"gun-off",label:"Call off",run(){quit("off");return done("Okay. I'll give it to somebody else.");}}];if(day()<b.cool)return[];
    return(F.goldhouse?F.goldhouse.tip():[]).concat(offers()).slice(0,3).map(o=>o.run?o:({id:"gun-"+o.id,label:LABEL(o),run:()=>({ok:false,pending:true,why:tells(o),choices:[{id:"gun-no",label:"Reject",run:()=>done("No problem. Somebody else will take it by tonight.")},{id:"gun-yes",label:"Accept",run(){return take(o)?done(o.air?"It's fueled up. Fly it level, the vehicles are only chained down.":"Good. Don't stop for anyone on the way, and that includes cops."):{ok:false,why:"Finish the job you've got first."};}}]})}));}
  (C.phoneBook=C.phoneBook||[]).push({contacts:()=>B().met?[{id:"gun:fitch",name:who(),role:"Import, export",kind:"service"}]:[],script:s=>s==="gun:fitch"?{line:line(),choices:choices()}:null});
  const talk=()=>{const set=choices().map(c=>({id:c.id,label:c.label,fn(){const r=c.run();if(r.pending){say(S.fitch,r.why,6.5);F.then(S.row,r.choices.map(q=>({id:q.id,label:q.label,fn(){const w=q.run();say(S.fitch,w.line||w.why,3.6);}})),{secs:14});}else say(S.fitch,r.line||r.why,3.6);}}));say(S.fitch,line(),4);return set;};
  // the first time, he calls. The government calls once too
  function calls(){
    const b=B(),d=day(),h=hour();if(P().dead||C.presidency&&(C.presidency.isSitting&&C.presidency.isSitting()||C.presidency.former&&C.presidency.former())||(g.wanted|0)>0||h<9||h>21)return;
    if(!b.met&&!b.rang&&(d>=2||(g.cash|0)>4000)){b.rang=1;save();ring({key:"gun:first",id:"gun:fitch",name:"Arlen Fitch",role:"Import, export",line:"Hi, Arlen Fitch. I hear you're a good driver and you don't ask a lot of questions. I ship cargo for governments and I'm short a driver. You interested?",voicemail:"Hi, this is Arlen Fitch. I've got a truck that needs a driver, and it pays well. Call me back.",choices:[{id:"gun-hm",label:"What things?",run(){B().met=1;save();return{ok:false,pending:true,why:"Guns, mostly. Ammo, a few vehicles. It's dangerous, and it pays like it.",choices:choices().concat([{id:"gun-n",label:"Not now",run:()=>({ok:true,line:"All right. Call me if you change your mind."})}]).slice(0,3)};}},{id:"gun-nn",label:"Hang up",run(){B().met=1;save();return{ok:true,line:"All right. Call me if you change your mind."};}}],onMissed(){B().met=1;save();}});return;}
    // cartridges with a new name: some day somebody opens a crate from the bottom
    for(const q of b.hot.slice())if(d>=q[0]){b.hot.splice(b.hot.indexOf(q),1);if(H(q[0],q[1],0xe7)<.45){A.wire(short(q[1])+" says it was sold forty-year-old ammunition repacked in new crates. It was made in "+short(q[2])+".");if(F.favor)F.favor(q[1],-10,"Half the ammo you sold us doesn't even fire.","label");if(!b.law)b.law=1;}save();}
    if(b.law===1||!b.law&&b.done>=4){b.law=2;save();ring({key:"gun:law",id:"gun:law",name:"Dana Okafor",role:"State investigator",line:"This is Dana Okafor, I'm an investigator with the state. I have a photo of you standing next to a truck full of rifles that belongs to Arlen Fitch. He says he's never met you. How do you know him?",voicemail:"This is Dana Okafor, I'm an investigator with the state. I need to talk to you about Arlen Fitch. Please call me back today.",choices:[
      {id:"law-no",label:"Never met him",run(){B().law=3;save();if(F.regard&&F.favor)F.favor(0,-4,"State investigators were in here asking about you.","fitch");return{ok:true,line:"Okay. If I find out that isn't true, this gets a lot worse for you."};}},
      {id:"law-his",label:"It's all his",run(){const b=B();b.law=4;b.by="pell";b.met=1;save();A.wire("Arms dealer Arlen Fitch was arrested this morning at his office in the airplane graveyard.");S.pell=9;if(here()){V.leave({crew:[S.fitch]},null);S.fitch=null;}return{ok:true,line:"Thank you, that helps. I'll need you to testify, so don't leave the country."};}}]});}}

  const pell=()=>ring({key:"gun:pell",id:"gun:fitch",name:"Nora Pell",role:"Import, export",line:"Hi, this is Nora Pell. I did the books for Arlen Fitch for nine years. He's in jail, but his customers are still calling, so I'm running things now. You still want to drive?",voicemail:"Hi, it's Nora Pell, I used to work for Arlen Fitch. I'm running the business now and I've got work for you. Call me.",choices:[{id:"pell-ok",label:"Good",run:()=>({ok:true,line:"Great. I'll call you when I have a load."})}]});

  // the man himself, between two rows of dead airliners
  const TOWN=10,here=()=>S.fitch&&!S.fitch.dead;
  function him(){
    const d=D(YARD,me());if(S.fitch&&(S.fitch._gone||S.fitch.dead&&d>120)){S.fitch=null;}if(S.fitch||d>190||d<34&&!unseen(YARD.x,YARD.z)||C.npcMintSafe&&!C.npcMintSafe(YARD.x,YARD.z,40))return;
    const she=B().by==="pell",m=safe(()=>C.cityPostNpc(YARD.x,YARD.z,{src:"gunrun",kind:"civilian",archetype:"professional",job:"broker",gender:she?"f":"m",name:who(),outfit:"suit",aggr:.2,armed:true,weapon:"Pistol",hp:110,wealth:.9,behavior:"defensive"}),null);if(!m)return;F.part(m);m.nameKnown=true;m.job="broker";if(C.actorHolster)C.actorHolster(m,true);F.roadmen.walk(m,YARD.x,YARD.z);S.fitch=m;S.row={ped:m};}
  F.fixtures({id:"gunrun",kind:"broker",prio:70,reach:3.6,dot:-.4,name:()=>who(),list:()=>here()?[S.row]:null,verbs:[
    {id:"gun-work",slot:"e",prio:92,label:()=>job()?"Ask":"Work",onSelect:()=>{B().met=1;save();},next:talk},
    {id:"gun-sell",slot:"q",prio:91,label:()=>{const c=yours();return c&&forSale(c).some(b=>b.goods.id==="gold")?"Sell gold":"Sell guns";},canShow:()=>!!yours(),onSelect:()=>{const n=sell(yours());say(S.fitch,S.gold===2?"That's all the cash I can get my hands on today. Come back tomorrow.":S.gold?"Is that real gold? Oh my God.":n>4e4?"That's a lot of guns. I'm not even going to ask where you got them.":"You could get more for them somewhere else, but this is what I pay.",3.6);}}]});
  // the words by the thumb: hand it over, paint it
  (C.dockWords=C.dockWords||[]).push(()=>{if(ready())return{name:"",set:[{id:"gun-hand",label:"Hand over",fn:handOver}]};if(canPaint())return{name:"",set:[{id:"gun-paint",label:"Repaint",fn(){S.paint=.01;if(C.sfx)C.sfx("spray");}}]};return null;});
  F.fixtures({id:"gunrun-lorry",kind:"lorry",prio:80,reach:12,dot:-1,name:()=>"Lorry",list:()=>canPaint()?[{x:V.run.car.pos.x,z:V.run.car.pos.z,y:1.4}]:null,verbs:[{id:"gun-paint-e",slot:"e",prio:93,label:"Repaint",onSelect(){S.paint=.01;}}]});

  let acc=0,world=null,slow=0;
  C.onUpdate(41.885,dt=>{
    const W=C.city&&C.city.arena;if(!W||!me()||g.mode!=="city"||g.state&&g.state!=="playing"||!C.polity||!F.data)return;
    if(world!==W){world=W;Object.assign(S,{stand:null,men:[],car:null,rigs:null,cargo:null,after:null,fitch:null,fill:null,paint:0});const j=job();if(j&&j.st==="you")j.st="wait";if(B().job&&!j)B().job=0;}
    if((acc+=min(dt||0,.1))<.2)return;const t=acc;acc=0;if(S.pell>0&&(S.pell-=t)<=0)pell();if((slow-=t)<=0){slow=2;safe(him);safe(calls);}
    if(S.after)safe(()=>afterwards(t));painting(t);const b=B(),j=job();if(!j){if(b.job){b.job=0;save();}return;}
    if(j.st==="lost"){b.job=0;b.cool=day()+1;S.stand=null;tidy();save();const w=j.who;ring({key:"gun:lost"+j.id,id:"gun:fitch",name:who(),role:"Import, export",line:w==null?"I heard the truck burned. That was four hundred rifles. What happened?":"I hear "+A.whoName(w)+" "+(typeof w==="number"?"has":"have")+" a bunch of new rifles, and they're mine. What happened?",voicemail:"I need to know what happened to my truck. Call me.",choices:[{id:"gun-sorry",label:"I got jumped",run:()=>({ok:true,line:"All right, it happens. Give me a couple of days to smooth it over, then call me."})}]});return;}
    if(j.st==="done"){b.job=0;S.stand=null;save();return;}
    if(now()>j.due&&!(V.run&&V.run.frac>.8)){quit(j.st==="you"?"stole":"late");text("They needed that load yesterday, so I gave it to another driver.");return;}
    if(j.st==="wait"){if(!S.stand&&!S.after&&!P().dead){if(j.air)putAir(j);else putRoad(j);}if(S.fill)safe(fill);
      if(S.stand&&S.car){if(S.car.dead||S.car.destroyed){quit("lost");return;}if(V.atWheel({car:S.car,air:S.stand==="air"}))start(j);else if(D(S.car.pos,me())>900){tidy();S.stand=null;}else if(!S.said&&D(S.car.pos,me())<16){S.said=j.id;say(S.men[0],S.stand==="air"?"Everything's chained down in the back. Take it easy on the turns.":b.mark?"You'll want to paint over those crates before you get there.":"Keys are in it. Drive safe.",3.6);}}
      if(S.said&&S.said!==j.id)S.said=0;return;}
    const run=V.run;if(!run)return;S.t=(S.t||0);
    if(S.warn&&(S.warn.t-=t)<=0){const w=S.warn.who;S.warn=null;text(w==="kites"?"The Kites found out about the shipment. They've got two pickups looking for you, so keep moving.":typeof w==="number"?short(w)+" doesn't want "+short(j.b)+" to get those guns. They've got people out looking for you.":"Somebody talked. Looks like "+A.whoName(w)[0].toUpperCase()+A.whoName(w).slice(1)+" are coming after the truck.");}
    reception(run);
    if(run.air){const c=run.car,y=c.pos.y-max(0,F.height(c.pos.x,c.pos.z)),down=y<5&&Math.abs(P()._aircraft?P()._aircraft.speed||0:0)<4&&onField(j.b,c.pos);if(down&&!run.down){S.t=0;note("They're going to try to take the truck. Don't leave it.",3);}run.down=down;if(down)S.t+=t;}
    if(ready()&&!P().driving&&S.men.some(m=>m&&!m.dead&&D(m.pos,me())<9)&&!run.asked){run.asked=1;say(S.men.find(m=>!m.dead),"You the driver? Pull it over here.",3);}
  });
  F.gunrun={offers,take,job,quit,start,handOver,ready,sell,forSale,yours,book:B,state:S,berth,berthAir,who,here,LABEL,tells,YARD};
})(window.CBZ);
