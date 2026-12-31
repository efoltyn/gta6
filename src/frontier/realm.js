/* SEVENTEEN COUNTRIES (the last one is an island). Every town on the map has a flag, a house its ruler sits in, a treasury, soldiers, friends and
   somebody it cannot stand.

   Nothing here is counted twice. Who sits in the chair, the treasury, the tax: city/polity.js, one record a town (nation.js
   F.townId). Soldiers, aircraft, warheads, wars: city/polwar.js by the same ids. What two of them have done to each other:
   city/relations.js. The cloth: city/flags.js. This is the rest: what a country is called, what it is like, what it has put into
   its house and its base, whom it obeys, who is its ally.

   Juniper's country is the old Republic itself (id "republic"): the White House, the Capitol, Fort Brandt. It is the big one.

   ONE RULE FOR WHAT GROWS, the house and the base. A thing is as big as the money that is in it (STEPS). Whoever rules puts it
   in; keeping it up costs three in a hundred a day, and who cannot pay loses as much of it; bombs and a lost war take their
   share at once. It grows and shrinks a step a day at most, and nobody ever sees it happen (seats.js, town_bases.js).

     F.realm
       id(i) index(id) at(x,z)          the country of town i as the other files know it; whose ground this is, -1 nobody's
       of(i)                            { i, id, name, short, over, allies, house, base, put, temper }  as it is now
       name(i) short(i) ruler(i)        "The Free Port of Southport", "Southport", { name, gender, you }
       money(i) pay(i, $, what)         its treasury; true if it had that much
       put(i, "house"|"base", $)        -> what went in; worn(i, what, share) takes a share out again
       size(i, "house"|"base")          house 1..3, base 0..3; STEPS; onSize: [f(i, what, from, to)]
       likes(a, b) sour(a, b, n, why)   -100..100; n more or less of it from today
       ally(a, b, on) allied(a, b)      a pact
       conquer(by, i) free(i)           it has lost: the other flag, the other's word, most of the money. And back
       day()                            one day of all sixteen; a pure step over what is saved
   Kept with the life: cityWorld.realm { v, day, r: { i: { h: [put, size], b: [put, size], over, calm, gk: who governs } }, pact: ["a|b"], feel: { "a|b": n } }
   LOAD: after places.js and flags.js, before nation.js (polity.js asks it what a country begins with)                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const hyp=Math.hypot,clamp=(a,b,v)=>Math.max(a,Math.min(b,v)),num=v=>isFinite(v)?+v:0,g=C.game||(C.game={});
  const c={white:"#f4f1e8",navy:"#1b2a5a",royal:"#1f4fa3",sky:"#6aa6da",teal:"#0f7f86",crimson:"#b1202f",maroon:"#6e1a2c",forest:"#1d6b3a",olive:"#4e5330",gold:"#e2b22f",ochre:"#d39a1c",orange:"#d8641e",black:"#16181c",sand:"#d9c38f",brick:"#a8452c",steel:"#5d6b75",copper:"#b86a35",plum:"#4a2b70"};
  const flag=(layout,colors,kind,color,at,bands)=>Object.assign({ratio:[2,3],layout,colors,emblem:at?{kind,color,at}:{kind,color}},bands?{bands}:{});
  /* w: how rich, 0..1. arms: how much of what is left goes to the barracks. house, base: the size it begins with (what is in it
     follows from that). Two colours and a sign each. */
  const LAND=[
    {n:t=>"The Republic of "+t,w:1,arms:.5,house:3,base:3},
    {n:t=>"The Salt March",w:.38,arms:.55,house:1,base:1,flag:flag("bands-h",[c.brick,c.brick,c.white],"salt",c.white,[.5,.35,.5])},
    {n:t=>"The Free Valley of "+t,w:.44,arms:.2,house:1,base:1,flag:flag("nordic",[c.white,c.forest,c.forest],"tree",c.forest,[.78,.25,.36])},
    {n:t=>"The Commons of "+t,w:.36,arms:.35,house:1,base:1,flag:flag("tricolour-v",[c.sky,c.white,c.sky],"lantern",c.navy)},
    {n:t=>"The Commonwealth of "+t,w:.55,arms:.45,house:1,base:1,flag:flag("bands-h",[c.navy,c.navy,c.navy,c.white],"anchor",c.white,[.5,.375,.56])},
    {n:t=>"The Principality of "+t,w:.95,arms:.12,house:2,base:1,flag:flag("hoist-triangle",[c.teal,c.teal,c.gold],"crown",c.gold)},
    {n:t=>t+" Command",w:.34,arms:.85,house:1,base:2,flag:flag("tricolour-h",[c.black,c.steel,c.black],"eagle",c.white,[.5,.5,.6],[1,2.4,1])},
    {n:t=>"The Oil State of "+t,w:.86,arms:.6,house:2,base:2,flag:flag("bands-v",[c.black,c.gold,c.gold],"drop",c.black,[.667,.5,.56])},
    {n:t=>"The "+t+" Territory",w:.4,arms:.8,house:1,base:1,flag:flag("diagonal",[c.crimson,c.black],"crossed-rifles",c.white)},
    {n:t=>"The Union of "+t,w:.42,arms:.5,house:1,base:1,flag:flag("plain",[c.crimson],"picks",c.gold)},
    {n:t=>"The "+t+" Wells",w:.5,arms:.3,house:1,base:1,flag:flag("plain",[c.navy],"flower",c.orange,[.5,.5,.66])},
    {n:t=>"The Bend",w:.2,arms:.4,house:1,base:1,flag:flag("bands-v",[c.black,c.copper,c.copper],"gear-star",c.black,[.667,.5,.56])},
    {n:t=>"The Free Port of "+t,w:.62,arms:.5,house:1,base:1,flag:flag("tricolour-h",[c.teal,c.white,c.teal],"wheel",c.maroon,[.5,.5,.46],[1,2.2,1])},
    {n:t=>"The Orchards",w:.28,arms:.1,house:1,base:1,flag:flag("border",[c.white,c.forest],"apple",c.crimson)},
    {n:t=>"The City of "+t,w:.8,arms:.55,house:2,base:2,flag:flag("tricolour-v",[c.royal,c.white,c.royal],"gate",c.royal)},
    {n:t=>"The "+t+" Compact",w:.4,arms:.4,house:1,base:1,flag:flag("triband-fimbriated",[c.forest,c.olive,c.forest,c.white],"axes",c.white)},
    {n:t=>"The Island State of "+t,w:.82,arms:.4,house:2,base:1,flag:flag("bands-h",[c.sky,c.navy,c.navy],"wheel",c.gold,[.5,.62,.5])}];
  /* WHO LIKES WHOM before anybody has done anything, and why (what is said of it) */
  const OLD=[[14,13,45,"Half the people in Rivergate have family out in the orchards."],[9,11,50,"One has the mine and the other has the smelter. They need each other."],[7,10,38,"One makes the fuel and the other flies the planes. It's always been a good deal for both."],[5,4,34,"That's where the fish comes from, and most of the money."],
    [4,12,-52,"They're two ports fighting over the same ships."],[8,15,-56,"They've got our people locked up in that prison for nothing."],[6,2,-46,"Their soldiers come here on leave, and people are sick of it."],[0,14,-30,"Both of them think they should be the capital."],[1,6,-28,"Coldwater wants control of the river crossing. So does everybody else."],[3,12,28,"Our lighthouse guides their ships in."],[5,16,40,"We share the bridge and the ferry, and we share the tourists."],[4,16,-34,"They keep fishing in our waters."],[12,16,30,"Everything we get by ship comes through their port."]];
  const old=B=>B.feel||(B.feel={});
  const same=t=>typeof t==="string"?t:"";
  const N=F.places.length,short=i=>F.name?F.name(i):F.places[i]&&F.places[i][0]||"",id=i=>i===0?"republic":"frontier"+i,index=s=>s==="republic"||s==="libertyville"?0:(/^frontier(\d+)$/.exec(same(s))||[])[1]|0||-1;
  const rec=i=>C.polity&&C.polity.get?C.polity.get(id(i)):null,sun=()=>C.dayCount?C.dayCount()|0:0;
  const STEPS={house:[0,6e4,26e4],base:[3e4,12e4,3e5]},KEEP=.03,HOLD=.8;
  const inIt=(what,s)=>what==="house"?[0,75e3,33e4][s-1]||0:s?STEPS.base[s-1]*1.25:0,KEY={house:"h",base:"b"};

  // ---------------------------------------------------------------- what is saved
  // (what each begins with at its base goes with the soldiers it has: town_bases.js)
  const B=i=>i&&F.baseStart&&isFinite(F.baseStart[i])?F.baseStart[i]:LAND[i].base;
  const fresh=()=>{const r={};for(let i=0;i<N;i++){const q=LAND[i];r[i]={h:[inIt("house",q.house),q.house],b:[inIt("base",B(i)),B(i)],over:null};}return{v:1,day:sun(),r,pact:[]};};
  let spare=null;
  const book=()=>{const w=C.cityWorldEnsure?C.cityWorldEnsure():null;if(!w)return spare||(spare=fresh());if(!w.realm||w.realm.v!==1)w.realm=fresh();return w.realm;},row=i=>book().r[i]||(book().r[i]=fresh().r[i]);
  const save=()=>{if(C.cityWorldCommit)try{C.cityWorldCommit();}catch(e){}};

  const pair=(a,b)=>a<b?a+"|"+b:b+"|"+a,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  // what they were before: the old stories, and else who sells what the other lacks, and how far apart they are
  const was={};
  function before(a,b){
    if(a===b)return 100;const k=pair(a,b);if(k in was)return was[k];const o=OLD.find(q=>pair(q[0],q[1])===k);if(o)return was[k]=o[2];
    const p=F.places[a],q=F.places[b],d=hyp(p[1]-q[1],p[2]-q[2]),G=F.GOODS||{};let s=(H(Math.min(a,b),Math.max(a,b),0x5ea)-.5)*22;
    for(const x in G)if(G[x].from===a||G[x].from===b)s+=1.6;let both=0;for(const x in G)if(G[x].from===a)for(const y in G)if(G[y].from===b)both++;s+=both?5:0;if(d<1300)s-=4;return was[k]=Math.round(clamp(-24,24,s));
  }
  /* WHO SITS THERE FOR THE ONE WHO TOOK IT: how much of what comes in goes to him, and what the town feels about it a day. When it
     has had enough (calm, 0..100) it rises, and he is out. */
  const GOV={old:{share:.45,mood:.5,n:"the old mayor"},soldier:{share:.6,mood:-1.2,n:"a soldier"},trader:{share:.8,mood:-2.6,n:"a trader"},doctor:{share:.35,mood:1.4,n:"the doctor"}};
  const R=F.realm={STEPS,LAND,GOV,book,row,onSize:[],calm:i=>{const q=row(i);return q.calm==null?55:q.calm;},stir(i,n){const q=row(i);q.calm=clamp(0,100,(q.calm==null?55:q.calm)+n);return q.calm;},governor:i=>GOV[row(i).gk]?row(i).gk:"soldier",id,index,short,N,
    name:i=>LAND[i]?C.countrySetup?.name(id(i))||F.state&&F.state.name(i)||LAND[i].n(short(i)):"",      // (state.js: another government, another name)
    // whose ground: the nearest town's, as far as its base lies out (Juniper's reaches to the White House and the Capitol)
    at(x,z){let b=-1,bd=1e9;for(let i=0;i<N;i++){const p=F.places[i],d=hyp(p[1]-x,p[2]-z)-(i?0:280);if(d<bd){bd=d;b=i;}}if(hyp(x+3160,z+2350)<420)return 0;return bd<640?b:-1;},
    // what polity.js begins a record with
    start:i=>({wealthLevel:LAND[i].w,treasury:Math.round((8e3+6e4*LAND[i].w)/500)*500}),
    money:i=>{const r=rec(i);return r?Math.round(num(r.treasury)):0;},
    pay(i,n){const r=rec(i);if(!r||!(n>=0)||num(r.treasury)<n)return false;r.treasury=num(r.treasury)-n;return true;},
    earn(i,n){const r=rec(i);if(r&&n>0)r.treasury=num(r.treasury)+n;},
    size:(i,what)=>row(i)[KEY[what]][1],
    put(i,what,n){const q=row(i)[KEY[what]];if(!q||!i&&what==="house")return 0;n=Math.min(Math.round(num(n)),Math.max(0,Math.floor(R.money(i))));if(!(n>0)||!R.pay(i,n))return 0;q[0]+=n;return n;},
    worn(i,what,share){const q=row(i)[KEY[what]];if(q&&share>0&&(i||what==="base"))q[0]=Math.round(q[0]*(1-Math.min(1,share)));if(q&&i&&what==="base"&&row(i).over!=null)q[0]=Math.max(q[0],STEPS.base[0]);},      // (whoever holds a country keeps a post there at least: his men sit in it, and without them it is free, town_wars.js)
    likes:(a,b)=>a===b?100:Math.round(clamp(-100,100,before(a,b)+num(old(book())[pair(a,b)])+(C.relations?num(C.relations.get(id(a),id(b))):0))),
    why:(a,b)=>{const o=OLD.find(q=>pair(q[0],q[1])===pair(a,b));return o?o[3]:"";},
    // (kept here: relations.js forgets a point every pace day, two and a half minutes. A war is there as well, while it is fought)
    sour(a,b,n){if(a===b)return 100;const f=old(book()),k=pair(a,b);f[k]=Math.round(clamp(-80,80,num(f[k])+n)*10)/10;if(!f[k])delete f[k];return R.likes(a,b);},
    allied:(a,b)=>a===b||book().pact.includes(pair(a,b)),
    ally(a,b,on){const P=book().pact,k=pair(a,b),n=P.indexOf(k);if(a===b||row(a).over!=null||row(b).over!=null)return false;if(on===false){if(n>=0)P.splice(n,1);}else if(n<0)P.push(k);return true;},
    // whom it obeys in the end (nobody rules over a ruled one)
    head:i=>{const o=row(i).over;return o==null?i:o;},
    holds:i=>{const L=[];for(let k=0;k<N;k++)if(row(k).over===i)L.push(k);return L;},
    ruler(i){
      const h=R.head(i),r=h!==i?rec(h):rec(i),s=r&&r.office&&r.office.holder;if(s==="player")return{name:"you",gender:C.player&&C.player.gender||"m",you:true,from:h};if(/^net:/.test(s||""))return{name:s.slice(4),gender:"m",you:false,net:true,from:h};
      if(h){const m=F.mayors&&F.mayors[h];return m?{name:m[0],gender:m[1],you:false,from:h}:{name:"somebody",gender:"m",you:false,from:h};}
      const o=s&&C.officials&&C.officials.identityOf?C.officials.identityOf(s):null;return{name:o&&o.name||"the President",gender:o&&o.gender||"m",you:false,from:0};
    },
    yours:i=>{const r=R.ruler(i);return!!r.you;},
    of(i){const q=row(i),L=[];for(let k=0;k<N;k++)if(k!==i&&R.allied(i,k))L.push(k);return{i,id:id(i),name:R.name(i),short:short(i),over:q.over,allies:L,house:q.h[1],base:q.b[1],put:{house:q.h[0],base:q.b[0]},temper:{arms:LAND[i].arms},wealth:LAND[i].w};},
    friends(i){const L=[];for(let k=0;k<N;k++)if(k!==i)L.push([k,R.likes(i,k)]);L.sort((a,b)=>b[1]-a[1]);return{best:L[0],worst:L[L.length-1]};},
    // it has lost. (Whoever it had taken itself is free again: nobody holds a country for somebody else.)
    conquer(by,i){
      by=R.head(by);if(by===i||!LAND[by]||!LAND[i]||!i)return false;const q=row(i),P=book().pact;for(const k of R.holds(i))R.free(k);for(let k=P.length-1;k>=0;k--)if(P[k].split("|").map(Number).includes(i))P.splice(k,1);
      const m=Math.round(R.money(i)*.6);if(m>0&&R.pay(i,m))R.earn(by,m);q.over=by;q.calm=55;q.gk="soldier";delete q.st;q.stDay=sun();R.worn(i,"base",.6);R.worn(i,"house",.25);flags();save();tell("taken",{by,i});return true;
    },
    free(i,why){const q=row(i);if(q.over==null)return false;const by=q.over;q.over=null;delete q.calm;delete q.gk;delete q.st;flags();save();tell("freed",{by,i,why:why||rose===i&&"rose"||""});return true;},
    on:[]};
  let rose=-1;const tell=(what,o)=>{for(const f of R.on)try{f(what,o);}catch(e){console.error("[realm]",e);}};

  // ---------------------------------------------------------------- one day
  const income=R.income=i=>{const r=rec(i);if(!r)return 0;return 100*Math.round((3e3+26e3*LAND[i].w)/100*clamp(0,3,num(r.taxRate)/.1)*(F.state?F.state.FORMS[F.state.form(i)].tax:1)*(.55+clamp(0,100,num(r.approval))/120));},keep=R.keep=i=>Math.round(KEEP*((i?row(i).h[0]:0)+(i?row(i).b[0]:0)));
  const want=(what,p)=>{let s=0;for(const n of STEPS[what])if(p>=n)s++;return s;};
  function grow(i,what){const q=row(i)[KEY[what]],up=want(what,q[0]),s=q[1],to=up>s?s+1:up<s&&q[0]<STEPS[what][s-1]*HOLD?s-1:s;if(to!==s){q[1]=to;for(const f of R.onSize)try{f(i,what,s,to);}catch(e){console.error("[realm]",e);}}}
  R.day=()=>{
    {const f=old(book());for(const k in f){f[k]=Math.round((f[k]-Math.sign(f[k])*Math.min(1.5,Math.abs(f[k])))*10)/10;if(!f[k])delete f[k];}}      // (time heals, slowly)
    const up=[];
    for(let i=1;i<N;i++){
      const q=row(i),n=income(i);if(q.over!=null){const v=F.state?F.state.hold(i):GOV[R.governor(i)];R.earn(i,n*(1-v.share));R.earn(q.over,n*v.share);if(R.stir(i,v.mood)<18&&H(i,sun(),0x9a7)<.45)up.push(i);}else R.earn(i,n);if(q.took)q.took=Math.max(0,q.took-.25);
      const k=keep(i);if(k&&!R.pay(i,k)){R.worn(i,"house",KEEP);R.worn(i,"base",KEEP);}
      // whoever rules here puts what is left into the walls. (Where he rules himself he does that, or does not.)
      if(!R.yours(i)){const left=R.money(i)-n*3;if(left>0){const x=Math.round(left*.4/500)*500,b=q.over!=null?0:LAND[i].arms;R.put(i,"base",Math.round(x*b));R.put(i,"house",Math.round(x*(1-b)*(q.over!=null?.3:1)));}}
      grow(i,"house");grow(i,"base");
    }
    if(F.walls)F.walls.day();if(F.state)F.state.day();
    // (the soldiers in its base are the army's to count: town_wars.js)
    for(const i of up){rose=i;if(!(C.smallWar&&C.smallWar.free&&C.smallWar.free(i))&&row(i).over!=null)R.free(i,"rose");rose=-1;}
  };

  // ---------------------------------------------------------------- the cloth
  // (a puppet flies its own; another government another one)
  function flags(){const B=C.flags;if(!B||!B.setOver)return;for(let i=1;i<N;i++){const q=row(i),o=q.over;B.setOver(id(i),o==null||q.st==="puppet"?null:id(o));if(F.state&&B.setRegime)B.setRegime(id(i),F.state.regime(i),true);if(B.NATIONS&&B.NATIONS[id(i)])B.NATIONS[id(i)].name=R.name(i);}}
  R.flags=flags;
  (function(){const B=C.flags;if(!B||!B.NATIONS)return;for(let i=1;i<N;i++)B.NATIONS[id(i)]=Object.assign({name:R.name(i)},LAND[i].flag);if(B.NATIONS.republic)B.NATIONS.republic.name=R.name(0);
    /* the signs the other flags had no use for. s: how large, from edge to edge */
    const P=(q,L,f)=>{q.beginPath();L.forEach((p,k)=>k?q.lineTo(p[0],p[1]):q.moveTo(p[0],p[1]));q.closePath();if(f){q.fillStyle=f;q.fill();}},disc=(q,x,y,r,f)=>{q.beginPath();q.arc(x,y,r,0,Math.PI*2);q.fillStyle=f;q.fill();},turn=(L,x,y,a,k)=>L.map(([u,v])=>[x+(u*Math.cos(a)-v*Math.sin(a))*k,y+(u*Math.sin(a)+v*Math.cos(a))*k]),bar=(q,x0,y0,x1,y1,w,f)=>{const d=hyp(x1-x0,y1-y0)||1,u=-(y1-y0)/d*w/2,v=(x1-x0)/d*w/2;P(q,[[x0+u,y0+v],[x1+u,y1+v],[x1-u,y1-v],[x0-u,y0-v]],f);},ring=(q,x,y,r,w,f,a,b)=>{const n=40,A=a==null?0:a,B=b==null?Math.PI*2:b;for(let i=0;i<n;i++){const t0=A+(B-A)*i/n,t1=A+(B-A)*(i+1.15)/n;P(q,[[x+Math.cos(t0)*(r+w/2),y+Math.sin(t0)*(r+w/2)],[x+Math.cos(t1)*(r+w/2),y+Math.sin(t1)*(r+w/2)],[x+Math.cos(t1)*(r-w/2),y+Math.sin(t1)*(r-w/2)],[x+Math.cos(t0)*(r-w/2),y+Math.sin(t0)*(r-w/2)]],f);}};
    const S=C.flagSigns=C.flagSigns||{};
    S.salt=(q,e,x,y,s)=>{for(const [u,v,k] of [[-.27,.1,.62],[.27,.1,.62],[0,-.12,1]])P(q,[[0,-.46],[.2,-.1],[.2,.2],[0,.46],[-.2,.2],[-.2,-.1]].map(p=>[x+(u+p[0]*k)*s,y+(v+p[1]*k)*s]),e.color);};
    S.anchor=(q,e,x,y,s)=>{const f=e.color;ring(q,x,y-s*.37,s*.075,s*.05,f);bar(q,x,y-s*.3,x,y+s*.42,s*.085,f);bar(q,x-s*.2,y-s*.18,x+s*.2,y-s*.18,s*.075,f);ring(q,x,y+s*.06,s*.36,s*.085,f,.12,Math.PI-.12);for(const k of [-1,1])P(q,[[x+k*s*.49,y+s*.0],[x+k*s*.44,y+s*.24],[x+k*s*.24,y+s*.1]],f);};
    S.lantern=(q,e,x,y,s)=>{const f=e.color;ring(q,x,y-s*.36,s*.1,s*.04,f);P(q,[[x-s*.2,y-s*.18],[x,y-s*.32],[x+s*.2,y-s*.18]],f);bar(q,x-s*.24,y+s*.36,x+s*.24,y+s*.36,s*.1,f);for(const k of [-1,1])bar(q,x+k*s*.18,y-s*.18,x+k*s*.18,y+s*.34,s*.05,f);P(q,[[0,-.12],[.09,.08],[.07,.2],[0,.26],[-.07,.2],[-.09,.08]].map(p=>[x+p[0]*s,y+p[1]*s]),"#d39a1c");};
    S.drop=(q,e,x,y,s)=>{const L=[];for(let i=0;i<=28;i++){const a=-Math.PI/2+.62+(Math.PI*2-1.24)*i/28;L.push([x+Math.cos(a)*s*.29,y+s*.15+Math.sin(a)*s*.29]);}P(q,[[x,y-s*.48],...L],e.color);};
    S.picks=(q,e,x,y,s)=>{for(const k of [-1,1]){const T=L=>turn(L,x,y,k*.72,s);P(q,T([[-.032,-.36],[.032,-.36],[.04,.48],[-.04,.48]]),e.color);P(q,T([[-.36,-.2],[-.2,-.35],[0,-.41],[.2,-.35],[.36,-.2],[.2,-.27],[0,-.31],[-.2,-.27]]),e.color);}};
    S.axes=(q,e,x,y,s)=>{for(const k of [-1,1]){const T=L=>turn(L.map(p=>[p[0]*k,p[1]]),x,y,k*.66,s);P(q,T([[-.03,-.42],[.03,-.42],[.038,.48],[-.038,.48]]),e.color);P(q,T([[.03,-.38],[.17,-.45],[.24,-.3],[.17,-.13],[.03,-.22]]),e.color);}};
    S.flower=(q,e,x,y,s)=>{for(const [n,r,w,f,o] of [[12,.47,.12,e.color,0],[10,.31,.1,c.gold,.3]])for(let i=0;i<n;i++){const a=o+i*Math.PI*2/n;P(q,turn([[0,-.04],[w*.8,-r*.55],[w*.6,-r*.9],[0,-r],[-w*.6,-r*.9],[-w*.8,-r*.55]],x,y,a,s),f);}disc(q,x,y,s*.1,c.brick);};
    S.wheel=(q,e,x,y,s)=>{ring(q,x,y,s*.27,s*.075,e.color);disc(q,x,y,s*.08,e.color);for(let i=0;i<8;i++){const a=i*Math.PI/4;bar(q,x+Math.cos(a)*s*.04,y+Math.sin(a)*s*.04,x+Math.cos(a)*s*.47,y+Math.sin(a)*s*.47,s*.055,e.color);}};
    S.apple=(q,e,x,y,s)=>{for(const k of [-1,1])disc(q,x+k*s*.12,y+s*.07,s*.24,e.color);P(q,[[x-s*.3,y+s*.17],[x+s*.3,y+s*.17],[x+s*.12,y+s*.39],[x-s*.12,y+s*.39]],e.color);bar(q,x,y-s*.12,x+s*.05,y-s*.38,s*.05,"#5b3a22");P(q,[[x+s*.05,y-s*.25],[x+s*.17,y-s*.4],[x+s*.35,y-s*.38],[x+s*.22,y-s*.24]],"#1d6b3a");};
    S.gate=(q,e,x,y,s)=>{const f=e.color;for(const k of [-1,1]){bar(q,x+k*s*.27,y-s*.3,x+k*s*.27,y+s*.42,s*.2,f);for(const j of [-1,0,1])bar(q,x+k*s*.27+j*s*.075,y-s*.42,x+k*s*.27+j*s*.075,y-s*.28,s*.05,f);}bar(q,x-s*.2,y-s*.12,x+s*.2,y-s*.12,s*.13,f);ring(q,x,y+s*.13,s*.17,s*.1,f,Math.PI,Math.PI*2);for(let i=0;i<3;i++)bar(q,x-s*.36,y+s*(.47+i*.0),x+s*.36,y+s*.47,s*.05,f);};
  })();

  // ---------------------------------------------------------------- the clock
  let WAS=null,acc=0;
  if(C.onUpdate)C.onUpdate(48.31,dt=>{
    if(g.mode&&g.mode!=="city")return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;spare=null;flags();}if(C.worldIsMine&&!C.worldIsMine())return;
    if((acc+=dt||0)<2)return;acc=0;if(!C.polity||g.state&&g.state!=="playing")return;const B=book(),d=sun();if(B.day==null||B.day>d){B.day=d;return;}
    let n=Math.min(5,d-B.day);if(!n)return;while(n-->0)R.day();B.day=d;save();
  });
})(window.CBZ);
