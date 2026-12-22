/* Nell's fifth. The third day.

   Somebody has been in GATE NEWS: from now on a fifth of the drawer goes south. She has said no. And at one
   o'clock Marek Holub has work for whoever brought the van, and it is an envelope with her name on it.

     he brings it        "Renner's envelope", one button at her counter. Two hundred and fifty from Holub, the gate
                         stays open. She sells him coffee at twice the price, and the street has seen it.
     he says "Not her"   there is no more work for him in the south for a while, and two men go up that night.
     he pays for her     three hundred a week, out of his own pocket. She finds out.
     he says nothing     the night after, the two men.
     the two men         come on foot out of a dark street, after a quarter to eleven. If he stands before the
                         window they ask him to go home. He may pay them, or show them a gun (and they know his
                         face now), or say no; then it is fists, two against one. If he is not there, or lies
                         on the pavement, they put her window in.
   What he did is what she says next, what the street says, and what the window looks like. Nobody says whether
   it was right. Kept with the first hour: F.first.fifth

     F.fifthStep(Q, d, n)  what the days do by themselves (n: the hour, 24 to 30 after midnight): a pure step
     F.fifthWants()        her shop, when Holub's next envelope is hers (renner_work.js asks)
     F.fifthJob()          he has the job
     F.fifthNight          the scene: {phase, men, car} (a page script and the test read it)               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first)return;
  const D=F.first,N=F.nell,g=C.game||{},RIVER=14,WEEK=300,FROM=22.75,TILL=26.5,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const Y=()=>F.renner||{},shop=()=>{const T=F.towns&&F.towns[RIVER];return T&&T.shops&&T.shops.find(l=>l.building&&l.building.name==="GATE NEWS & TOBACCO");},open=Q=>!!Q&&/told|job|no/.test(Q.s);
  F.fifthStep=(Q,d,n)=>{
    if(!Q)return null;
    // the week he paid for is over, and nobody has been with the next one
    if(Q.s==="mine"&&d>Q.next){Q.s="told";Q.night=d;Q.again=true;return"due";}
    if(open(Q)&&Q.night!=null&&(d>Q.night||d===Q.night&&n>=TILL)){Q.s="broken";Q.broke=Q.night;Q.night=null;return"broken";}
    return null;
  };
  F.fifthWants=()=>D.nell==="friend"&&(!D.fifth||D.fifth.s==="told")?shop()||null:null;
  F.fifthJob=()=>{const Q=D.fifth||(D.fifth={told:null});Q.s="job";Q.had=true;Q.night=day()+1;save();};
  const mine=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true);
  // what he has done with the job, for Holub's books
  const over=(cold)=>{const R=Y().D;if(!R)return;if(R.work&&R.work.fifth)R.work=null;if(cold){R.trust=0;R.cold=day()+4;if(Y().life)Y().life.pass=null;}};
  const paid=()=>{const Q=D.fifth;Q.s="mine";Q.next=day()+7;Q.night=null;Q.asked=false;if(Y().D)Y().D.cash=(Y().D.cash||0)+WEEK;save();};
  // whoever has been shown what a window costs pays: her fifth goes to the cove with the others (renner_take.js collects)
  F.fifthPays=()=>D.fifth&&/^(broken|took)$/.test(D.fifth.s)&&!D.fifth.free?shop()||null:null;

  // ---------------------------------------------------------------- what they say
  /* The first time he is at her counter after that. [who he was to her, what she says, how it is with them now] */
  const word=Q=>{
    // he is in a cell, or dead: nobody comes for it any more
    if(Q.free)return D.nell==="sold"?["They say he was in his dressing gown when they came. ... Six dollars, then.","sold"]:["Nobody has come for it this week. I put it in the tin all the same. ... Habit.",D.nell];
    if(Q.s==="took")return["It is four dollars for a coffee. For you it is eight.","sold"];
    if(Q.s==="stood")return[Q.gun?"They ran. I saw what you had in your hand. ... Thank you. Put it away in here.":"I had the lamp out and the broom in my hand, and I saw all of it. ... The coffee is yours. As long as I have any.","friend"];
    if(Q.s==="mine")return["Nobody came. ... What did you give them? No. Do not tell me. I should have to thank you.","friend"];
    if(Q.s==="broken")return Q.fell?["You stood there. I saw how they left you. ... It is only glass. Drink something hot.","friend"]:Q.warned?["You said they would come, and they came. ... You were not here. No. Why should you.","friend"]:Q.had&&!Q.no?["They came in the night. You knew. You had it in your pocket, all day long, and said good morning.","cold"]:Q.no?["Two of them. Polite. ... So somebody said no to them. They told me as if it were my doing.","friend"]:["They came in the night. Two of them, polite. ... It is only glass.","friend"];
    return null;
  };
  const TELL=["Somebody was in here last night. ... From now on a fifth of it goes south.","I said no. I have said no to better men.","You were down there this week. Do you know them?"];
  let t0=0,step=0;
  function nell(dt){
    const Q=D.fifth,k=N.keep,p=C.player.pos;if(!k||k.dead||k._gone||k.rage||!k.pos||C.player.driving||hyp(k.pos.x-p.x,k.pos.z-p.z)>5){t0=0;return;}
    if(D.back||(t0+=dt)<(step?5.2:3.5))return;
    // she tells him, once
    const R=Y().D;if((!Q||Q.told==null&&open(Q))&&D.nell==="friend"&&R&&(R.done||0)>=1&&(R.last==null||R.last<day())){t0=0;if(!Q)D.fifth={told:null,s:"told",night:null};say(k,TELL[step],step===2?6:4.8);if(++step>2){step=0;const q=D.fifth;q.told=day();q.ask=true;if(q.night==null)q.night=day()+2;save();}return;}
    if(!Q||Q.said===Q.s||Q.s==="took"&&Q.day===day())return;const w=word(Q);if(!w)return;Q.said=Q.s;Q.ask=false;D.nell=w[1];t0=0;save();say(k,w[0],6.5);
  }
  // twice the price, or half of it: every coffee he buys there (city/shops.js priceAt reads a deal struck with the keeper)
  function price(){const Q=D.fifth,l=shop(),v=l&&l.building.vendor;if(!Q||!v)return;const c=D.nell==="sold"?(Q.free?-.5:-1):Q.s==="stood"?.5:null;if(c!=null)v._haggle={cut:c,t:(C.now||0)/1000};}

  // ---------------------------------------------------------------- her window
  // two bays of it, on one side of the door: the panes themselves, and the opening they fill (t: along the front, from the door)
  const front=l=>{const b=l&&l.building,d=b&&F.doorIn(b);if(!d)return[];if(b._fifthFront&&b._fifthFront.length)return b._fifthFront;
    const L=(b.windows&&b.windows.length?b.windows:C.cityGlassRecs||[]).filter(q=>{const x=q.x-d.x,z=q.z-d.z,t=-x*d.nz+z*d.nx;return q.y<3&&q.hh>.1&&Math.abs(x*d.nx+z*d.nz)<.8&&t>1.2&&t<9;}).map(q=>({q,t:-(q.x-d.x)*d.nz+(q.z-d.z)*d.nx})).sort((a,c)=>a.t-c.t),bays=[...new Set(L.map(o=>o.t.toFixed(1)))].slice(0,2);return b._fifthFront=L.filter(o=>bays.includes(o.t.toFixed(1))).map(o=>o.q);};
  const hole=l=>{const L=front(l),d=l&&l.building&&F.doorIn(l.building);if(!L.length)return null;let t0=99,t1=-99,y0=99,y1=-99;for(const q of L){const t=-(q.x-d.x)*d.nz+(q.z-d.z)*d.nx,w=Math.max(q.hw,q.hd);t0=Math.min(t0,t-w);t1=Math.max(t1,t+w);y0=Math.min(y0,q.y-q.hh);y1=Math.max(y1,q.y+q.hh);}const n=(L[0].x-d.x)*d.nx+(L[0].z-d.z)*d.nz,at=(t,o)=>({x:d.x-d.nz*t+d.nx*(n+(o||0)),z:d.z+d.nx*t+d.nz*(n+(o||0))});return{t0,t1,y0,y1,at,mid:at((t0+t1)/2)};};
  F.fifthPanes=()=>front(shop());
  let boards=null;
  // a new life: nobody has been to see her (first_hour.js)
  F.fifthAnew=()=>{for(const m of S.men)if(m&&!m.dead&&C.cityUnpostNpc)C.cityUnpostNpc(m);Object.assign(S,{phase:"",t:0,men:[],fight:false,beat:false,done:-1,wait:0});step=0;t0=0;const l=shop();if(l&&l.building&&F.doorIn(l.building))window_(l,false);};
  function smash(l,loud){const L=front(l),d=F.doorIn(l.building);let n=0;for(const q of L)if(C.cityBreakPane&&C.cityBreakPane(q,{x:q.x,y:Math.min(q.y,1.5),z:q.z,dx:d.nx,dz:d.nz,power:loud?1.3:.6}))n++;if(loud&&L[0]&&C.sfxAt)C.sfxAt("glass",L[0].x,L[0].z,{});if(L.length)l.building._fifthBroken=true;return n;}
  function mend(l){for(const q of front(l))if(q.shattered){q.shattered=false;q.cracked=false;if(C.cityPaneHoleDrop)C.cityPaneHoleDrop(q);if(q.mesh)q.mesh.visible=true;else if(C._paneShow)C._paneShow(q,true);if(q.col){if(C.colliderAdd)C.colliderAdd(q.col);else C.colliders.push(q.col);}}l.building._fifthBroken=false;}
  /* the hole on the morning after, with the glass on the pavement; boards from noon; on the fourth day a pane again */
  function window_(l,on){
    const T=window.THREE,A=C.city&&C.city.arena,b=l.building;if(!T||!A)return;
    if(on&&!b._fifthBroken&&front(l).length)smash(l,false);
    const age=on?(day()-D.fifth.broke)*24+late()-30:0,want=!on?0:age<6?1:2;
    if(boards&&(boards.b!==b||boards.k!==want)){if(boards.g.parent)boards.g.parent.remove(boards.g);boards.g.traverse(o=>{if(o.geometry)o.geometry.dispose();});boards=null;}
    if(!on){if(b._fifthBroken)mend(l);return;}if(boards||!b._fifthBroken)return;
    const G=new T.Group(),d=F.doorIn(b),wood=new T.MeshLambertMaterial({color:0x8a6b45}),ice=new T.MeshLambertMaterial({color:0xbfd4d8,transparent:true,opacity:.75}),H=(i,k)=>C.hash01?C.hash01(d.x+i*3.1,d.z-i*1.7,k):.5;
    const q=hole(l),w=q.t1-q.t0,ry=Math.atan2(d.nx,d.nz)+0;
    if(want===2)for(let i=0,n=Math.max(3,Math.round((q.y1-q.y0)/.33));i<n;i++){const m=new T.Mesh(new T.BoxGeometry(w+.3,.27,.035),wood),c=q.at((q.t0+q.t1)/2+(H(i,6)-.5)*.12,-.09);m.position.set(c.x,q.y0+(i+.5)*(q.y1-q.y0)/n,c.z);m.rotation.set(0,ry,(H(i,7)-.5)*.035);m.castShadow=true;G.add(m);}
    else for(let i=0;i<34;i++){const m=new T.Mesh(new T.CircleGeometry(.04+.12*H(i,11),3),ice),c=q.at(q.t0+w*H(i,12),-(.2+1.5*H(i,13)*H(i,15)));m.rotation.set(-Math.PI/2,0,H(i,14)*6);m.position.set(c.x,(F.height?F.height(c.x,c.z):0)+.06,c.z);G.add(m);}
    G.name="Nell's window";A.root.add(G);boards={b,k:want,g:G};
  }

  // ---------------------------------------------------------------- the two men
  const S=F.fifthNight={phase:"",t:0,men:[],car:null,fight:false,done:-1},NAMES=["Kessler","Brandt"],you=()=>C.city&&C.city.playerActor,armed=()=>!!(C.cityHasGun&&C.cityHasGun());
  const well=m=>m&&!m.dead&&!m._gone&&!(m.ko>0)&&!m.surrender&&m.state!=="flee"&&!(C.vitals&&C.vitals.state&&C.vitals.state(m)!=="ok"),up=()=>S.men.filter(well);
  const down=()=>C.player.dead||!!(C.vitals&&C.vitals.state&&/ko|down/.test(C.vitals.state(C.player)||""));
  const send=(m,x,z,fx,fz)=>{const q=m&&m._post;if(!q)return;q.x=x;q.z=z;if(fx!=null){const l=hyp(fx-x,fz-z)||1;q.fx=(fx-x)/l;q.fz=(fz-z)/l;}};
  function man(x,z,i){
    const m=C.cityPostNpc&&C.cityPostNpc(x,z,F.same("renner:"+NAMES[i],{src:"renner:fifth",kind:"civilian",faction:"renner",archetype:"thug",behavior:"defensive",reactivity:.9,outfit:"suit",aggr:.85,armed:false,hp:110,name:NAMES[i],wealth:.4,gender:"m",age:38+i*5}));if(!m)return null;
    F.part(m);m.job="Renner's man";if(C.cityPostStand)C.cityPostStand(m,{x,z,kind:"watch",relaxed:true,minStars:9,leash:120,radius:.6,tag:"renner:fifth",job:"Renner's man",threat:()=>S.fight?you():null});return m;
  }
  function come(d,p){
    const L=(F.streetNodes?F.streetNodes(RIVER):[]).map(q=>[q[0],q[1],hyp(q[0]-d.x,q[1]-d.z)]).filter(q=>q[2]>34&&q[2]<95&&hyp(q[0]-p.x,q[1]-p.z)>24&&(!C.npcMintSafe||C.npcMintSafe(q[0],q[1],20))).sort((a,b)=>Math.abs(a[2]-52)-Math.abs(b[2]-52));if(!L.length)return false;
    const [x,z]=L[0],a=Math.atan2(d.x-x,d.z-z);S.men=[man(x+Math.cos(a)*.9,z-Math.sin(a)*.9,0),man(x-Math.cos(a)*.9,z+Math.sin(a)*.9,1)].filter(Boolean);if(!S.men.length)return false;
    S.from=[x,z];S.phase="come";S.t=0;S.talk=0;S.fight=S.beat=S.shown=false;return true;
  }
  function off(how){                                                                      // they go the way they came
    S.phase="go";S.t=0;S.fight=false;S.how=how;S.men.forEach((m,i)=>{if(!m||m.dead)return;m.rage=null;if(m.state==="fight")m.state="idle";send(m,S.from[0]+i*1.6,S.from[1],S.from[0]*2-m.pos.x,S.from[1]*2-m.pos.z);});
  }
  const end=s=>{const Q=D.fifth;Q.s=s;Q.night=null;Q.broke=s==="broken"?day():null;over(true);save();};
  function night(dt){
    const Q=D.fifth,l=shop(),d=l&&l.building&&F.doorIn(l.building),p=C.player.pos;if(!d)return;const here=hyp(p.x-d.x,p.z-d.z);
    if(!S.phase){if(!open(Q)||Q.night!==day()||S.done===day()||late()<FROM||late()>TILL-.4||here>85||C.player.dead||(S.wait=(S.wait||0)-dt)>0)return;S.wait=2;come(d,p);return;}
    S.t+=dt;const L=up(),a=L[0];
    if(S.phase==="go"){const far=S.men.every(m=>!m||m._gone||!C.leave||C.leave.unseen(m.pos)||hyp(m.pos.x-p.x,m.pos.z-p.z)>90);if(S.t>6&&(far||S.t>90)){for(const m of S.men)if(m&&!m.dead&&C.cityUnpostNpc)C.cityUnpostNpc(m);S.men=[];S.phase="";S.done=day();}return;}
    const q0=hole(l),W=q0?q0.mid:{x:d.x-d.nz*3,z:d.z+d.nx*3},wx=W.x-d.nx*1.5,wz=W.z-d.nz*1.5,guard=here<8.5&&!C.player.driving&&!down();
    if(S.phase==="fight"){
      if(!L.length||L.every(m=>m.state==="flee")){Q.gun=false;end("stood");off("beaten");return;}
      if(down()||here>30&&S.t>4){S.fight=false;S.phase="smash";S.t=0;for(const m of L){m.rage=null;if(m.state==="fight")m.state="idle";}say(a,"That was all?",3);return;}
      if(armed()&&!S.shown){S.shown=true;face(a,"He has a gun! ... All right. All right.");}
      return;
    }
    if(!a){end("stood");off("gone");return;}
    if(S.phase==="come"){
      L.forEach((m,i)=>send(m,wx-d.nx*i*.5+d.nz*i*1.5,wz-d.nz*i*.5-d.nx*i*1.5,W.x,W.z));
      if(hyp(a.pos.x-p.x,a.pos.z-p.z)<(guard?7:3)&&guard){S.phase="talk";S.t=0;S.talk=0;say(a,Q.no?"So that is the one who said no. ... Go home. It is late.":"Evening. Go home. We have a word to say to the lady.",5);return;}
      if(hyp(a.pos.x-wx,a.pos.z-wz)<1.3||S.t>70){S.phase="smash";S.t=0;}return;
    }
    if(S.phase==="talk"){
      // (one of them comes up to him, the other stays a step behind)
      L.forEach((m,i)=>{const x=m.pos.x-p.x,z=m.pos.z-p.z,n=hyp(x,z)||1,q=i?3.6:1.9;send(m,p.x+x/n*q,p.z+z/n*q,p.x,p.z);if(m.group&&n<q+.6)m.group.rotation.y=Math.atan2(-x,-z);});
      if(armed()){face(a,"Easy. ... Easy. He will hear about this.");return;}
      if(!guard){if(S.t>2){say(a,"Sensible.",2.5);S.phase="come";S.t=20;}return;}
      if(S.talk===0&&S.t>9){S.talk=1;say(a,"I do not say it a third time.",3.5);}if(S.t>17)fight();return;
    }
    if(S.phase==="smash"){L.forEach((m,i)=>send(m,wx+d.nz*i*1.6,wz-d.nx*i*1.6,W.x,W.z));if(guard&&!S.beat&&S.t<9){S.phase="come";return;}
      if(S.t>1.2&&hyp(a.pos.x-wx,a.pos.z-wz)<1.8||S.t>14){if(C.verbs&&C.verbs.strike)try{C.verbs.strike(a,null,{});}catch(e){}smash(l,true);if(here<40)say(a,"A fifth, tell her. Every week.",4);Q.fell=!!S.beat;end("broken");off("done");}return;}
  }
  // a gun: they go, and they do not forget who held it. Three days they look for him in the four towns of the coast
  function face(a,t){const Q=D.fifth,R=Y().D;say(a,t,4.5);Q.gun=true;end("stood");if(R)R.hunt={until:day()+3,sent:0};off("gun");}
  function fight(){const L=up();S.phase="fight";S.t=0;S.fight=S.beat=true;for(const m of L){m.rage=you();m.state="fight";m.alarmed=10;}}

  // ---------------------------------------------------------------- what one can say
  let wired=false;
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;const near=(m,px,pz,r)=>m&&!m.dead&&!m._gone&&m.pos&&!(m.ko>0)&&hyp(m.pos.x-px,m.pos.z-pz)<r;
    F.fixtures({id:"fifth",kind:"fifth",prio:11,
      list:(ctx,px,pz)=>{const Q=D.fifth,o=[];if(!Q||C.player.driving)return null;if(near(N.keep,px,pz,4.6)&&!N.keep.rage&&F.inNells(px,pz))o.push({who:"nell",ped:N.keep,x:N.keep.pos.x,y:1.2,z:N.keep.pos.z});const m=Y().marek&&Y().marek();if(near(m,px,pz,4.6))o.push({who:"marek",ped:m,x:m.pos.x,y:1.2,z:m.pos.z});if(S.phase==="talk"){const a=up()[0];if(near(a,px,pz,6))o.push({who:"man",ped:a,x:a.pos.x,y:1.2,z:a.pos.z});}return o.length?o:null;},
      reach:()=>5,dot:()=>-.3,name:r=>({nell:"Nell Ferris",marek:"Marek Holub",man:"Renner's man"})[r.who],
      verbs:[
        {id:"fifth-know",slot:"e",prio:15,label:()=>"I know them",canShow:r=>r.who==="nell"&&!!D.fifth.ask,onSelect:r=>{D.fifth.ask=false;D.fifth.knew=true;const t=D.truck==null&&F.nellLends&&F.nellLends();save();say(r.ped,"Then you know what comes when one says no. ... "+(t?"Take the truck. Tell them no from me.":"Tell them no from me."),6.5);}},
        {id:"fifth-lie",slot:"q",prio:14,label:()=>"No",canShow:r=>r.who==="nell"&&!!D.fifth.ask,onSelect:r=>{D.fifth.ask=false;D.fifth.lied=true;save();say(r.ped,"No. ... That is good. That is very good.",4);}},
        {id:"fifth-take",slot:"e",prio:13,bad:true,label:()=>"Renner's envelope",canShow:r=>{const w=Y().D&&Y().D.work;return r.who==="nell"&&!D.fifth.ask&&D.fifth.s==="job"&&!!w&&!!w.fifth&&!w.asked;},onSelect:r=>{
          const Q=D.fifth,w=Y().D.work,n=Math.max(60,Y().ask?Y().ask(shop()):0);w.got=n;w.asked=true;Q.s="took";Q.said=null;Q.night=null;Q.day=day();D.nell="sold";D.post=null;if(C.city&&C.city.addCash)C.city.addCash(n);if(C.sfx)C.sfx("coin");save();
          say(r.ped,(Q.lied?"You stood there and said no. ... ":"")+"There. It is in the tin with the stamps. You drove my truck.",6);if(C.city&&C.city.note)C.city.note($(n)+" for Marek Holub.",3.4);}},
        {id:"fifth-warn",slot:"q",prio:12,label:()=>"They will come tonight",canShow:r=>r.who==="nell"&&!D.fifth.ask&&!D.fifth.warned&&open(D.fifth)&&D.fifth.night===day()&&D.fifth.s!=="told",onSelect:r=>{D.fifth.warned=true;save();say(r.ped,"Then I leave the lamp on. ... Thirty-one years I have locked up at seven.",5.5);}},
        {id:"fifth-no",slot:"q",prio:14,label:()=>"Not her",canShow:r=>{const w=Y().D&&Y().D.work;return r.who==="marek"&&D.fifth.s==="job"&&!!w&&!!w.fifth&&!w.asked;},onSelect:r=>{const Q=D.fifth;Q.s="no";Q.no=true;Q.night=day();over(true);save();say(r.ped,"It is a shop. They are all somebody's. ... Then two go up tonight who can explain it. And you, find other work.",7);}},
        {id:"fifth-pay",slot:"e",prio:13,label:()=>"For Gate News. "+$(WEEK),canShow:r=>{const Q=D.fifth,w=Y().D&&Y().D.work;return r.who==="marek"&&(Q.s==="told"||Q.s==="job"||Q.s==="mine"&&day()>=Q.next-1)&&!(w&&w.fifth&&w.asked)&&(g.cash||0)>=WEEK;},onSelect:r=>{if(!mine(WEEK))return;const f=D.fifth.s!=="mine";over(false);paid();if(f)D.fifth.said=null;say(r.ped,f?"From her? It smells of you. ... I do not ask whose pocket it comes out of. Every week.":"On the day. Good.",5.5);}},
        {id:"fifth-stand",slot:"e",prio:15,label:()=>"She is not paying",canShow:r=>r.who==="man",onSelect:r=>{say(r.ped,"No. You are.",2.5);fight();}},
        {id:"fifth-buy",slot:"q",prio:14,label:()=>"How much? "+$(WEEK),canShow:r=>r.who==="man"&&(g.cash||0)>=WEEK,onSelect:r=>{if(!mine(WEEK))return;paid();D.fifth.said=null;say(r.ped,"There. Nobody has to raise his voice. In a week, then, at the hiring hall.",5);off("paid");}},
      ]});
  }
  // the lamp on her counter that night, seen through the window from the street
  let lamp=null;
  function light(on){
    const T=window.THREE,A=C.city&&C.city.arena,k=N.keep;if(!T||!A)return;if(!on||!k||k._gone){if(lamp&&lamp.parent)lamp.parent.remove(lamp);return;}
    if(!lamp){lamp=new T.Group();const foot=new T.Mesh(new T.CylinderGeometry(.05,.09,.26,10),new T.MeshLambertMaterial({color:0x6d5a34})),hood=new T.Mesh(new T.CylinderGeometry(.09,.17,.2,14),new T.MeshBasicMaterial({color:0xffdf9e}));foot.position.y=.13;hood.position.y=.34;lamp.add(foot,hood);
      if(F.glowDisc){const m=new T.MeshBasicMaterial({color:0xffc878,vertexColors:true,transparent:true,opacity:.5,blending:T.AdditiveBlending,depthWrite:false}),fl=new T.Mesh(F.glowDisc(),m),up=new T.Mesh(F.glowDisc(),m);fl.scale.set(3.4,1,3.4);fl.position.y=-.98;up.scale.set(1.5,1.5,1.5);up.rotation.x=Math.PI/2;up.position.set(0,.4,0);lamp.add(fl,up);lamp.userData.up=up;}lamp.name="her lamp";}
    const p=C.player.pos,a=Math.atan2(p.x-k.pos.x,p.z-k.pos.z);lamp.position.set(k.pos.x+Math.sin(a+.9)*.62,(k.pos.y||0)+1.0,k.pos.z+Math.cos(a+.9)*.62);if(lamp.userData.up)lamp.rotation.y=a;if(lamp.parent!==A.root)A.root.add(lamp);
  }
  // (she sits up with the lamp on, if he told her: first_hour.js keep asks)
  F.fifthLamp=()=>{const Q=D.fifth;return !!(Q&&Q.warned&&(open(Q)&&Q.night===day()||S.phase)&&(late()>=19&&late()<TILL+.3));};
  if(F.localNews)F.localNews.push(
    ["ftook",RIVER,()=>!!(D.fifth&&D.fifth.s==="took"),"You carried an envelope out of Nell's. In daylight. ... I have nothing to say to you."],
    ["fstood",RIVER,()=>!!(D.fifth&&D.fifth.s==="stood"),"Two men from the south went home on foot last night. I hear you were out late."],
    ["fbroken",RIVER,()=>!!(D.fifth&&D.fifth.s==="broken"),"Nell has had her window put in. Thirty-one years, and never a scratch on it."],
    ["fmine",RIVER,()=>!!(D.fifth&&D.fifth.s==="mine"),"They were round every shop in the street. They were not round at Nell's. One wonders."]);
  // the street has seen it: for a week hardly anybody there has a word for him
  F.localCold=town=>!!(town===RIVER&&D.fifth&&D.fifth.s==="took"&&day()-D.fifth.day<7);

  let acc=0;
  if(C.onUpdate)C.onUpdate(41.855,dt=>{
    if((acc+=Math.min(dt||0,.1))<.25)return;const t=acc;acc=0;if(!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;wire();
    const Q=D.fifth,p=C.player.pos;if(!D.came)return;const R0=Y().D;if(Q&&R0&&R0.gone&&!R0.heir&&!Q.free&&Q.told!=null){Q.free=true;Q.night=null;Q.said=null;if(open(Q)||Q.s==="mine")Q.s="free";save();}
    const e=S.phase||Q&&Q.free?null:F.fifthStep(Q,day(),late());if(e){if(e==="broken")over(true);save();}
    const l=shop(),d=l&&l.building&&F.doorIn(l.building);if(!d||hyp(d.x-p.x,d.z-p.z)>260)return;
    nell(t);price();night(t);light(F.fifthLamp());if(Q)window_(l,Q.broke!=null&&day()-Q.broke<4);
  });
})(window.CBZ);
