/* A RULER HAS BEEN KILLED, and a country is without one till the morning.

   Whoever stood before that house one day and lay there the next was a line in a list: his name stayed in the book, nobody took
   his place, and nobody said a word. Now

     THE SAME MINUTE   the news has it, and the flag before the house comes down half way, for three days
     HIS SOLDIERS      two, four or six of them stand there, as big as the house is (realm.js size), in the cloth of their country.
                       Whoever draws blood from him has them against him. Dead, they are not replaced that day
     AT THE GATE       by day, for those three days, three or four people stand there, there are flowers on the ground, and they
                       talk about him. Whoever was seen doing it is known to them
     IN THE MORNING    somebody else sits there (taken.js puts him before the door). If his country is at war he may want peace
     WHO PAID          comes out, or does not, a day or two later: worse if the police saw it done. A ruler who paid has a country
                       against him, and it may march. Paid by nobody, they say it was whom they liked least anyway
     UNDER ANOTHER FLAG   it is the governor, and the town is nearer to rising

     F.rulerDead   { bid(i, a, who): somebody pays for him (city/wants.js), warn(i): he has heard of it, and his soldiers know the face, slain(i) -> { day, old: [name, gender], you, seen, paid, who, out } | null,
                     beaten(i) -> { by, day } | null: a war it has lost of late, men(i): how many soldiers stand there, state() }
   Kept with the country: cityWorld.realm r[i].slain, .bid, .beat
   LOAD: after realm.js, seats.js, taken.js, moves.js                                                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.seats||!F.taken)return;
  const g=C.game||{},hyp=Math.hypot,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,short=Q.short;
  const row=i=>{const w=C.cityWorldEnsure?C.cityWorldEnsure():null;return w&&w.realm&&w.realm.r[i]||null;},save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));};
  const MOURN=3,gone=p=>!p||p.dead||(C.cityPeds&&!C.cityPeds.includes(p)&&!p._dormant),unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:(q.y||0)+1,z:q.z}),far=q=>{const p=C.player&&C.player.pos;return p?hyp(p.x-q.x,p.z-q.z):1e9;};
  const slain=i=>{const r=row(i);return r&&r.slain||null;},mourns=i=>{const s=slain(i);return!!s&&day()-s.day<MOURN;};

  // (every flag of that country, wherever one hangs: city/flags.js)
  const half=(i,on)=>{if(C.flags&&C.flags.half)C.flags.half(Q.id(i),on);};

  // ---------------------------------------------------------------- the minute it happens
  function killed(i,m,where){
    const r=row(i);if(!r||!F.mayors)return;const old=(F.mayors[i]||[m.name,m.gender||"m"]).slice(),you=!!m._byYou,B=r.bid;
    r.slain={day:day(),old,you:you?1:0,seen:you&&(g.wanted|0)>0?1:0,face:C.mourning?C.mourning.face(m):null,paid:B?B.a:-1,who:B&&B.who||"",out:null};r.bid=null;r.slain.next=day()+1;
    const cause=m._presCause||m._deathCause||"";
    const how=where?"killed "+where:/nuclear|nuke/.test(cause)?"killed in nuclear blast":/explosion|bomb|blast|airstrike/.test(cause)?"killed in blast":/shot|bullet|gunfire/.test(cause)?"shot dead":"dead";
    wire(short(i)+(r.over!=null?" governor ":" ruler ")+old[0]+" "+how+".");half(i,true);if(r.over!=null)Q.stir(i,-22);
    const s=slain(i);if(!you)s.seen=0;s.tell=day()+1+(H(i,day(),0x51a)<.5?1:0);news();save();
  }
  // somebody else, in the morning
  function follows(i){
    const r=row(i),s=r&&r.slain,t=F.towns&&F.towns[i];if(!s||s.next==null||day()<s.next||hour()<7.5||C.takeover&&C.takeover.held(i))return;s.next=null;next(i);
    // a new one did not begin that war
    const M=F.moves,foe=M?M.foe(i):-1;if(foe>=0&&!Q.yours(i)&&H(i,day(),0x51d)<.55&&M.may("peace",i,foe)==="")M.act("peace",i,foe,H(foe,day(),0x51e)<.7);save();
  }
  // (also when he was only taken away: city/insiders.js)
  function next(i){
    const r=row(i),t=F.towns&&F.towns[i],f=H(i,day(),0x51b)<.42?"f":"m",rng=C.seedStream?C.seedStream("after:"+i+":"+day()):()=>H(i,day(),0x51c),name=C.cityMintName?safe(()=>C.cityMintName(rng,f),"")||"Sam Holt":"Sam Holt";
    r.gov=[name,f];F.mayors[i]=r.gov;if(t&&t.mayor)t.mayor._stale=true;if(r.over==null&&C.officials&&C.officials.reseat&&!Q.yours(i))safe(()=>C.officials.reseat(F.townId(i)));wire(name+(r.over!=null?" is the new governor of ":" rules ")+short(i)+(r.over!=null?".":" now."));save();
  }
  // who paid for it, and what comes of that
  function comesOut(i){
    const s=slain(i);if(!s||s.tell==null||day()<s.tell||hour()<8.5)return;s.tell=null;const M=F.moves,h=H(i*3+1,s.day,0x51f),march=(a,p)=>{if(!M||Q.yours(i)||row(i).over!=null||H(i,a+s.day,0x520)>p||M.may("war",i,a)!=="")return;M.act("war",i,a,true);};
    if(s.paid>=0&&h<(s.seen?.8:.45)){
      s.out=s.paid;Q.sour(i,s.paid,-60);wire("Investigators say "+s.who+", the leader of "+short(s.paid)+", paid to have "+s.old[0]+" killed.");march(s.paid,.65);if(s.you&&C.cityMissed&&C.cityMissed.accuse)safe(()=>C.cityMissed.accuse("murder",C.player.pos));
    }else if(s.who&&s.paid<0&&h<(s.seen?.6:.3)){s.out=-2;wire("Police have arrested "+s.who+" for the murder of "+s.old[0]+".");if(s.you&&C.cityMissed&&C.cityMissed.accuse)safe(()=>C.cityMissed.accuse("murder",C.player.pos));}
    else if(row(i).over==null){const w=Q.friends(i).worst;if(w&&w[1]<=-30&&w[0]!==s.paid){Q.sour(i,w[0],-25);wire(short(i)+" is blaming "+short(w[0])+" for the assassination.");march(w[0],.3);}}
    news();save();
  }
  // what one hears of it (locals.js tells each line twice)
  let SAYS=[];
  function news(){
    const N=F.localNews;if(!N)return;for(const q of SAYS){const k=N.indexOf(q);if(k>=0)N.splice(k,1);}SAYS=[];
    for(let i=1;i<Q.N;i++){const s=slain(i);if(!s||day()>s.day+7)continue;const on=()=>day()<=s.day+7;SAYS.push(["slain"+s.day+"_"+i,i,on,"They shot "+s.old[0]+" right outside the house. I still can't believe it."]);if(s.out!=null&&s.out>=0)SAYS.push(["paid"+s.day+"_"+i,s.out,on,"People are saying our own government paid to have "+s.old[0]+" killed."]);}
    N.push(...SAYS);
  }

  /* ---------------------------------------------------------------- his soldiers. Two at the gate; two more at the porch when it is a proper
     house, and two on the lawn when it is a great one. (Under another flag taken.js has two of theirs at the gate, and these are gone) */
  const POSTS=[[3.6,21.5],[-3.6,21.5],[2.7,5.2],[-2.7,5.2],[9.5,13],[-9.5,13]],G={i:-1,men:[],him:null,hp:0,out:[],wait:0};
  const offstage=q=>F.offstage(q),K=()=>C.cityFirstKit;
  const count=i=>i>0&&i<Q.N&&row(i)&&row(i).over==null?[2,2,4,6][Q.size(i,"house")]||2:0,at=(i,x,z)=>{const s=F.seats[i],c=Math.round(Math.cos(s.ry)),n=Math.round(Math.sin(s.ry)),q={x:s.x+x*c+z*n,z:s.z-x*n+z*c,face:s.ry};q.y=F.height?Math.max(0,F.height(q.x,q.z)):0;return q;};
  const off=p=>{if(gone(p))return;if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"off"));if(C.cityUnpostNpc)C.cityUnpostNpc(p);};
  const onto=(p,who)=>{if(gone(p)||p.rage||p.ko>0)return;if(p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(p,"fight"));p.controlled=false;p.staffPost=null;p.rage=who;p.state="fight";p.pause=0;p.alarmed=Math.max(p.alarmed||0,9);};
  function ring(){
    if(G.i>=0){
      const s=F.seats[G.i],r=row(G.i),d=far(s);
      if(r&&r.bid&&r.bid.knows&&d<60&&!C.player.dead){const P=C.player.pos,q=G.men.filter(p=>!gone(p)&&!p.rage&&hyp(p.pos.x-P.x,p.pos.z-P.z)<24&&!(C.wallBetween&&C.wallBetween(p.pos.x,p.pos.z,P.x,P.z,(p.pos.y||0)+1.4)))[0];if(q){if(F.speak)F.speak(q,"That's him. That's the one!",2.4);const me=C.city&&C.city.playerActor;for(const p of G.men)onto(p,me);}}G.men=G.men.filter(p=>!gone(p));if(!r||r.over!=null||d>300){for(const p of G.men)if(d>300||unseen(p.pos))off(p);if(d>300||!G.men.length){G.i=-1;G.men=[];G.him=null;}return;}
      if(!G.men.length){if(G.out.length)return;r.bare=day();G.i=-1;G.him=null;return;}
      // blood is drawn from him: they know by whom
      const t=F.towns&&F.towns[G.i],m=t&&t.mayor;if(!m)return;if(G.him!==m){G.him=m;G.hp=m.hp==null?100:m.hp;}const hp=m.dead?-1:m.hp==null?100:m.hp;if(hp<G.hp-.5&&hyp(m.pos.x-s.x,m.pos.z-s.z)<90){const by=m._pHitT!=null&&(C.now||0)-m._pHitT<9000||m._byYou?C.city&&C.city.playerActor:m.rage&&m.rage.pos?m.rage:null;if(by)for(const p of G.men)onto(p,by);}G.hp=hp;return;
    }
    if(F.taken.now)return;for(let i=1;i<Q.N;i++){
      const s=F.seats[i],r=s&&row(i),n=s?count(i):0;if(!n||r.bare===day()||far(s)>240)continue;const q=POSTS.slice(0,n).map(p=>at(i,p[0],p[1]));let from=null;
      if(q.some(p=>!offstage(p)||far(p)<14)){
        // he looks at the gate: then they come out of the house, one after the other
        const w=s.lot&&s.built&&K()?safe(()=>K().doorway(s.lot),null):null;if(!w||(G.wait+=1)<3||far(w.inside)<9)return;from={x:w.inside.x,z:w.inside.z,y:K().floor(w.inside.x,w.inside.z)};if(!unseen(from))return;G.via=w.out;}
      G.wait=0;G.men=[];G.out=[];q.forEach((p,k)=>{G.out.push({q:p,t:from?k*2.2:0,from});});G.i=i;G.him=null;return;
    }
  }
  const stands=(m,p)=>{m.controlled=false;if(C.cityPostStand)safe(()=>C.cityPostStand(m,{x:p.x,z:p.z,face:p.face,kind:"watch",relaxed:true,minStars:9,leash:60,radius:.5,tag:"ruler"}));};
  // (four times a second: through the door, to the post)
  function walk(d){
    for(let k=G.out.length-1;k>=0;k--){const o=G.out[k];if(G.i<0){if(o.m)off(o.m);G.out.splice(k,1);continue;}if((o.t-=d)>0)continue;
      // (nobody looks at the gate: he stands there as soon as he is made. If somebody looks by then, they come out of the house after all)
      if(!o.from&&(!offstage(o.q)||far(o.q)<14)){if(!G.men.length){G.i=-1;G.out=[];return;}continue;}
      if(!o.m){const H_=o.H||(o.H={});o.m=F.soldier(G.i,o.from||o.q,{pieces:true},H_);if(!o.m){if(!H_.J)G.out.splice(k,1);continue;}G.men.push(o.m);if(!o.from){stands(o.m,o.q);G.out.splice(k,1);continue;}o.m._via={x:G.via.x,z:G.via.z,t:0};}
      if(gone(o.m)||o.m.rage){G.out.splice(k,1);continue;}if(o.t<-40||!K().going(o.m,o.q,d)){stands(o.m,o.q);G.out.splice(k,1);}}
  }

  /* ---------------------------------------------------------------- WHO COMES WITH FLOWERS, by day, while his flag is down (city/mourning.js) */
  function lines(i){
    const s=slain(i),o=s.old,r=C.polity&&safe(()=>C.polity.get(F.townId(i)),null),liked=!r||r.approval==null||r.approval>=42,first=o[0].split(" ")[0];
    const L=liked?["I met him once. He was nice.","He used to stand right there every morning.",first+" helped me get my papers.","I don't know how to explain it to my kids.","I hope they catch whoever did it."]:["I didn't vote for him, but nobody deserves that.","I couldn't stand the guy. I'm just worried about who's next.","My wife cried all night.","I hope they catch whoever did it."];if(s.out!=null&&s.out>=0)L.push("It was "+short(s.out)+". Everybody knows.");return L;
  }
  // (the first of them come in the afternoon of the day itself)
  if(C.mourning)C.mourning.add(()=>{const L=[];for(let i=1;i<Q.N;i++){const k=F.seats[i],s=mourns(i)&&slain(i);if(!k||!s||s.day>=day()&&hour()<=12)continue;L.push({key:"town"+i,day:s.day,x:k.x+Math.round(Math.sin(k.ry))*23,z:k.z+Math.round(Math.cos(k.ry))*23,ry:k.ry,beds:[[3.7,6.7,.1,1.5],[-6.1,-3.7,.1,1.4]],places:[[4.3,2.6],[5.3,2.3,1],[6.3,2.7],[-4.9,2.5]].slice(0,3+(H(i,s.day,0x535)<.5?1:0)),who:s.old,face:s.face||null,you:s.you,seen:s.seen,lines:()=>lines(i)});}return L;});

  // ---------------------------------------------------------------- the step, once a second
  const AT={};
  function wars(){const P=C.polwar;if(!P||!P.activeWarFor)return;for(let i=1;i<Q.N;i++){const w=P.activeWarFor(Q.id(i));if(w){AT[i]=w;continue;}const o=AT[i];if(!o)continue;AT[i]=null;const r=row(i);if(r&&o.ended&&o.loser===Q.id(i)){r.beat={by:Q.index(o.winner),day:day()};save();}}}
  let acc=0,quick=0,WAS=null;
  if(C.onUpdate)C.onUpdate(48.35,dt=>{
    if(g.mode!=="city"||g.state&&g.state!=="playing"||!C.player||!C.player.pos)return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;G.i=-1;G.men=[];G.out=[];G.him=null;for(const k in AT)delete AT[k];news();for(let i=1;i<Q.N;i++)half(i,mourns(i));}
    if(!w||C.worldIsMine&&!C.worldIsMine())return;if((quick+=dt||0)>=.25){const d=quick;quick=0;if(G.out.length&&K())walk(d);}if((acc+=dt||0)<1)return;acc=0;ring();wars();
    for(const t of F.towns||[]){const i=t.id,m=t.mayor;if(!i||!row(i))continue;if(m&&m.dead&&!m._slain){m._slain=true;if(F.mayors&&F.mayors[i]&&m.name===F.mayors[i][0]&&!(F.taken.now&&F.taken.now.i===i)&&!(Q.yours(i)&&row(i).over==null))killed(i,m);}
      if(row(i).slain){follows(i);comesOut(i);half(i,mourns(i));}}
  });
  F.rulerDead={fall(i,where,m){const s=slain(i);if(!i||!row(i)||s&&s.day===day()||Q.yours(i)&&row(i).over==null)return;const o=F.mayors&&F.mayors[i]||["Somebody","m"],t=F.towns&&F.towns.find(t=>t.id===i);killed(i,m||{name:o[0],gender:o[1]},where);if(t&&t.mayor)t.mayor._stale=true;},slain,mourns,next,men:count,guards:i=>G.i===i?G.men.filter(p=>!gone(p)):[],beaten:i=>{const r=row(i),b=r&&r.beat;return b&&day()-b.day<=10&&b.by>=0?b:null;},bid(i,a,who){const r=row(i);if(!r)return;r.bid={a:a==null?-1:a,who:who||"",day:day()};save();},warn(i){const r=row(i);if(r&&r.bid){r.bid.knows=1;save();}},state:()=>({at:G.i,men:G.men.length,flowers:C.mourning?C.mourning.state().flowers:0,mourn:C.mourning?C.mourning.state().people:0})};
})(window.CBZ);
