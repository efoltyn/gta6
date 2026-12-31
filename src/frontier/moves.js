/* WHAT COUNTRIES DO TO EACH OTHER: trade, a pact, a threat, war, peace; and what they do about a war that is not theirs. One table for the player and for the other fifteen.

   Whoever is asked decides by what he feels (realm.js likes; and if the player asks, by what that town thinks of him, regard.js)
   and by who is stronger. The others move by themselves as well: something happens between two of them nearly every day of the
   sun, one reads it in the news and hears it in both towns. If it is about a country the player rules, its ruler rings him:
   Accept or Reject.

     F.moves
       may(k, a, b)       can a do that to b today: "" or why not
       agrees(k, a, b)    would b say yes
       act(k, a, b)       done -> { ok, line }   k: trade | untrade | ally | unally | threaten | war | peace
                          and:  call    a is at war and asks b to come            join   a goes into b's war, on b's side
                                leave   a takes its people out of b's war again   arms   a sends rifles to b, who is at war
                                broker  a brings b and whoever b fights to one table
       helpers(i)         [{ k, n }] who stands beside i in its war, with how many men. in_(k) -> whose war k is in, -1
       power(i)           soldiers and machines, half of what its friends have added
       mine()             the country the player speaks for on the telephone, -1: none
       lands(i, then)     what follows "Countries" on the desk of town i (seats.js): the three that matter today; then one of them, then
                          what to say to it. words(i, b) the same as names; matters(i) [b, ...]
       day()              one day of the others
   WHO JOINS sends a quarter of his men, and they are in the other's army (polwar.js militaryOf) as long as it lasts: they are in the
   counted fights, in the real ones, in the numbers on the wall. What is left of them goes home when the war is over, or he is called
   back. A pact is worth what it is worth on that day: they are asked, they may say no, and it is remembered.
   Kept in realm.js's book: trade ["a|b"], log [[day, k, a, b, result]], with [{ w: war, a: whose side, k, n, of }]. The others go to war only when F.warsRun says that a war
   between two of them comes to an end by itself (town_bases.js / polwar.js).
   LOAD: after realm.js, seats.js, regard.js                                                                                  */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q)return;
  const g=C.game||{},hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,id=Q.id,short=Q.short,N=Q.N,$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const book=()=>{Q.of(0);const w=C.cityWorldEnsure?C.cityWorldEnsure():null,B=w&&w.realm;if(!B)return{trade:[],log:[],pact:[]};if(!B.trade)B.trade=begin();B.log=B.log||[];return B;},pair=(a,b)=>a<b?a+"|"+b:b+"|"+a,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  // who trades with whom when it begins: neighbours who can stand each other, three at the most
  const begin=()=>{const T=[],n={},L=[],P=F.places;for(let a=0;a<N;a++)for(let b=a+1;b<N;b++){const d=hyp(P[a][1]-P[b][1],P[a][2]-P[b][2]),v=Q.likes(a,b);if(v>=4&&d<2700)L.push([v*2-d/80,a,b]);}for(const [,a,b] of L.sort((p,q)=>q[0]-p[0]))if((n[a]||0)<3&&(n[b]||0)<3){n[a]=(n[a]||0)+1;n[b]=(n[b]||0)+1;T.push(pair(a,b));}return T;},partners=i=>book().trade.filter(q=>q.split("|").map(Number).includes(i)).length;
  const PW=()=>C.polwar,war=i=>PW()&&PW().activeWarFor?PW().activeWarFor(id(i)):null,foe=i=>{const w=war(i);return w?Q.index(w.sides[0]===id(i)?w.sides[1]:w.sides[0]):-1;},own=i=>Q.of(i).over==null,trades=(a,b)=>book().trade.includes(pair(a,b));
  const alone=i=>{const m=PW()&&PW().militaryOf?PW().militaryOf(id(i)):null;return m?Math.max(1,((m.soldiers||0)+(m.planes||0)*15+(m.missiles||0)*8+(m.warheads||0)*400)*(.6+.4*(m.readiness==null?.5:m.readiness))*(F.state?.7+.3*F.state.FORMS[F.state.form(i)].arms:1)):100;};
  const power=i=>{let p=alone(i);for(let k=0;k<N;k++)if(k!==i&&(Q.allied(i,k)||Q.of(k).over===i))p+=alone(k)*.5;return p;};
  const feel=(a,b)=>Q.likes(a,b)+(Q.yours(a)&&F.regard?safe(()=>F.regard(b).points,0)*.35:0);
  const goods=(a,b)=>{const G=F.GOODS||{};let n=0;for(const k in G)if(G[k].from===a||G[k].from===b)n++;return n;},worth=(a,b)=>900+450*goods(a,b);

  // ---------------------------------------------------------------- beside somebody else
  const beside=()=>{const B=book();return B.with||(B.with=[]);},live=q=>{const w=war(q.a);return!!w&&w.id===q.w;},helpers=i=>beside().filter(q=>q.a===i&&live(q)),in_=k=>{const q=beside().find(q=>q.k===k&&live(q));return q?q.a:-1;},troops=i=>{const m=PW()&&PW().militaryOf?PW().militaryOf(id(i)):null;return m||null;};
  function send(k,a){const w=war(a),m=troops(k),to=troops(a);if(!w||!m||!to)return 0;const n=Math.floor((m.soldiers||0)*.25);if(n<4)return 0;m.soldiers-=n;to.soldiers=(to.soldiers||0)+n;to.readiness=Math.min(1,(to.readiness==null?.5:to.readiness)+.06);beside().push({w:w.id,a,k,n,of:to.soldiers});return n;}
  // what is left of them goes home: as many of the hundred as are left of the army they were in
  function home(q){const m=troops(q.k),from=troops(q.a),L=beside(),i=L.indexOf(q);if(i>=0)L.splice(i,1);if(!m||!from)return 0;const n=Math.min(Math.floor(from.soldiers||0),Math.round(q.n*Math.max(0,Math.min(1,(from.soldiers||0)/Math.max(1,q.of)))));from.soldiers-=n;m.soldiers=(m.soldiers||0)+n;return n;}
  function over_(){for(const q of beside().slice())if(!live(q)){const n=home(q);if(Q.yours(q.k)&&C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:n+" of the "+q.n+" who went to "+short(q.a)+" are home."}));if(!Q.yours(q.k)&&Q.likes(q.a,q.k)<70)Q.sour(q.a,q.k,8);save();}}
  // go in on somebody's side: his enemy is ours, and those who stand by that enemy do not like it either
  const side_=(k,a)=>{const e=foe(a),n=send(k,a);if(!n)return 0;Q.sour(k,a,22);if(e>=0){Q.sour(e,k,-34);const T=book().trade,t=T.indexOf(pair(k,e));if(t>=0)T.splice(t,1);for(let i=0;i<N;i++)if(i!==k&&i!==e&&i!==a&&Q.allied(i,e))Q.sour(i,k,-9);}return n;};
  const can=(k,a)=>!war(a)?short(a)+" is not at war.":in_(k)===a?"Our troops are already there.":in_(k)>=0?"They stand beside "+short(in_(k))+" already.":war(k)?short(k)+" has a war of its own.":foe(a)===k?"We're at war with them.":foe(a)>=0&&Q.allied(k,foe(a))?short(k)+" has a pact with "+short(foe(a))+".":!((troops(k)||{}).soldiers>=16)?short(k)+" doesn't have enough soldiers to send.":"";
  // are they ready to stop, both of them: how tired, how long, how even, and whether they listen to who asks
  const tired=(a,b)=>{const w=war(b),c=foe(b);if(!w||c<0)return 0;const t=w.fatigue||{},f=w.fronts&&w.fronts[0]?w.fronts[0].position:.5,long=Math.max(0,(C.worldDay?C.worldDay():day())-w.startedDay);return Math.min(1,(long+1)/9)*(.1+((t[id(b)]||0)+(t[id(c)]||0))/260+Math.min(.25,long/90)+(Math.abs(f-.5)<.14?.14:-.12)+(feel(a,b)+feel(a,c))/260+Math.min(.12,power(a)/(power(b)+power(c)+1)*.12));};
  const RIFLES=12e3,sent=(a,b)=>!!F.arms&&F.arms.jobs().some(j=>j.a===a&&j.b===b&&/wait|road|you/.test(j.st));

  // ---------------------------------------------------------------- the table
  const K={
    call:{may:(a,b)=>!war(a)?"We're not at war with anyone.":can(b,a),agrees:(a,b)=>feel(a,b)+(Q.allied(a,b)?18:-22)+(power(a)>power(foe(a))?6:-8)+H(b*5+a,day(),0x711)*24>=38,yes:(a,b)=>side_(b,a),no(a,b){Q.sour(a,b,Q.allied(a,b)?-12:-2);}},
    join:{may:(a,b)=>can(a,b),agrees:(a,b)=>Q.likes(a,b)>-35,yes:(a,b)=>side_(a,b)},
    leave:{may:(a,b)=>in_(a)===b?"":"We don't have any troops there.",yes(a,b){const q=beside().find(q=>q.k===a&&q.a===b&&live(q));Q.sour(b,a,-24);return q?home(q):0;}},
    // (a load that has to get there: arms.js. What it is worth to them is what comes out of the lorry)
    arms:{may:(a,b)=>!war(b)?short(b)+" is not at war.":foe(a)===b?"We're at war with them.":Q.money(a)<RIFLES?"We can't afford that.":sent(a,b)?"We've already got a shipment on its way to them.":"",yes(a,b){if(!F.arms||!Q.pay(a,RIFLES))return null;F.arms.order(a,b,{gift:1});Q.sour(a,b,9);const e=foe(b);if(e>=0)Q.sour(e,a,-15);return RIFLES;}},
    guns:{may:(a,b)=>F.arms?F.arms.sellable(a,b):"No.",agrees:(a,b)=>war(b)||Q.likes(b,a)+H(a*11+b,day(),0x70b)*30>14,yes(a,b){const j=F.arms.sell(a,b);return j?F.arms.PRICE[j.kind]:null;}},
    broker:{may:(a,b)=>!war(b)?short(b)+" is not at war.":foe(a)===b?"We're at war with them.":in_(a)>=0&&(in_(a)===b||in_(a)===foe(b))?"We can't be the peacemaker, we're fighting in that war.":book().log.some(q=>q[1]==="broker"&&q[0]===day()&&q[2]===a&&(q[3]===b||q[3]===foe(b)))?"They already said no today. Try again tomorrow.":"",agrees:(a,b)=>tired(a,b)>H(a*7+Math.min(b,foe(b)),day(),0x712)*.95,
      yes(a,b){const c=foe(b);PW().makePeace(id(b));Q.sour(a,b,16);Q.sour(a,c,16);Q.sour(b,c,14);const o=C.polity&&C.polity.get?C.polity.get(id(a)):null;if(o&&isFinite(o.approval))o.approval=Math.min(100,o.approval+8);return c+1;},no(){}},
    trade:{may:(a,b)=>trades(a,b)?"We already have a trade deal with them.":foe(a)===b?"We're at war with them.":"",agrees:(a,b)=>feel(a,b)>=-8+H(a*3+b,day(),0x701)*10,yes(a,b){book().trade.push(pair(a,b));Q.sour(a,b,6);return worth(a,b);},no(a,b){Q.sour(a,b,-2);}},
    untrade:{may:(a,b)=>trades(a,b)?"":"We don't have a trade deal with them.",yes(a,b){const T=book().trade,k=T.indexOf(pair(a,b));if(k>=0)T.splice(k,1);Q.sour(a,b,-10);}},
    ally:{may:(a,b)=>Q.allied(a,b)?"We have a pact with them.":foe(a)===b?"We're at war with them.":"",agrees:(a,b)=>feel(a,b)>=26&&!(foe(a)>=0&&Q.likes(b,foe(a))>10),yes(a,b){Q.ally(a,b);Q.sour(a,b,10);for(let k=0;k<N;k++)if(k!==a&&k!==b){if(Q.likes(k,b)<=-30)Q.sour(k,a,-7);if(Q.likes(k,a)<=-30)Q.sour(k,b,-7);}},no(a,b){Q.sour(a,b,-3);}},
    unally:{may:(a,b)=>Q.allied(a,b)?"":"We don't have a pact with them.",yes(a,b){Q.ally(a,b,false);Q.sour(a,b,-22);}},
    // give me money, or: whoever is half as strong pays, if he has not too much pride
    threaten:{may:(a,b)=>foe(a)===b?"We're at war with them.":Q.allied(a,b)?"We have a pact with them.":"",agrees:(a,b)=>power(a)>power(b)*(1.5+H(b,day(),0x702)*.9),sum:b=>Math.max(1000,Math.min(4e4,Math.round(Q.money(b)*.25/500)*500)),yes(a,b){const n=Math.min(K.threaten.sum(b),Q.money(b));if(Q.pay(b,n))Q.earn(a,n);Q.sour(a,b,-16);return n;},no(a,b){Q.sour(a,b,-14);for(let k=0;k<N;k++)if(k!==a&&k!==b&&Q.allied(b,k))Q.sour(a,k,-6);}},
    war:{may:(a,b)=>!PW()||!PW().declareWar?"We don't have an army.":war(a)?"We're already fighting one war.":war(b)?short(b)+" is at war with somebody else.":Q.allied(a,b)?"We have a pact with them.":"",yes(a,b){const T=book().trade,k=T.indexOf(pair(a,b));if(k>=0)T.splice(k,1);const w=PW().declareWar(id(a),id(b),{byPlayer:Q.yours(a)});if(!w)return null;for(let q=0;q<N;q++)if(q!==a&&q!==b&&Q.allied(b,q))Q.sour(a,q,-24);return 1;}},
    peace:{may:(a,b)=>foe(a)===b?"":"We're not at war with them.",agrees(a,b){const w=war(a);if(!w)return false;const f=w.fronts&&w.fronts[0],p=f?f.position:.5,mine=w.sides[0]===id(a)?p:1-p,t=w.fatigue&&w.fatigue[id(b)]||0;return mine>=.5||t>45||H(b,day(),0x703)<.3;},yes(a){PW().makePeace(id(a));},no(){}}};
  /* what b says to it, on the line */
  const SAYS={trade:{yes:["Sounds good. We can have the first trucks there on Monday.","Sure. We've been looking for new buyers anyway."],no:["With you? No thanks.","Not the way things are between us right now."]},ally:{yes:["Okay, let's do it. I'll have my people send over the paperwork.","Yes. If anyone attacks you, they'll have to deal with us too."],no:["That's a big step. I don't think we're there yet.","Honestly, I don't trust you enough for that."]},
    call:{yes:["We said we'd help, and we will. Our troops are on the way.","I'll have soldiers headed your way tonight. Hang in there."],no:["I'm sorry, I can't. I'm not sending our kids to die in your war.","No. You should've talked to me before you started this."]},join:{yes:["You'd do that for us? Thank you. I won't forget this.","Thank God. We really need the help."],no:["Thanks, but no. I don't want your soldiers in my country."]},leave:{yes:["So you're just leaving us here? Fine. Go."]},
    arms:{yes:["Thank you. Please get them here as fast as you can.","Thank you. We'll have people waiting at the border for the truck."]},guns:{yes:["That's a fair price, we'll take it. Tell your driver to be careful.","Deal. I'll send the money today, so make sure they get here."],no:["We don't need more guns. We need food.","Not right now. Maybe next month."]},broker:{yes:["If they'll come to the table, so will I. Set it up.","I'm tired of this war. I'll sit down with them if you're there too."],no:["Not while their troops are in my country.","Tell them to pull their troops out first, and then we'll talk."]},
    threaten:{yes:["Okay, okay. We'll pay. But just this once.","Fine, take the money. Just leave us alone."],no:["You want our money? Come and try to take it.","You don't get to threaten me. This conversation's over."]},peace:{yes:["Yes. I think we've both had enough of this.","Okay. You pull your troops out and I'll pull out mine."],no:["Why would I stop now? We're winning.","You started this. You don't get to just call it off."]},untrade:{yes:["All right, if that's what you want. We'll sell to somebody else."]},unally:{yes:["Wow. So much for our agreement."]},war:{yes:["You're making a huge mistake."]}};
  const one=(L,a,b)=>L[Math.floor(H(a*17+b,day(),0x704)*L.length)%L.length];
  const may=(k,a,b)=>!K[k]||a===b||a<0||b<0?"No.":!own(a)?"We do what "+short(Q.of(a).over)+" says.":!own(b)?short(b)+" does what "+short(Q.of(b).over)+" says. You'd have to talk to them.":K[k].may(a,b),agrees=(k,a,b)=>!K[k].agrees||!!K[k].agrees(a,b);

  // ---------------------------------------------------------------- done: to them, in the news, in both towns
  const WIRE={call:(a,b,n)=>b+" is sending "+n+" soldiers to help "+a+".",join:(a,b,n)=>a+" has joined the war on "+b+"'s side and is sending "+n+" soldiers.",leave:(a,b)=>a+" is pulling its soldiers out of "+b+".",arms:(a,b)=>a+" is sending weapons to "+b+".",guns:()=>"",broker:(a,b,c)=>b+" and "+short(c-1)+" have agreed to end their war after peace talks led by "+a+".",trade:(a,b)=>a+" and "+b+" have signed a trade deal.",ally:(a,b)=>a+" and "+b+" have signed a defense pact.",unally:(a,b)=>a+" has ended its defense pact with "+b+".",untrade:(a,b)=>a+" has cut off trade with "+b+".",threaten:(a,b,n)=>n?b+" has paid "+a+" "+$(n)+" to avoid a war.":b+" has refused "+a+"'s demand for money.",peace:(a,b)=>a+" and "+b+" have made peace."};
  const HERE={call:o=>"I saw soldiers from "+o+" driving through town. They're here to help us, I guess.",join:o=>"So now we're fighting "+o+"'s war with them.",leave:o=>"Our soldiers are coming home from "+o+". It's about time.",arms:o=>"Somebody told me we're shipping guns to "+o+".",guns:o=>"My friend drives a truck, and he says there's a lot of guns going to "+o+" right now.",broker:o=>"They got "+o+" to make peace. Isn't that something?",trade:(o)=>"We're getting trucks from "+o+" twice a day now, and prices are already coming down.",ally:o=>"We signed a pact with "+o+". If they get attacked we have to help, and the other way around.",unally:o=>"I heard the pact with "+o+" fell apart.",untrade:o=>"You can't get anything from "+o+" anymore. They cut off trade.",peace:o=>"The war with "+o+" is over. My nephew got home yesterday."},
    PAID=o=>"We paid "+o+" to leave us alone. They'll be back for more, you watch.",PROUD=o=>o+" tried to shake us down for money and we told them no.",GOT=o=>"I heard "+o+" is paying us so we won't attack them.",WANT=o=>"We told "+o+" to pay up and they said no. I hope this doesn't turn into a war.";
  let TOLD=[];
  function news(){
    const L=F.localNews;if(!L)return;for(const q of TOLD){const k=L.indexOf(q);if(k>=0)L.splice(k,1);}TOLD=[];
    for(const [d,k,a,b,r] of book().log.slice(-8)){const on=()=>day()<=d+5,put=(i,s)=>TOLD.push(["mv"+d+k+a+"_"+b+"_"+i,i,on,s]);if(k==="threaten"){put(b,r?PAID(short(a)):PROUD(short(a)));put(a,r?GOT(short(b)):WANT(short(b)));}else if(HERE[k]&&!(k==="broker"&&!r)){put(a,HERE[k](short(b)));put(b,HERE[k](short(a)));}}L.push(...TOLD);
  }
  function note(k,a,b,r){const B=book();B.log.push([day(),k,a,b,r||0]);if(B.log.length>14)B.log.shift();const w=WIRE[k]&&WIRE[k](short(a),short(b),r);if(w&&C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:w}));news();save();}
  function act(k,a,b,force){
    const why=may(k,a,b);if(why)return{ok:false,line:why};const yes=force==null?agrees(k,a,b):!!force,S=SAYS[k]||{},L=yes?S.yes:S.no||S.yes;
    const r=yes?K[k].yes(a,b):K[k].no&&K[k].no(a,b);if(k==="war"&&r==null)return{ok:false,line:"The army won't do it."};if(yes||k==="threaten")note(k,a,b,yes?r:0);else if(k==="broker"){book().log.push([day(),k,a,b,0]);save();}return{ok:yes,line:L?one(L,a,b):"",n:yes?r||0:0};
  }

  // ================================================================ the others
  const ruler=i=>Q.ruler(i),mine=()=>{let b=-1,bp=-1;for(let i=0;i<N;i++)if(own(i)&&Q.yours(i)){const p=alone(i);if(p>bp){bp=p;b=i;}}return b;};
  // it is about his: the other one rings. Accept, or Reject
  function ask(k,a,b){
    const A=C.phoneApps;if(!A||!A.ring)return false;const n=ruler(a),sum=k==="threaten"?K.threaten.sum(b):0,line={trade:"Hi. I think we could both make some money here. How would you feel about a trade deal?",ally:"Hi. I've been thinking we should have each other's backs. Would you sign a defense pact with us?",threaten:"I want "+$(sum)+" from you by tonight. If I don't get it, I'm sending soldiers.",peace:"I think this war's gone on long enough. Can we end it?",join:"They've crossed our border and we need help. We have a pact. Can you send troops?",table:"I just talked to "+short(foe(b)<0?b:foe(b))+". They'll agree to a ceasefire if you do. What do you say?"}[k];if(!line)return false;
    const said=yes=>()=>{
      // (he is asked to come: then it is he who joins. Or somebody has talked to the other side)
      if(k==="join"){if(!yes){const keep=Q.likes(a,b)-26;Q.sour(a,b,-26);if(keep<4&&Q.allied(a,b))act("unally",a,b,true);return{ok:true,line:"Okay. We'll remember that when you need something."};}const r=act("join",b,a,true);return r.ok?{ok:true,line:r.line}:{ok:false,why:r.line};}
      if(k==="table"){if(!yes)return{ok:true,line:"All right. I had to try."};const r=act("broker",a,b,true);return r.ok?{ok:true,line:"That's great news. We'll do the talks here, tomorrow at ten."}:{ok:false,why:r.line};}
      const r=act(k,a,b,yes);if(!r.ok&&yes)return{ok:false,why:r.line};if(!yes&&k!=="threaten")K[k].no&&K[k].no(a,b);return{ok:true,line:k==="threaten"?yes?"Good. That was the smart thing to do.":"Okay. You had your chance.":yes?one(SAYS[k].yes,a,b):"That's too bad. Call me if you change your mind."};};
    ASKED[a]=day();A.ring({key:"land:"+k+":"+a+":"+b+":"+day(),id:"land:"+a,name:n.name,role:Q.name(a),line,voicemail:"Hi, it's "+n.name+" in "+Q.name(a)+". Can you call me back when you get this?",choices:[{id:"yes",label:"Accept",run:said(true)},{id:"no",label:"Reject",run:said(false)}]});return true;
  }
  /* one day: of everything that could happen between two of them, the likely things weigh more. (The same day comes out the same.) */
  function day_(){
    const d=day(),L=[],B=book(),lastWar=B.log.reduce((m,q)=>q[1]==="war"?Math.max(m,q[0]):m,-99);
    for(let a=0;a<N;a++){if(!own(a)||Q.yours(a))continue;for(let b=0;b<N;b++){if(a===b||!own(b))continue;const v=Q.likes(a,b),y=Q.yours(b),put=(k,w)=>{if(!may(k,a,b)&&(y||k==="threaten"||k==="war"||k==="unally"||k==="untrade"||agrees(k,a,b)))L.push([k,a,b,w*(y?6:1)]);},P=F.places,near=Math.max(.3,1.6-hyp(P[a][1]-P[b][1],P[a][2]-P[b][2])/3200);
      if(v>=6&&(y||partners(a)<4&&partners(b)<4))put("trade",near*(.35+goods(a,b)*.15));if(v>=34&&trades(a,b)||v>=44)put("ally",1.6);if(v<=-24&&v>-86)put("threaten",near*Q.LAND[a].arms*3.6);if(v<=-6&&v>-24&&power(a)>power(b)*1.6)put("threaten",near*Q.LAND[a].arms*.9);if(v<-12)put("unally",3);if(v<-18)put("untrade",2);if(foe(a)===b)put("peace",1.2);
      if(F.warsRun&&v<=-62&&Q.LAND[a].arms>=.35&&d-lastWar>=5&&power(a)>power(b)*1.15)put("war",9*Q.LAND[a].arms);}}
    let k=H(d,1,0x705)<.82?1:0;if(k&&H(d,2,0x706)<.25)k=2;
    for(let i=0;i<k&&L.length;i++){const sum=L.reduce((s,q)=>s+q[3],0);let r=H(d*3+i,7,0x707)*sum,n=0;while(n<L.length-1&&(r-=L[n][3])>0)n++;const [m,a,b]=L.splice(n,1)[0];if(may(m,a,b))continue;if(Q.yours(b)&&/trade|ally|threaten|peace/.test(m)&&!/^un/.test(m)){if(ask(m,a,b))continue;}act(m,a,b,m==="threaten"?null:true);}
    // A WAR IS NOT ONLY THE TWO OF THEM. Whoever has signed something is asked, on both sides; he comes, or he does not. Somebody who can
    // stand them both tries to stop it. If it is the player who has signed, his telephone rings
    const wars=[];for(let i=0;i<N;i++)if(foe(i)>i)wars.push([i,foe(i)]);
    for(const [x,y] of wars){let sent=0;for(const [i,e] of [[x,y],[y,x]])for(let q=0;q<N&&!sent;q++){if(q===i||q===e||!Q.allied(q,i)||can(q,i))continue;const w=war(i),since=(C.worldDay?C.worldDay():d)-w.startedDay;
        if(Q.yours(q)){if(since<=6&&ASKED["j"+w.id]==null&&ask("join",i,q)){ASKED["j"+w.id]=d;sent=1;}continue;}if(Q.yours(i))continue;                       // (the player calls them himself)
        if(H(q*19+i,d,0x713)<.16+Math.max(0,Q.likes(q,i))/260&&helpers(i).length<2){act("call",i,q,true);sent=1;}}
      if(!sent&&H(x*23+y,d,0x714)<.12){let best=-1,v=12;for(let q=0;q<N;q++){if(q===x||q===y||!own(q)||Q.yours(q)||in_(q)>=0)continue;const s=Math.min(Q.likes(q,x),Q.likes(q,y));if(s>v){v=s;best=q;}}if(best>=0){const his=Q.yours(x)?x:Q.yours(y)?y:-1;if(!may("broker",best,x)){if(his>=0){if(tired(best,his)>.42)ask("table",best,his);}else if(agrees("broker",best,x))act("broker",best,x,true);}}}}
    // what trade brings, to both
    for(const q of B.trade){const [a,b]=q.split("|").map(Number);if(foe(a)===b||!own(a)||!own(b))continue;const n=worth(a,b);Q.earn(a,n);Q.earn(b,n);}
    // they get used to each other: a pact warms, a threat is forgotten slowly (relations.js drifts to nothing by itself)
    for(const q of B.pact||[]){const [a,b]=q.split("|").map(Number);if(Q.likes(a,b)<55)Q.sour(a,b,2);}
  }

  // ================================================================ his desk (seats.js), and his telephone
  const speak=(b,l)=>{if(!l)return;const r=ruler(b);if(C.speech&&C.speech.phone)safe(()=>C.speech.phone(l,{secs:Math.max(2.4,1.2+l.length*.05),name:r.name}));else if(C.city&&C.city.note)C.city.note(l,4);},note_=t=>{if(C.city&&C.city.note)C.city.note(t,3.5);};
  const mood=v=>v>=40?"friends":v>=12?"friendly":v>-12?"neutral":v>-45?"hostile":"enemies",apart=(a,b)=>{const P=F.places;return hyp(P[a][1]-P[b][1],P[a][2]-P[b][2]);},order=i=>{const L=[];for(let k=0;k<N;k++)if(k!==i&&own(k))L.push(k);return L.sort((a,b)=>(foe(i)===b)-(foe(i)===a)||Math.abs(Q.likes(i,b))-apart(i,b)/90-(Math.abs(Q.likes(i,a))-apart(i,a)/90));};
  /* WHO MATTERS TODAY, three at the most: whoever he fights, whoever has just asked him or threatened him, those he has a pact or a
     quarrel with, and else the neighbours. Everybody else is in the telephone, where all of them stand in one list. */
  const matters=i=>{const d=day(),v=k=>(foe(i)===k?900:0)+(war(k)&&foe(i)!==k?70:0)+(war(i)&&Q.allied(i,k)?200:0)+(book().log.some(q=>q[3]===i&&q[2]===k&&d-q[0]<=2)||ASKED[k]===d?400:0)+(Q.allied(i,k)?120:0)+(Q.likes(i,k)<=-30?90:0)+(trades(i,k)?25:0)+Math.abs(Q.likes(i,k))*.6-apart(i,k)/40;return order(i).sort((a,b)=>v(b)-v(a)).slice(0,3);};
  const WORD={call:"Call to war",join:"Join war",leave:"Leave war",arms:"Send rifles",guns:"Sell weapons",broker:"Broker peace",peace:"Make peace",ally:"Ally",trade:"Trade",threaten:"Threaten",war:"Declare war",untrade:"End trade",unally:"End pact"};
  /* WHAT ONE SAYS TO THEM. What we have we can end, what we have not we can ask for: a pact and trade are one word each. An enemy is
     threatened first. War is what comes after a threat, the same day or the two after it. */
  const said=(i,b)=>book().log.some(q=>q[1]==="threaten"&&q[2]===i&&q[3]===b&&day()-q[0]<=2);
  const words=(i,b)=>{if(foe(i)===b)return["peace"];const about=war(b)?in_(i)===b?["leave","arms"]:["join","broker","arms"].filter(k=>!may(k,i,b)):war(i)&&!may("call",i,b)?["call"]:[];return about.concat(plain(i,b));};
  const plain=(i,b)=>{const pact=Q.allied(i,b),kin=[pact?"unally":"ally",trades(i,b)?"untrade":"trade"],hard=pact?[]:[said(i,b)?"war":"threaten"];if(F.arms&&!F.arms.sellable(i,b))kin.push("guns");return Q.likes(i,b)>-12?kin.sort((p,q)=>/^un/.test(p)-/^un/.test(q)).concat(hard):hard.concat(kin.reverse());};      // (what one asks for before what one ends)
  // on his desk: the three of them, then one, then what follows. `then(set, name)` hangs the next words on the desk (seats.js)
  function lands(i,then){return matters(i).map(b=>({id:"mv-to"+b,label:short(b),fn:()=>{then(at(i,b,then),short(b)+", "+mood(Q.likes(i,b)));}}));}
  const sure=(i,b,then)=>then([{id:"mv-no",label:"Reject",fn(){}},{id:"mv-yes",label:"Accept",fn(){const r=act("war",i,b);if(r.ok)speak(b,r.line);else note_(r.line);}}],"War with "+short(b)),declare=(i,b,then)=>({id:"mv-war",label:WORD.war,fn(){const no=may("war",i,b);if(no)note_(no);else sure(i,b,then);}});
  // three words on a desk: what is more than three stands behind the third
  const at=(i,b,then)=>{const L=at_(i,b,then),page=k=>L.length-k<=3?L.slice(k):[...L.slice(k,k+2),{id:"mv-more",label:"More",fn(){then(page(k+2),short(b)+", "+mood(Q.likes(i,b)));}}];return page(0);};
  const at_=(i,b,then)=>words(i,b).map(k=>k==="war"?declare(i,b,then):({id:"mv-"+k,label:WORD[k],fn(){const no=may(k,i,b),r=act(k,i,b);if(no){note_(r.line);return;}speak(b,r.line);if(k==="threaten"&&foe(i)!==b)then([declare(i,b,then)],short(b)+", "+mood(Q.likes(i,b)));}}));
  const ASKED={};
  const M=F.moves={may,agrees,act,power,mine,trades,foe,ask,lands,matters,words,helpers,in_,tired,day:day_};
  // the same words down the line, the same way: a threat, then war, then once more
  const line_=(m,b)=>{const done=r=>r.ok?{ok:true,line:r.line||"Done."}:{ok:false,why:r.line},war={id:"mv-war",label:WORD.war,run:()=>{const no=may("war",m,b);return no?{ok:false,why:no}:{ok:false,pending:true,why:"War? Are you serious?",choices:[{id:"mv-no",label:"Reject",run:()=>({ok:true,line:"Yeah, that's what I thought."})},{id:"mv-yes",label:"Accept",run:()=>done(act("war",m,b))}]};}};
    return words(m,b).map(k=>k==="war"?war:({id:"mv-"+k,label:WORD[k],run:()=>{const no=may(k,m,b),r=act(k,m,b);return k==="threaten"&&!no?{ok:false,pending:true,why:r.line,choices:[war]}:done(r);}}));};
  (C.phoneBook=C.phoneBook||[]).push({
    contacts(){const m=mine();if(m<0)return[];return order(m).map(b=>({id:"land:"+b,name:ruler(b).name,role:Q.name(b),kind:"leader"}));},
    script(s){const q=/^land:(\d+)$/.exec(s);if(!q)return null;const b=+q[1],m=mine();if(m<0)return{line:"Who is this?",choices:[]};const v=Q.likes(m,b);return{line:foe(m)===b?"You've got some nerve calling me.":v<=-40?"What do you want?":v>=30?"Good to hear from you.":"I'm listening.",choices:line_(m,b)};}});

  let WAS=null,acc=0;
  if(C.onUpdate)C.onUpdate(48.34,dt=>{
    if(g.mode&&g.mode!=="city")return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;for(const k in ASKED)delete ASKED[k];news();}if(C.worldIsMine&&!C.worldIsMine())return;if((acc+=dt||0)<2.5)return;acc=0;if(!C.polity||g.state&&g.state!=="playing")return;
    over_();const B=book(),d=day();if(B.moved==null||B.moved>d){B.moved=d;return;}if(B.moved<d){const h=C.cityHour?C.cityHour():12;if(d-B.moved>1||h>=9){B.moved=d-1<B.moved?d:B.moved+1;day_();save();}}
  });
})(window.CBZ);
