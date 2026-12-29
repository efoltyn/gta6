/* HOW A COUNTRY IS RULED, and what its ruler may order.

   Every country has a form of government. It decides what comes in, how the people feel about it, how many carry a gun, and the
   one thing that matters at the desk: whether a word is enough. Where they vote, a wall is voted on. Where one man rules, it is
   begun in the morning.

     republic   votes      they are content
     commune    votes      less money, few soldiers, and they love it
     crown      his word   a little more money. King or Queen, and nobody counts hands any more
     junta      his word   many soldiers, and everybody waits for the day
     order      his word   one party and one man: the most soldiers of all, and whoever does not clap is written down
     company    his word   much money, and no love at all

   A COUNTRY THAT WAS TAKEN is one of three things:
     occupied   his flag, his governor (realm.js GOV). It begins like this
     annexed    a province: no name of its own, nearly all of the money; for two weeks they hate it, then they have grown up with it
     puppet     its own flag, its own government, one that he has chosen; less money, few quarrels, and it does as told

     F.state
       FORMS, form(i), decree(i)          whether his word is enough
       title(i, gender)                   "President", "Queen", "General"
       may(i, form) change(i, form)       a coup, a crowning, a vote: -> { ok, line }
       hold(i)                            { st, share, mood }: what a taken country pays and feels
       setHold(i, st)                     "occupied" | "annexed" | "puppet"
       ask(i, key, base)                  his council votes: { ok, yes, no, line }; once a day for the same thing. lobby(i, key)
       menu(i)                            the words on the desk (seats.js) and on the telephone: [{ id, label, go() -> { line, name, set } }]
   Kept in realm.js's book, r[i]: form, st, stDay, vote { key: [day, yes] }, push { key: n }
   LOAD: after realm.js, walls.js, moves.js                                                                                  */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q)return;
  const N=Q.N,short=Q.short,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},clamp=(a,b,v)=>Math.max(a,Math.min(b,v)),day=()=>C.dayCount?C.dayCount()|0:0,$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const FORMS={
    republic:{word:"Republic",vote:true,tax:1,mood:.5,arms:1,head:["President","President"],name:t=>"The Republic of "+t,said:"They count hands here now."},
    commune:{word:"Commune",vote:true,tax:.85,mood:1.2,arms:.7,head:["Speaker","Speaker"],name:t=>"The Commune of "+t,said:"Everything belongs to everybody. The roof still leaks."},
    crown:{word:"Crown",vote:false,tax:1.1,mood:-.3,arms:1.1,head:["King","Queen"],name:t=>"The Kingdom of "+t,said:"We have a crown now. A real one, somebody saw it."},
    junta:{word:"Junta",vote:false,tax:.95,mood:-1.3,arms:1.6,head:["General","General"],name:t=>t+" Command",said:"There is a soldier on every corner. Nobody asks them anything."},
    order:{word:"One party",vote:false,tax:1.05,mood:-1.7,arms:1.9,head:["Leader","Leader"],name:t=>"The "+t+" State",said:"They march on Sundays. You clap, or somebody writes down that you did not."},
    company:{word:"Company",vote:false,tax:1.35,mood:-1.8,arms:.9,head:["Director","Director"],name:t=>"The "+t+" Company",said:"The town belongs to a company. So does the water."}};
  // what each was before anybody changed it
  const BORN=["republic","republic","commune","commune","republic","crown","junta","company","junta","commune","republic","junta","republic","commune","republic","republic","crown"];
  const row=Q.row,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),rec=i=>C.polity&&C.polity.get?C.polity.get(Q.id(i)):null;
  const liked=i=>{const r=rec(i);return clamp(0,100,r&&isFinite(r.approval)?+r.approval:50);},move=(i,n)=>{const r=rec(i);if(r)r.approval=clamp(0,100,liked(i)+n);};
  // (the Republic's own is kept by the presidency, which has a Congress, emergencies and a crown of its own: city/presidency.js)
  const HIGH={monarchy:"crown",dictatorship:"junta",junta:"junta",communism:"commune",fascism:"order"};
  const form=i=>i?FORMS[row(i).form]?row(i).form:BORN[i]||"republic":HIGH[(rec(0)||{}).govType]||"republic",decree=i=>!FORMS[form(i)].vote,title=(i,g)=>FORMS[form(i)].head[g==="f"?1:0];
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},heard=(i,t)=>{const L=F.localNews;if(L){const d=day();L.push(["st"+i+":"+d+":"+t.length,i,()=>day()<=d+6,t]);}};

  // ---------------------------------------------------------------- those who were taken
  const SOFT=14,hold=i=>{
    const q=row(i),g=Q.GOV[Q.governor(i)];if(q.over==null)return null;const w=FORMS[form(i)],n=day()-(q.stDay||0);
    if(q.st==="annexed")return{st:"annexed",share:.9,mood:n<SOFT?-3.2:.5};
    if(q.st==="puppet")return{st:"puppet",share:.4*w.tax,mood:.6+w.mood*.7};
    return{st:"occupied",share:g.share,mood:g.mood};};
  function setHold(i,st){
    const q=row(i);if(q.over==null||hold(i).st===st)return false;const by=q.over;q.st=st;q.stDay=day();Q.stir(i,st==="annexed"?-14:st==="puppet"?12:-5);
    for(let k=0;k<N;k++)if(k!==i&&k!==by&&Q.head(k)===k&&st==="annexed")Q.sour(k,by,-6);
    wire(st==="annexed"?short(by)+" annexes "+short(i)+". It is a province from today.":st==="puppet"?short(i)+" has a government of its own again. "+short(by)+" chose it.":short(by)+"'s soldiers govern "+short(i)+".");
    heard(i,st==="annexed"?"We are a province now. They have painted over the name.":st==="puppet"?"Our own flag is up again. Look who holds the rope.":"Soldiers in the town hall. They sleep on the files.");Q.flags();save();return true;}

  // ---------------------------------------------------------------- another government
  const FORCE={crown:1,junta:1,order:1,company:1};
  const may=(i,f)=>!FORMS[f]||f===form(i)?"It is one already.":!i?"That is done in the White House.":"";
  // how likely it goes well when he takes what nobody gave him: the soldiers, and the people
  const odds=i=>clamp(.05,.95,.12+liked(i)/125+Q.size(i,"base")*.13+(decree(i)?.2:0));
  function set(i,f,why){delete row(i).entry;delete row(i).entryForm;row(i).form=f;row(i).formDay=day();Q.flags();heard(i,FORMS[f].said);wire(why);save();}
  function change(i,f){
    const no=may(i,f);if(no)return{ok:false,line:no};const over=row(i).over,w=FORMS[f],to=w.name(short(i));
    // whoever holds it says what it is
    if(over!=null){set(i,f,short(over)+" gives "+short(i)+" a new government: "+to+".");Q.stir(i,w.mood*7);return{ok:true,line:"It is written. "+to+" begins tomorrow."};}
    if(FORCE[f]&&!(decree(i)&&f!=="crown")){
      const you=Q.yours(i),won=H(i,day(),0x5c1)<odds(i);if(!won){move(i,-24);Q.worn(i,"base",.3);wire("An attempt to seize power in "+short(i)+" has failed.");heard(i,"There was shooting at the barracks. In the morning everything was as before.");save();
        if(you&&liked(i)<22&&F.chair&&F.chair.lose){safe(()=>F.chair.lose(i,"coup"));return{ok:false,line:"The soldiers stayed in their barracks, and the people came to the door. It is over."};}return{ok:false,line:"The soldiers stayed in their barracks. Everybody knows it now."};}
      move(i,f==="crown"?-10:-20);const g=Q.ruler(i).gender;set(i,f,f==="crown"?short(i)+" has "+(g==="f"?"a Queen":"a King")+". "+to+" is proclaimed.":f==="junta"?"Soldiers hold "+short(i)+". Parliament is closed.":f==="order"?short(i)+" has one party from today. The others are forbidden.":short(i)+" is sold: "+to+".");
      for(let k=0;k<N;k++)if(k!==i&&Q.head(k)===k)Q.sour(k,i,decree(k)?3:-7);
      return{ok:true,line:f==="crown"?"Long live the "+title(i,g)+". They are ringing the bells.":f==="junta"?"The radio station is ours. It is done, General.":f==="order"?"The other parties are closed. They are printing the flags already.":"The papers are signed. It is a company now, and it is yours."};}
    if(!decree(i)){const v=ask(i,"form:"+f,f==="commune"?.42:.5);if(!v.ok)return{ok:false,line:v.line};set(i,f,short(i)+" votes for another government: "+to+".");return{ok:true,line:v.line};}
    // his word is enough already: from one rule of one man to another
    if(FORCE[f]){move(i,-8);set(i,f,f==="junta"?"Soldiers hold "+short(i)+". Parliament is closed.":f==="order"?short(i)+" has one party from today. The others are forbidden.":short(i)+" is sold: "+to+".");
      return{ok:true,line:f==="junta"?"The army says yes. It is a command now, General.":f==="order"?"The other parties are closed. They are printing the flags already.":"The papers are signed. It is a company now, and it is yours."};}
    move(i,f==="republic"?24:16);set(i,f,short(i)+" gives the vote back to its people. "+to+" is proclaimed.");for(let k=0;k<N;k++)if(k!==i&&Q.head(k)===k&&!decree(k))Q.sour(k,i,6);
    return{ok:true,line:"They are dancing in the street. From today they may also say no."};}

  /* THE VOTE. Congress in the Republic, a council of nine in a town. They look at how he is liked, at what it is for, and at who has
     been to see them. The same question gets the same answer all day. */
  const SEATS=i=>i?9:50;
  function ask(i,key,base){
    const q=row(i),V=q.vote||(q.vote={}),d=day(),n=SEATS(i);let v=V[key];
    if(!v||v[0]!==d){const p=clamp(.04,.96,(base==null?.5:base)+(liked(i)-50)/140+(q.push&&q.push[key]||0)+(H(i*31+key.length,d,0x5c2)-.5)*.24);v=V[key]=[d,Math.round(n*p)];if(q.push)delete q.push[key];save();}
    const yes=v[1],no=n-yes,ok=yes>no;return{ok,yes,no,line:(ok?"Passed":"Refused")+", "+yes+" to "+no+"."};}
  const asked=(i,key)=>{const v=(row(i).vote||{})[key];return v&&v[0]===day()?{ok:v[1]*2>SEATS(i),yes:v[1],no:SEATS(i)-v[1]}:null;},BRIBE=i=>i?4000:25000;
  // dinner with four of them: it is asked again, and they remember who paid
  function lobby(i,key){const n=BRIBE(i),q=row(i);if(!Q.pay(i,n))return null;(q.push||(q.push={}))[key]=(q.push[key]||0)+.24;if(q.vote)delete q.vote[key];move(i,-2);save();return n;}

  // ================================================================ what can be said at the desk
  const say=(line,name,set)=>({line,name,set}),mood=n=>n>70?"They like it.":n>45?"They live with it.":n>25?"They do not like it.":"They are at the end of it.";
  const mine=i=>Q.of(i).over==null;
  // what a country is, its ruler says in a sentence ("this is a kingdom now": city/terms.js regime), and hears first how it would go
  function forms(i){return[{id:"st-speak",label:"Speak",go(){if(C.sayLine)setTimeout(()=>C.sayLine.open(null,i===safe(()=>F.moves.mine(),-1)?["This is a kingdom now","We are communists from today","This is a democracy again"]:[short(i)+" is a republic now",short(i)+" is a kingdom now",short(i)+" is ours"]),60);return say("");}},{id:"st-no",label:"Leave it",go:()=>say("")}];}
  function pageOptions(name,L,k=0){
    return L.length-k<=3?L.slice(k):[...L.slice(k,k+2),{id:"st-more-"+k,label:"More",go:()=>say("",name,pageOptions(name,L,k+2))}];
  }
  // Apply the same laws at the road, ticket desk, flight gate and arrivals.
  function entry(i){
    const policies={open:"Open entry",standard:"Passport checks",fee:"Entry fee",permit:"Require visas",closed:"Residents only"};
    const current=C.passport?.law(Q.id(i))||"standard";
    const choices=Object.keys(policies).filter(k=>k!==current).map(k=>({
      id:"entry-"+k,label:policies[k],go(){
        if(!Q.yours(i))return say("You no longer hold office.");
        const war=F.moves?.foe(i)>=0,open=k==="open"||k==="standard";
        const vote=decree(i)?null:ask(i,"entry:"+k,k==="closed"?(war ? .71 : .27):open?(war ? .31 : .67):.56);
        if(vote&&!vote.ok)return say(vote.line);
        const q=row(i);q.entry=k;q.entryForm=form(i);delete q.entryOf;
        move(i,k==="closed"&&!war?-7:open&&!war?3:0);
        const line=policies[k]+" at all ports of entry.";
        wire(short(i)+" · "+line);save();
        return say((vote?vote.line+" ":"")+line);
      }
    }));
    return say("Current law · "+policies[current],"Entry rules",pageOptions("Entry rules",choices));
  }
  function walls(i){
    const W=F.walls;if(!W)return[];
    const L=W.mine(i).map(q=>({id:"st-w"+q.b,label:short(q.b),go:()=>wall(i,q.b)}));
    // An occupied or annexed border is omitted from W.mine. The cabinet
    // can still dismantle either side's surviving concrete.
    const clear=[];
    for(let a=0;a<N;a++)if(Q.head(a)===i)for(let b=0;b<N;b++){
      const q=W.of(a,b);if(!q||q.by!==a||q.down||a===i&&Q.head(b)!==i)continue;
      clear.push({id:"remove-"+a+"-"+b,label:short(a)+" / "+short(b),go:()=>say("Remove the wall between "+short(a)+" and "+short(b)+"?","Border works",[
        {id:"remove-confirm",label:"Tear it down",go(){
          if(!Q.yours(i)||Q.head(a)!==i)return say("The order was refused.");
          W.raze(a,b);Q.stir(a,4);return say("The crews start today.");
        }}])});
    }
    if(clear.length)L.unshift({id:"st-clear",label:"Captured walls",go:()=>say("","Captured walls",pageOptions("Captured walls",clear))});
    if(C.passport)L.unshift({id:"st-entry",label:"Entry rules",go:()=>entry(i)});
    // what the guards do, he says himself ("shoot whoever crosses from Kota": city/terms.js border)
    if(F.watch&&C.sayLine)L.unshift({id:"st-guards",label:"Speak",go(){setTimeout(()=>C.sayLine.open(null,F.watch.lines(i)),60);return say("");}});
    return pageOptions(short(i),L);
  }
  function wall(i,b){
    const W=F.walls,q=W.of(i,b),key="wall:"+b,name="Border with "+short(b);
    if(q?.down)return say("Demolition is underway.",name);
    if(q&&q.by===i){const p=Math.round(q.done*100);return say(p>=100?W.km(i,b)+" of it, and it stands. "+$(W.keep(q))+" a day.":p+" of a hundred is up."+(q.stop?" Nobody is working on it.":""),name,[p<100?{id:"st-w-go",label:q.stop?"Go on building":"Stop building",go(){const on=!q.stop;W.stop(i,b,on);return say(on?"They have packed up.":"They begin again in the morning.");}}:null,{id:"st-w-off",label:"Tear it down",go(){return say(F.watch.wall(i,b,"off").line);}}].filter(Boolean));}
    if(q){
      const cost=Math.max(500,Math.ceil(W.keep(q)*6/100)*100);
      return say(short(b)+" controls the wall. "+Math.round(q.done*100)+"% built.",name,[{
        id:"st-reopen",label:"Offer $"+cost+" to reopen",go(){
          if(!Q.yours(i)||F.atWar?.(i,b))return say("They will not negotiate.");
          if(!Q.allied(i,b)&&Q.likes(i,b)<(decree(b)?45:20))return say("They want a treaty first.");
          if(!Q.pay(i,cost))return say("The treasury cannot cover it.");
          Q.earn(b,cost);W.raze(b,i);Q.sour(b,i,8);return say("They accepted. The wall is coming down.");
        }
      }]);
    }
    const cost=W.cost(i,b),start=why=>{F.watch.wall(i,b,"build",why);return say("They begin at the road in the morning. "+W.km(i,b)+", "+$(cost)+" in all.");};
    const plan=W.km(i,b)+", "+$(cost)+". ";
    if(decree(i))return say(plan+"A word from you is enough.",name,[{id:"st-w-yes",label:"Build wall",go:()=>start()}]);
    const vote=()=>{const o=ask(i,key,.46-Q.likes(i,b)/170-Math.min(.16,cost/Math.max(2e4,Q.money(i))*.04));return o.ok?(start(),say(o.line+" They begin at the road in the morning.",name)):Object.assign(wall(i,b),{line:o.line});};
    const v=asked(i,key);if(v&&!v.ok)return say("They said no, "+v.no+" to "+v.yes+".",name,[Q.money(i)>=BRIBE(i)?{id:"st-w-lob",label:"Lobby "+$(BRIBE(i)),go(){lobby(i,key);return vote();}}:null,{id:"st-w-alone",label:"Order it anyway",go:()=>start("alone")}].filter(Boolean));
    return say(plan+(i?"The council":"Congress")+" has to vote on it.",name,[{id:"st-w-vote",label:"Call the vote",go:vote}]);}
  // under the ground (under.js): the same way as a wall
  function deep(i){
    const U=F.under,q=U.of(i),name="Under "+short(i),cost=U.cost(i),start=why=>{U.order(i);move(i,why==="alone"?-10:-2);wire(short(i)+" is digging on the army's ground. Nobody will say what for.");return say("They dig tonight. Ten days, "+$(cost)+", and nobody writes it down.");};
    if(q&&q.open)return say("Its roof is open. They are pouring a new one.",name);
    if(q&&q.done>=1){const s=U.stock(i);return say([[s.tanks,"tank"],[s.launchers,"rocket launcher"],[s.missiles,"missile"]].filter(q=>q[0]).map(q=>q[0]+" "+q[1]+(q[0]===1?"":"s")).join(", ").replace(/^$/,"Crates and an echo")+(s.warheads?", and what nobody names":"")+". Nothing that falls on us reaches them. Almost nothing.",name);}
    if(q){const p=Math.round(q.done*100);return say(p+" of a hundred is dug."+(q.stop?" Nobody is working on it.":""),name,[{id:"st-d-go",label:q.stop?"Go on digging":"Stop digging",go(){const on=!q.stop;U.stop(i,on);return say(on?"They have put down the shovels.":"They are digging again.");}}]);}
    const plan="Five metres of roof, tanks and missiles under it, and a table for the war. "+$(cost)+". ";
    if(decree(i))return say(plan+"A word from you is enough.",name,[{id:"st-d-yes",label:"Dig bunker",go:()=>start()}]);
    const vote=()=>{const o=ask(i,"bunker",.52);return o.ok?(start(),say(o.line+" They dig tonight.",name)):Object.assign(deep(i),{line:o.line});},v=asked(i,"bunker");
    if(v&&!v.ok)return say("They said no, "+v.no+" to "+v.yes+".",name,[Q.money(i)>=BRIBE(i)?{id:"st-d-lob",label:"Lobby "+$(BRIBE(i)),go(){lobby(i,"bunker");return vote();}}:null,{id:"st-d-alone",label:"Order it anyway",go:()=>start("alone")}].filter(Boolean));
    return say(plan+(i?"The council":"Congress")+" has to vote on it.",name,[{id:"st-d-vote",label:"Call the vote",go:vote}]);}
  /* THE DRONES (recon.js): a look, and once something has been seen, eight that do not come back. Whom: his enemy first */
  function drones(i){
    const R=F.recon,L=[];const e=F.moves?F.moves.foe(i):-1;if(e>=0)L.push(e);for(const k of F.moves?F.moves.matters(i):[])if(!L.includes(k)&&L.length<3)L.push(k);
    return say("Whom do we look at?",short(i),L.map(b=>({id:"st-a"+b,label:short(b),go:()=>over(i,b)})));}
  function over(i,b){
    const R=F.recon,s=R.seen(b),n={};for(const q of s)n[q.k]=(n[q.k]||0)+q.n;const what=Object.keys(n).map(k=>R.NAME[k]).join(", "),war_=F.moves&&F.moves.foe(i)===b;
    const L=[{id:"st-a-look",label:"Scout",go(){const r=R.scout(i,b);return say(r.line);}}];if(war_&&R.kinds(i,b).length)L.push({id:"st-a-hit",label:"Strike",go(){const K=R.kinds(i,b).map(k=>({id:"st-a-"+k,label:{missiles:"Missiles",planes:"Aircraft",armour:"Armour",guns:"Guns",ammo:"Ammunition",troops:"Soldiers"}[k],go(){const r=R.strike(i,b,k);return say(r.line);}}));const page=n=>say("At what? Eight of them, $4,000.","Over "+short(b),K.length<=n+3?K.slice(n):K.slice(n,n+2).concat({id:"st-a-more"+n,label:"More",go:()=>page(n+2)}));return page(0);}});
    return say(what?"On your map: "+what+".":"We have seen nothing of theirs yet.","Over "+short(b),L);}
  function rule(i){
    const h=hold(i),L=[],to=(st,label,line)=>({id:"st-h-"+st,label,go(){setHold(i,st);return say(line,short(i),st==="puppet"?forms(i):null);}});
    if(h.st!=="puppet")L.push(to("puppet","Make puppet","They keep their flag. Now choose who rules them."));else L.push({id:"st-gov",label:"Government",go:()=>say("It is "+FORMS[form(i)].name(short(i))+" now.",short(i),forms(i))});
    if(h.st!=="annexed")L.push(to("annexed","Annex","It is ours. The maps are being printed."));if(h.st!=="occupied")L.push(to("occupied","Send soldiers","They will be in the town hall by tonight."));return L;}
  function menu(i){
    if(!mine(i))return rule(i);const L=[];if(F.walls)L.push({id:"st-walls",label:"Borders",go:()=>say("",short(i),walls(i))});
    if(i)L.push({id:"st-form",label:"Government",go:()=>say(FORMS[form(i)].name(short(i))+". "+mood(liked(i)),short(i),forms(i))});
    if(F.under&&F.bases[i])L.push({id:"st-deep",label:"Bunker",go:()=>deep(i)});
    if(F.recon&&F.bases[i])L.push({id:"st-air",label:"Drones",go:()=>drones(i)});
    const h=Q.holds(i);if(h.length)L.push({id:"st-held",label:"Conquests",go:()=>say("",short(i),h.slice(0,3).map(k=>({id:"st-k"+k,label:short(k),go:()=>say(hold(k).st==="puppet"?"A puppet. "+$(Q.income(k)*hold(k).share)+" a day.":hold(k).st==="annexed"?"A province. "+$(Q.income(k)*hold(k).share)+" a day.":"Occupied. "+$(Q.income(k)*hold(k).share)+" a day.",short(k),rule(k))})))});return L;}

  // his chief of staff has it all by telephone
  const onLine=v=>({id:v.id,label:v.label,run(){const r=v.go()||{};if(r.set&&r.set.length)return{ok:false,pending:true,why:r.line||r.name||"Which?",choices:r.set.map(onLine)};return{ok:true,line:r.line||"As you wish."};}});
  const lead=()=>F.moves&&F.moves.mine?F.moves.mine():-1;
  (C.phoneBook=C.phoneBook||[]).push({contacts(){const m=lead();return m<0?[]:[{id:"staff:"+m,name:"Chief of staff",role:Q.name(m),kind:"leader"}];},script(s){const q=/^staff:(\d+)$/.exec(s),m=lead();if(!q||m<0)return null;const g=C.player&&C.player.gender;return{line:"Yes, "+title(m,g)+"?",choices:menu(m).map(onLine)};}});

  // ================================================================ a day of it
  function daily(){
    for(let i=1;i<N;i++){const f=FORMS[form(i)],q=row(i);if(q.over==null&&Q.yours(i))move(i,f.mood*.6);
      // the others change as well, seldom: whoever is hated long enough goes, and somebody in uniform comes, or a vote
      if(q.over==null&&!Q.yours(i)&&day()-(q.formDay||-30)>25&&H(i,day(),0x5c3)<.004+(liked(i)<30?.02:0)){const to=decree(i)?"republic":H(i,day(),0x5c4)<.7?"junta":"crown";set(i,to,to==="republic"?"The people of "+short(i)+" have thrown out their "+title(i,"m").toLowerCase()+".":to==="junta"?"Soldiers hold "+short(i)+". Parliament is closed.":short(i)+" crowns a king.");}}}
  F.state={FORMS,BORN,form,decree,title,may,change,odds,hold,setHold,ask,lobby,menu,liked,seize:set,day:daily,name:i=>{const q=row(i);return q.over!=null&&q.st==="annexed"?"The Province of "+short(i):FORMS[q.form]&&q.form!==BORN[i]?FORMS[q.form].name(short(i)):"";},
    // what flies there when it is not the old one: flags.js setRegime
    regime:i=>{const f=row(i).form;return!FORMS[f]||f===BORN[i]?null:{crown:"monarchy",junta:"junta",commune:"communism",order:"fascism",company:"dictatorship"}[f]||null;}};
  if(Q.flags)safe(()=>Q.flags());
})(window.CBZ);
