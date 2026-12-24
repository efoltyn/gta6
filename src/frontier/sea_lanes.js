/* THE BOATS THAT RUN: ferries by a timetable, trawlers to the banks and back, sails round the islands by day, a freighter round the
   whole country.

   WHERE ONE IS, IS ARITHMETIC. A leg is a line of points and a top speed; a boat gathers way, slows for its berth, and is at
   F.boats.at(b, t) at the hour t (hours since six o'clock of the first morning): a pure function, for as many days as one likes.
   And each is ONE RECORD of the city's cars for as long as the world stands (city/vehicles.js, world/water_hulls.js): near, a
   hull with its decks, on the swell, somebody at the wheel; far off the same record as its far form (city/far_boats.js). Nothing
   is made in view and nothing goes. Whoever takes one (the wheel: city/boatwalk.js) has it, and it does not run that day.

     THE FERRIES   Port Dawn and Lantern Key, two boats, from either side eight times a day; Port Dawn, Cape Harbor and Southport
                   twice. One walks aboard over the gate amidships and pays on the way. Whoever gets off without having paid is
                   reported. `Rest` on board and `Wait` on the pier move the clock.

     F.boats.list             [{ id, kind, legs, period, from, car, .. }]
     F.boats.at(b, t)         { x, z, h, v, leg, lies }          F.boats.now() the hour
     F.boats.stops            { D, D2, K, C, S }                 F.boats.next(stop, t) -> [{ at, go, to, b }], soonest first
   LOAD: after harbour.js; city/ferry_hull.js, city/yachts.js                                                               */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||!F.places[16])return;
  const hyp=Math.hypot,{min,max,floor}=Math,HOUR=120,g=C.game||{};
  const T=(i,L)=>L.map(([x,z])=>[F.places[i][1]+x,F.places[i][2]+z]);

  // ================================================================ the water ways (metres of the map)
  // Port Dawn's two berths: across the end of the big pier (in from the west, out to the east), and of the one east of it (in from the east)
  const D1={x:6060,z:-470.6},D1in=T(16,[[-60,980],[-85,760],[-128,590],[-118,480],[-66,434]]),D1out=T(16,[[62,434],[112,482],[92,600],[40,760],[30,980]]);
  const D2={x:6188,z:-490.6},D2in=T(16,[[150,980],[150,760],[162,610],[192,490],[182,418]]),D2out=T(16,[[84,420],[52,486],[62,620],[80,760],[90,980]]);
  const K1={x:4800,z:2107},K1in=T(5,[[180,800],[-40,660],[-250,480],[-345,360],[-345,262],[-290,214]]),K1out=T(5,[[-140,214],[-86,270],[-60,400],[-20,560],[120,700]]);
  const C1={x:292,z:2057.4},C1in=T(4,[[470,1480],[420,1120],[352,760],[362,420],[362,250],[344,176]]),C1out=T(4,[[236,160],[196,210],[206,330],[262,560],[330,760],[400,1120],[440,1480]]);
  const S1={x:-2282,z:2127.4},S1in=T(12,[[110,1500],[92,1100],[84,640],[120,440],[162,330],[160,254]]),S1out=T(12,[[78,234],[44,290],[42,420],[64,640],[72,1100],[84,1500]]);
  const p=q=>[q.x,q.z],EAST=[[6160,300],[6100,900],[5870,1500],[5830,2300],[5560,2700]],EASTB=[[5420,2790],[5780,2620],[6010,2250],[6050,1500],[6240,900],[6260,300]];
  // from Lantern Key's south side along the coast, and back a little further out
  const SOUTH=[[6300,900],[6120,1700],[6060,2500],[5600,3280],[4300,3560],[2400,3520],[1100,3600]],SOUTHB=[[1000,3800],[2400,3700],[4400,3740],[5800,3420],[6240,2500],[6320,1700],[6420,700],[6380,200]];

  const LINES=[
    {id:"key",kind:"ferry",v:18,a:.4,period:6,from:[6.4,9.4],names:["Morning Star","Evening Star"],legs:[
      {to:"K",pts:[p(D1),...D1out,...EAST,...K1in,p(K1)]},{to:"D",pts:[p(K1),...K1out,...EASTB,...D1in,p(D1)]}]},
    {id:"south",kind:"ferry",v:18,a:.4,period:24,from:[7.5,19.5],names:["Dawn Princess","Dawn Duchess"],legs:[
      {to:"C",pts:[p(D2),...D2out,...SOUTH,...C1in,p(C1)]},{to:"S",pts:[p(C1),...C1out,[300,3700],[-900,3800],[-2100,3760],...S1in,p(S1)]},{to:"D2",pts:[p(S1),...S1out,[-2000,3960],[-800,3960],...SOUTHB,...D2in,p(D2)]}]},
    // out at five, over the banks at a walking pace, home in the afternoon; they lie at anchor in their harbours
    {id:"fish1",kind:"trawler",v:5.2,a:.05,period:24,from:[5.1],legs:[{pts:T(4,[[130,372],[170,470],[250,640],[330,900],[480,1300],[900,1720],[1500,1900],[2100,1860],[2300,2060],[1700,2140],[1050,2020],[560,1700],[360,1250],[300,860],[236,570],[146,440],[130,372]])}]},
    {id:"fish2",kind:"trawler",v:5,a:.05,period:24,from:[4.6],legs:[{pts:T(16,[[-166,480],[-150,590],[-120,780],[-250,960],[-560,840],[-880,520],[-1030,100],[-1120,-500],[-1030,-760],[-930,-300],[-860,240],[-640,660],[-300,850],[-150,760],[-150,600],[-190,510],[-166,480]])}]},
    {id:"fish3",kind:"trawler",v:5,a:.05,period:24,from:[5.7],legs:[{pts:[[-4120,900],[-4080,300],[-4240,-500],[-4420,-1300],[-4380,-2200],[-4700,-2300],[-4760,-1300],[-4560,-400],[-4420,300],[-4300,800],[-4180,960],[-4120,900]]}]},
    {id:"sail1",kind:"sloop",v:3.4,a:.1,period:24,from:[9.2],legs:[{pts:T(5,[[-380,-640],[-100,-760],[300,-700],[560,-760],[700,-1000],[420,-1180],[60,-1260],[-300,-1160],[-480,-900],[-380,-640]])}]},
    {id:"sail2",kind:"sloop",v:3.6,a:.1,period:24,from:[10],legs:[{pts:T(16,[[-420,640],[-700,560],[-900,260],[-980,-260],[-860,-600],[-980,-660],[-1060,0],[-980,520],[-820,700],[-580,740],[-420,640]])}]},
    {id:"sail3",kind:"sloop",v:3.4,a:.1,period:24,from:[8.6],legs:[{pts:[[1100,3360],[800,3500],[100,3400],[-700,3440],[-1300,3420],[-1480,3570],[-700,3640],[300,3610],[950,3560],[1240,3440],[1100,3360]]}]},
    // the freighter: once round, a day and a half; she waits off Southport for a place at the quay, and off Port Dawn
    {id:"cargo",kind:"freighter",v:8,a:.02,period:48,from:[3],legs:[
      {pts:[[-2600,4180],[-3600,3900],[-5000,2900],[-5560,1500],[-5560,300],[-4900,-900],[-5060,-2400],[-4960,-3700],[-3800,-4560],[-2000,-4800],[0,-4760],[2000,-4800],[3700,-4640],[4500,-3800],[4720,-2600],[4640,-1600]]},
      {go:26,pts:[[4640,-1600],[4520,-700],[4660,-240],[5300,-110],[5800,-70],[6120,80],[6190,500],[6380,1400],[6420,2600],[5900,3700],[4300,4100],[2400,4060],[600,4180],[-1200,4260],[-2600,4180]]}]}];

  /* A LEG, WORKED OUT ONCE: the corners taken wide, a point every eight metres, how fast it is at each and when it is there. */
  function leg(L,q){
    let a=q.pts;for(let k=0;k<3;k++){const o=[a[0]];for(let i=0;i+1<a.length;i++){const u=a[i],v=a[i+1];if(i>0)o.push([u[0]*.75+v[0]*.25,u[1]*.75+v[1]*.25]);if(i<a.length-2)o.push([u[0]*.25+v[0]*.75,u[1]*.25+v[1]*.75]);}o.push(a[a.length-1]);a=o;}
    const P=[a[0]];let c=0;for(let i=0;i+1<a.length;i++){const u=a[i],v=a[i+1],d=hyp(v[0]-u[0],v[1]-u[1]);if(!(d>0))continue;let t=8-c;for(;t<=d;t+=8)P.push([u[0]+(v[0]-u[0])*t/d,u[1]+(v[1]-u[1])*t/d]);c=d-(t-8);}
    const e=a[a.length-1],z=P[P.length-1];if(hyp(z[0]-e[0],z[1]-e[1])>2)P.push(e);else P[P.length-1]=e;
    const n=P.length,S=new Float32Array(n),V=new Float32Array(n),W=new Float32Array(n),H=new Float32Array(n);for(let i=1;i<n;i++)S[i]=S[i-1]+hyp(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);
    for(let i=0;i<n;i++){const u=P[max(0,i-1)],v=P[min(n-1,i+1)];H[i]=Math.atan2(v[0]-u[0],v[1]-u[1]);}
    // (a corner is taken at the speed at which it can be: at most so many degrees a second)
    const turn=L.kind==="ferry"?.115:L.kind==="freighter"?.03:.2,cap=i=>{const u=max(0,i-2),v=min(n-1,i+2);let d=H[v]-H[u];d=Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))/max(1,S[v]-S[u]);return min(L.v,d>1e-4?turn/d:1e9);};
    for(let i=0;i<n;i++)V[i]=max(1.1,cap(i));V[0]=V[n-1]=.5;for(let i=1;i<n;i++)V[i]=min(V[i],Math.sqrt(V[i-1]*V[i-1]+2*L.a*(S[i]-S[i-1])));for(let i=n-2;i>=0;i--)V[i]=min(V[i],Math.sqrt(V[i+1]*V[i+1]+2*L.a*(S[i+1]-S[i])));
    for(let i=1;i<n;i++)W[i]=W[i-1]+2*(S[i]-S[i-1])/(V[i]+V[i-1]);
    return{P,S,V,W,H,n,len:S[n-1],secs:W[n-1],hours:W[n-1]/HOUR};
  }
  // (between two points it goes from one speed to the other evenly: no jerk every eight metres)
  function on(q,s,out){
    let a=0,b=q.n-1;while(b-a>1){const m=a+b>>1;if(q.W[m]<=s)a=m;else b=m;}const d=q.W[b]-q.W[a]||1,k=max(0,min(1,(s-q.W[a])/d)),A=q.P[a],B=q.P[b],va=q.V[a],vb=q.V[b],m=min(1,(va*k+(vb-va)*k*k/2)/((va+vb)/2||1));let h=q.H[b]-q.H[a];h=Math.atan2(Math.sin(h),Math.cos(h));
    out.x=A[0]+(B[0]-A[0])*m;out.z=A[1]+(B[1]-A[1])*m;out.h=q.H[a]+h*m;out.v=va+(vb-va)*k;return out;
  }

  /* THE TIMETABLE. The legs share the time that is left over evenly: that long it lies at each end */
  const BOATS=[],sun=h=>(h+18)%24;
  for(const L of LINES){
    const Q=L.legs.map(q=>leg(L,q)),n=Q.length,free=L.period-Q.reduce((a,q)=>a+q.hours,0);if(free<0)console.error("[boats]",L.id,"has no time to stop:",free.toFixed(2));
    const G=[];let t=0;Q.forEach((q,i)=>{if(L.legs[i].go!=null)t=max(t,L.legs[i].go);G.push(t);t+=q.hours+max(0,free)/n;});
    L.from.forEach((f,k)=>BOATS.push({id:L.id+(k||""),line:L,kind:L.kind,name:(L.names||[])[k]||null,legs:Q,to:L.legs.map(q=>q.to||null),go:G,period:L.period,from:sun(f),car:null,men:[],lost:-1}));
  }
  function at(b,t,out){
    out=out||{};const u=((t-b.from)%b.period+b.period)%b.period;let i=b.legs.length-1;while(i>0&&b.go[i]>u)i--;
    const s=(u-b.go[i])*HOUR,q=b.legs[i];out.lies=s>=q.secs;on(q,min(s,q.secs),out);if(out.lies){                                                  // (she swings round while she lies: by the time she goes she points where she goes)
      out.v=0;const n=b.legs[(i+1)%b.legs.length],end=(i+1<b.legs.length?b.go[i+1]:b.period)-b.go[i],k=max(0,min(1,(u-b.go[i]-q.hours)/max(.01,end-q.hours))),d=n.H[0]-out.h;out.h+=Math.atan2(Math.sin(d),Math.cos(d))*k*k*(3-2*k);}
    out.leg=i;out.left=max(0,q.hours-(u-b.go[i]));return out;
  }
  const now=()=>C.dayTime?C.dayTime()*24:C.cityHour?sun(C.cityHour()):0;
  const STOP={D:{town:16,x:6060,z:-478,b:D1},D2:{town:16,x:6188,z:-498,b:D2},K:{town:5,x:4800,z:2099,b:K1},C:{town:4,x:292,z:2050,b:C1},S:{town:12,x:-2282,z:2119,b:S1}};
  for(const k in STOP){STOP[k].id=k;Object.defineProperty(STOP[k],"name",{get(){const t=F.towns&&F.towns[this.town];return t&&t.name||F.places[this.town][0];}});}
  const next=(k,t,hours)=>{const L=[];for(const b of BOATS)if(b.kind==="ferry")b.to.forEach((to,i)=>{if(to!==k)return;const j=(i+1)%b.legs.length,arr=b.go[i]+b.legs[i].hours,dep=b.go[j]+(j<=i?b.period:0);let n=Math.ceil((t-b.from-dep)/b.period);for(let m=0;m<6;m++,n++){const a=b.from+n*b.period+arr,d=b.from+n*b.period+dep;if(d>t&&a<t+(hours||24))L.push({at:a,go:d,to:b.to[j],b});}});return L.sort((p,q)=>p.go-q.go);};
  const hm=t=>{const h=((t+6)%24+24)%24,m=floor((h%1)*12)*5;return floor(h)+"."+(m<10?"0":"")+m;};
  const B=F.boats={list:BOATS,at,now,next,stops:STOP,HOUR,times:(k,n)=>next(k,0,24).filter(q=>q.go<24).sort((a,b)=>(a.go+6)%24-(b.go+6)%24).slice(0,n||12).map(q=>hm(q.go)).join("  ")};
  // on the map: where they leave from, and the hour
  {const was=F.destinations;if(was)F.destinations=()=>{const L=was(),t=now();for(const k in STOP){const s=STOP[k],q=next(k,t)[0];L.push({x:s.x,z:s.z,label:"Ferry",icon:"transit",note:q?hm(q.go)+" to "+STOP[q.to].name:"",kind:"place"});}return L;};}

  const THREE=window.THREE;if(!THREE||!C.onUpdate)return;
  // ================================================================ their records
  const MODEL={trawler:"Bergen Fisher 60",sloop:"Marlow 44 Sloop"},FREIGHTER={name:"Coastal Freighter",value:4e6,rarity:1,color:0x8e2b22,s:1,body:"boat",detailStyle:"freighter",designStyle:"freighter",marine:true,loa:140,beam:22};
  const safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},unseen=(x,z)=>!C.leave||!C.leave.unseen||safe(()=>C.leave.unseen({x,y:1,z}),true),you=()=>C.player;
  function make(b,q){
    const E=C.cityEcon,m=b.kind==="ferry"?C.ferryModel:b.kind==="freighter"?FREIGHTER:E&&E.carByName?E.carByName(MODEL[b.kind]):null;if(!m||MODEL[b.kind]&&m.name!==MODEL[b.kind])return null;
    const c=safe(()=>C.cityMakeCar(q.x,q.z,q.h,false,m,0),null);if(!c||!c.pos)return null;c.ai=false;c.v=0;c.baseV=0;c.road=null;c._route=b;c._persist=true;b.car=c;b.men=[];return c;
  }
  const UPPER=C.ferryUpper||3.62,SEATS={trawler:[{x:-.48,y:2.59,z:3.0,pose:"stand",state:"idle"}],sloop:[{x:0,y:1.14,z:-3.4,pose:"stand",state:"idle"},{x:.8,y:.98,z:-2.4,yaw:-1.57,state:"sit"}],freighter:[{x:0,y:26.4,z:-48,pose:"stand",state:"idle"}],
    ferry:[{x:0,y:UPPER,z:5.1,pose:"stand",state:"idle"},{x:2.9,y:1.48,z:-6.4,yaw:-1.57,state:"sit"},{x:-2.9,y:1.48,z:-9.2,yaw:1.57,state:"sit"},{x:-2.9,y:1.48,z:5.2,yaw:1.57,state:"sit"},{x:.8,y:UPPER+.48,z:-1.6,state:"sit"},{x:-.9,y:UPPER+.48,z:-3.4,state:"sit"}]};
  // somebody at the wheel, and people on the benches: while the hull is a body, one a turn, and not in front of his eyes
  function crew(b,d,near){
    const S=SEATS[b.kind],c=b.car;if(d>near+90||!c||c._deferred||c._shed){if(b.men.length){for(const m of b.men)if(m&&!m.dead&&C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m));b.men=[];}return;}
    if(d>near||!c.group||!C.cityPostNpc||!C.npcLife)return;const n=C.deviceClass==="phone"?min(4,S.length):S.length;if(b.men.length>=n||d<45&&!unseen(c.pos.x,c.pos.z))return;
    const k=b.men.length,m=safe(()=>C.cityPostNpc(c.pos.x,c.pos.z,Object.assign({src:"boat:"+b.id,kind:"civilian",archetype:"laborer",job:"sailor",controlled:true,allowVisibleSpawn:true,wealth:.3,aggr:.1},k?{archetype:"resident",job:"traveller"}:null)),null);
    if(!m)return;b.men.push(m);safe(()=>C.npcLife.attach(m,c.group,S[k]));
  }
  // taken: it goes with whoever has it, and whoever was at the wheel is on his feet
  function taken(b,t){const c=b.car;b.lost=t+24;b.car=null;if(c){c._route=null;c._persist=false;}for(const m of b.men)if(m&&!m.dead&&m._npcAttached)safe(()=>{C.npcLife.detach(m,{parent:C.city.arena.root,state:"flee"});m.controlled=false;});b.men=[];if(ride&&ride.b===b)ride=null;}

  // ================================================================ on board
  const FARE=8;let ride=null;                                                                      // { b, paid, moved, end, lx, lz }
  const inside=(c,x,z)=>{const dx=x-c.pos.x,dz=z-c.pos.z,s=Math.sin(c.heading),k=Math.cos(c.heading);return[dx*k-dz*s,dx*s+dz*k];},outside=(c,u,v)=>{const s=Math.sin(c.heading),k=Math.cos(c.heading);return[c.pos.x+u*k+v*s,c.pos.z-u*s+v*k];};
  function board(){
    const P=you(),p=P.pos;if(P.dead||P.driving){ride=null;return;}
    for(const b of BOATS){const c=b.car;if(b.kind!=="ferry"||!c||hyp(p.x-c.pos.x,p.z-c.pos.z)>19)continue;const [u,v]=inside(c,p.x,p.z);if(Math.abs(u)>4.95||Math.abs(v)>17||!(p.y>.2))continue;
      if(!ride||ride.b!==b)ride={b,paid:false,moved:false,said:0};ride.lx=u;ride.lz=v;if(ride.end&&!ride.paid&&!ride.said){ride.said=1;if(C.city&&C.city.note)C.city.note("Eight dollars, before you get off.",3.5);}return;}
    if(!ride)return;const r=ride;ride=null;if(r.end&&!r.paid&&F.coast(p.x,p.z)>-130&&p.y>-.2&&C.cityAddStars)C.cityAddStars(1,"Fare dodging");
  }
  const veil=f=>F.coach&&F.coach.veil?F.coach.veil(f,900):f(),skip=h=>{if(!(h>0)||!C.advanceClock)return;C.advanceClock(h/24);if(g.tired!=null)g.tired=max(0,g.tired-h*(100/8));},Q={};
  B.toGo=()=>{if(!ride)return 0;at(ride.b,now(),Q);return Q.lies?0:Q.left;};
  B.rest=()=>{if(!(B.toGo()>.12)||B.busy)return false;B.busy=true;veil(()=>{B.busy=false;skip(max(0,B.toGo()-.04));});return true;};
  const pier=()=>{const P=you(),p=P.pos;if(P.driving||P.dead||ride)return null;for(const k in STOP){const s=STOP[k];if(hyp(p.x-s.x,p.z-s.z)<13&&p.y>-.2)return s;}return null;};
  const comes=s=>{const t=now(),q=next(s.id,t,8)[0];return q&&q.at-t>.12?q:null;};
  B.waitFor=s=>{if(!comes(s)||B.busy)return false;B.busy=true;veil(()=>{B.busy=false;const q=comes(s);if(q)skip(max(0,q.at-now()-.05));});return true;};
  const calm=()=>(g.wanted|0)<1&&!B.busy;let wired=false;const tok={x:0,z:0,pos:null,s:null};
  function wire(){const I=C.interactions;if(wired||!I||!I.registerZone)return;wired=true;I.registerZone({id:"ferry",kind:"ferry",prio:36,radius:16,find:()=>{const p=you()&&you().pos;if(!p)return null;tok.s=ride?null:pier();if(!ride&&!tok.s)return null;tok.x=p.x;tok.z=p.z;return tok;},options:[
    {id:"ferry-pay",slot:"e",label:"Pay $"+FARE,canShow:()=>!!ride&&!ride.paid&&(g.cash||0)>=FARE,onSelect:()=>{if(!ride)return;if(C.city&&C.city.addCash)C.city.addCash(-FARE);else g.cash-=FARE;ride.paid=true;if(C.sfx)C.sfx("coin");}},
    {id:"ferry-rest",slot:"q",label:"Rest",canShow:()=>!!ride&&calm()&&B.toGo()>.3,onSelect:()=>B.rest()},
    {id:"ferry-wait",slot:"e",label:"Wait",canShow:()=>!ride&&!!tok.s&&calm()&&!!comes(tok.s),onSelect:()=>B.waitFor(tok.s)}]});}

  // ================================================================ every frame: each where it is at this hour (before the swell, water_buoyancy.js 38.5)
  const NEAR=420;let made=0,slow=0,wasA=null;const q={};
  C.onUpdate(38.4,dt=>{
    const A=C.city&&C.city.arena,p=you()&&you().pos;if(!A||!p||g.mode&&g.mode!=="city"||!C.cityMakeCar)return;const t=now();if(A!==wasA){wasA=A;for(const b of BOATS){b.car=null;b.men=[];b.t0=0;b.lost=-1;}ride=null;}
    made-=dt;slow-=dt;const beat=slow<=0,cars=beat?new Set(C.cityCars||[]):null;if(beat){slow=.5;wire();}
    for(const b of BOATS){
      if(b.lost>t)continue;at(b,t,q);let c=b.car;const d=hyp(q.x-p.x,q.z-p.z);
      if(c&&(c.dead||c.player||c.stolen)){taken(b,t);continue;}if(c&&beat&&!cars.has(c)){b.car=c=null;b.men=[];}
      // (the first time the whole country is being made; later only where he does not look)
      if(!c){if(made>0||b.t0&&(d<600||!unseen(q.x,q.z)))continue;made=.5;c=make(b,q);if(!c)continue;b.t0=1;}
      const jump=hyp(q.x-c.pos.x,q.z-c.pos.z)>25,mine=ride&&ride.b===b;
      c.pos.x=q.x;c.pos.z=q.z;c.heading=q.h;c.vx=Math.sin(q.h)*q.v;c.vz=Math.cos(q.h)*q.v;c.v=d<NEAR?q.v:0;const G=c.group;
      if(G){G.position.x=q.x;G.position.z=q.z;if(d>=NEAR){G.position.y=C.SEA_Y!=null?C.SEA_Y:-.48;G.rotation.set(0,q.h,0,"YXZ");}}
      if(mine){if(!q.lies)ride.moved=true;ride.end=q.lies&&ride.moved;if(jump){const w=outside(c,ride.lx,ride.lz);p.x=w[0];p.z=w[1];if(C.playerChar&&C.playerChar.group){C.playerChar.group.position.x=p.x;C.playerChar.group.position.z=p.z;}}}
      if(d<NEAR&&q.v>.6&&C.waterWakeFor)safe(()=>C.waterWakeFor(c,dt));
      if(beat)crew(b,hyp(q.x-p.x,q.z-p.z),b.kind==="freighter"?170:110);
    }
    board();
  });

  // ================================================================ the board at each pier: where to, and when
  F.boatSigns=A=>{if(!F.board||!C.outskirts||!C.outskirts.Frame)return;for(const k in STOP){const s=STOP[k],n=next(k,0,24)[0],L=C.outskirts.mats(),x=s.x-1.3,z=s.z-3,y=k==="S"?.05:.4,K=new C.outskirts.Frame(A.root,x,y,z,0);
    for(const e of [-1,1])K.cyl("post",0,1.1,e*.95,.05,.05,2.2,8);K.box("post",0,2.3,0,.12,.1,2.1);K.box("post",0,1.86,0,.06,.66,1.9);if(F.finishPaint)F.finishPaint(K,{post:L.paint(0x23405c)});K.solid(-.1,.1,-1,1,0,2.3);
    for(const e of [-1,1]){F.board(A,"FERRY  "+(n?STOP[n.to].name.toUpperCase():""),1.9,.3,x+e*.05,y+2.02,z,e*Math.PI/2,"#1d3a5c","#f2ead2");F.board(A,B.times(k,5),1.9,.24,x+e*.05,y+1.7,z,e*Math.PI/2,"#e9ebe8","#1d3a5c");}
    if(F.lightAt)F.lightAt(A,x,4.2,z,0);
    // the plate at the pier's end, out to the sill of whatever lies there
    {const a=s.z+(k==="S"?1.6:.6),b=s.b.z-4.72,t=k==="S"?.32:.45,P=new C.outskirts.Frame(A.root,s.x,0,0,0);P.box("plate",0,t-.05,(a+b)/2,2.6,.1,b-a);for(const e of [-1,1])P.box("edge",e*1.33,t-.02,(a+b)/2,.08,.16,b-a);P.plat(-1.35,1.35,a,b,t);if(F.finishPaint)F.finishPaint(P,{plate:L.paint(0x6f767a),edge:L.paint(0xd9a531)});}}};
})(window.CBZ);
