/* A WALL ALONG A BORDER. Some countries have one when it begins, most do not. Whoever rules may build one (state.js: by a vote, or
   by a word), and the others do it as well when they cannot stand a neighbour and have the money.

   It runs where the border runs (lands.js grid), from one end of it to the other: out from the road, a piece at a time, a few dozen
   pieces a day, and only as long as it is paid for. Where the ground is a cliff the cliff is the wall; it ends at the water, and
   the road goes through at the post (border.js), which is the gate.

     concrete   rich countries: ten metres of slabs between piers, a coil along the top, a tower every two hundred metres
     steel      the poor and the dry: rusted sheets between girders
     log        where the woods are: a palisade

   A charge or a shell that goes off beside it takes a piece out. They mend a few a day, if there is money. In a war whoever stands
   behind one is a third stronger (town_wars.js).

     F.walls
       of(a, b)          { by, to, done 0..1, stop, hit: [n] } or null, whoever built it
       mine(i)           [{ b, len }] his borders, the longest quarrel first
       order(i, b) stop(i, b, on) raze(i, b)     cost(i, b) km(i, b) keep(q)
       cover(a, b)       0..1: how much of it stands
       lines()           [{ by, to, done, L: [[x, z, ...], ...] }] for the maps
       strike(x, z, r)   -> pieces taken out
       fell(of, x, z)    the one a box belongs to (its collider's `of`: { k, q, worn })
       near(x, z, r)     the piece one stands at (breach.js: ladders over it, holes under it)
       day()
   Kept in realm.js's book: walls { "by>to": { d, stop, hit } }
   LOAD: after lands.js, border.js; before state.js                                                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.lands)return;
  const {abs,min,max,floor,round,hypot,sin,cos,PI}=Math,N=Q.N,LEN=8,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0;
  const KIND={concrete:{h:10,t:.7,cost:150,up:.012},steel:{h:7,t:.16,cost:60,up:.02},log:{h:6,t:.42,cost:45,up:.02}},WOOD={2:1,15:1,6:1,13:1},kind=i=>WOOD[i]&&Q.LAND[i].w<.45?"log":Q.LAND[i].w>=.5?"concrete":"steel";
  // who has one before anybody has done anything: [by, to, how much of it]
  const OLD=[[8,1,1],[12,4,.7],[7,11,1],[15,2,.45],[6,0,1]];
  const book=()=>{const B=Q.book();if(!B.walls){B.walls={};for(const [a,b,d] of OLD)B.walls[a+">"+b]={d};}return B.walls;},save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  const both=k=>k.split(">").map(Number);
  const raw=(a,b)=>{const W=book();if(!W)return null;return W[a+">"+b]?[a,b,W[a+">"+b]]:W[b+">"+a]?[b,a,W[b+">"+a]]:null;};
  const of=(a,b)=>{const q=raw(a,b);return q?{by:q[0],to:q[1],done:q[2].d,stop:!!q[2].stop,down:!!q[2].down,hit:q[2].hit||[]}:null;};

  // ================================================================ where it runs
  let GRID=null,PAIR=null,CUT={};
  function pairs(){                                                                            // every two neighbours, and how many metres they share
    const G=F.lands.grid;if(!G)return null;if(G.own===GRID)return PAIR;GRID=G.own;PAIR={};CUT={};
    for(let j=0;j<G.H-1;j++)for(let i=0;i<G.W-1;i++){const k=j*G.W+i,a=G.own[k];if(!G.land[k]||a>=N)continue;for(const e of [k+1,k+G.W]){const b=G.own[e];if(b===a||b>=N||!G.land[e])continue;const p=min(a,b)+"-"+max(a,b);(PAIR[p]||(PAIR[p]=[])).push(e===k+1?[i+1,j,i+1,j+1]:[i,j+1,i+1,j+1]);}}
    return PAIR;}
  /* the pieces between a and b: { x, z, u, v (to its other end), y, n } */
  function cut(a,b){
    const P=pairs(),p=min(a,b)+"-"+max(a,b);if(!P||!P[p])return[];if(CUT[p])return CUT[p];const G=F.lands.grid,W=G.W+1,at={};
    for(const [i,j,m,n] of P[p]){const s=j*W+i,e=n*W+m;(at[s]||(at[s]=[])).push(e);(at[e]||(at[e]=[])).push(s);}
    const used={},key=(s,e)=>s<e?s+"_"+e:e+"_"+s,chains=[],run=s=>{const L=[s];for(;;){const h=L[L.length-1],e=at[h].find(q=>!used[key(h,q)]);if(e==null)break;used[key(h,e)]=1;L.push(e);}if(L.length>3)chains.push(L);};
    for(const s in at)if(at[s].length!==2)for(let k=0;k<at[s].length;k++)run(+s);for(const s in at)run(+s);
    const posts=F.lands.cross.filter(q=>min(q.a,q.b)===min(a,b)&&max(q.a,q.b)===max(a,b)),out=[];
    for(const L of chains){
      let T=L.map(s=>[G.X0+(s%W)*G.CELL,G.Z0+floor(s/W)*G.CELL]);for(let n=0;n<16;n++)T=T.map((q,k)=>k&&k<T.length-1?[(T[k-1][0]+q[0]*2+T[k+1][0])/4,(T[k-1][1]+q[1]*2+T[k+1][1])/4]:q);
      // even steps, and at a post it comes up to the canopy, square to the road
      const pts=[];let left=0;for(let k=0;k+1<T.length;k++){const [x,z]=T[k],[u,v]=T[k+1],l=hypot(u-x,v-z);for(;left<l;left+=LEN)pts.push([x+(u-x)*left/l,z+(v-z)*left/l]);left-=l;}
      for(const q of pts)for(const c of posts){const u=(q[0]-c.x)*c.dx+(q[1]-c.z)*c.dz,v=(q[1]-c.z)*c.dx-(q[0]-c.x)*c.dz;if(abs(v)>150||abs(u)>120)continue;let s=max(0,min(1,(abs(v)-30)/110));s=1-s*s*(3-2*s);q[0]-=u*s*c.dx;q[1]-=u*s*c.dz;}
      for(let k=0;k+1<pts.length;k++){
        const [x,z]=pts[k],[u,v]=pts[k+1],mx=(x+u)/2,mz=(z+v)/2,l=hypot(u-x,v-z);if(l<1||l>LEN*2)continue;const c=posts.find(c=>hypot(c.x-mx,c.z-mz)<190),g=c?abs((mz-c.z)*c.dx-(mx-c.x)*c.dz):1e9;
        if(c&&abs((mx-c.x)*c.dx+(mz-c.z)*c.dz)<30&&g<21.5)continue;if(F.coast(mx,mz)<3||F.roadGap(mx,mz)<15)continue;const y0=F.height(x,z),y1=F.height(u,v);if(abs(y1-y0)>l*1.25||max(y0,y1)>280)continue;
        const r=F.reservedAt&&F.reservedAt(mx,mz,3);if(r&&r.kind!=="border"&&!/border/.test(r.id||""))continue;if((F.plots||[]).some(p=>abs(p.x-mx)<34&&abs(p.z-mz)<34))continue;
        out.push({x,z,u,v,y0,y1,lo:min(y0,y1,F.height(mx,mz)),hi:max(y0,y1),d:posts.length?min(...posts.map(c=>hypot(c.x-mx,c.z-mz))):k*LEN});}
    }
    out.sort((p,q)=>p.d-q.d);out.forEach((q,n)=>q.n=n);return CUT[p]=out;}
  const len=(a,b)=>cut(a,b).length*LEN,km=(a,b)=>(len(a,b)/1000).toFixed(1)+" km",price=i=>KIND[kind(i)].cost,cost=(i,b)=>round(cut(i,b).length*price(i)/500)*500,keep=q=>round(cut(q.by,q.to).length*q.done*price(q.by)*KIND[kind(q.by)].up);
  const mine=i=>{const P=pairs(),L=[];if(P)for(const p in P){const [a,b]=p.split("-").map(Number);if(a!==i&&b!==i)continue;const o=a===i?b:a;if(Q.head(o)!==Q.head(i)&&len(i,o)>160)L.push({b:o,len:len(i,o)});}return L.sort((p,q)=>!!raw(i,q.b)-!!raw(i,p.b)||Q.likes(i,p.b)-Q.likes(i,q.b));};
  let ver=0;const touch=()=>{ver++;save();};
  function order(i,b){const W=book();if(!W||raw(i,b))return false;W[i+">"+b]={d:.02};touch();return true;}
  function stop(i,b,on){const W=book(),q=W&&W[i+">"+b];if(!q)return;if(on)q.stop=1;else delete q.stop;touch();}
  function raze(i,b){const W=book(),q=W&&W[i+">"+b];if(!q)return;q.down=1;delete q.stop;touch();}
  const cover=(a,b)=>{const q=raw(a,b);if(!q)return 0;const n=cut(a,b).length;return n?max(0,q[2].d-(q[2].hit||[]).length/n*3):0;};

  // ================================================================ a day: it grows, it is mended, it is paid for
  function daily(){
    const W=book();if(!W)return;let ch=0;
    for(const k in W){const [i,b]=both(k),q=W[k],n=cut(i,b).length;if(!n)continue;const o=Q.of(i);if(q.down){q.d-=.25;ch=1;if(q.d<=0)delete W[k];continue;}
      if(Q.head(i)===Q.head(b)&&!Q.yours(i)){q.down=1;ch=1;continue;}
      // A new civilian government reviews inherited fortifications. It keeps
      // an active front and leaves the player's decisions to the desk.
      const govt=Q.row(i);
      if(!Q.yours(i)&&F.state&&!F.state.decree(i)&&govt.formDay!=null&&day()-govt.formDay<=2&&
         !F.atWar?.(i,b)&&(Q.allied(i,b)||Q.likes(i,b)>20)){
        q.down=1;ch=1;wire(Q.short(i)+" reopens its border with "+Q.short(b)+".");continue;
      }                       // (nobody needs a wall in the middle of his own country)
      if(q.d<1&&!q.stop){const s=min(1-q.d,max(.08,24/n)),$=n*s*price(i);if(Q.pay(i,$)){q.d=min(1,q.d+s);ch=1;}}
      const up=keep(of(i,b));if(!Q.pay(i,up)&&H(i,day(),0x5d2)<.3){(q.hit||(q.hit=[])).push(floor(H(i,day(),0x5d3)*n*q.d));ch=1;}else if(q.hit&&q.hit.length){q.hit.splice(0,3);if(!q.hit.length)delete q.hit;ch=1;}
      if(o.over==null&&Q.head(b)===b&&Q.likes(i,b)>30&&!Q.yours(i)&&H(i*3+b,day(),0x5d4)<.05){q.down=1;wire(Q.short(i)+" has torn down its wall with "+Q.short(b)+".");Q.sour(b,i,10);}}
    // and one of the others thinks of it
    const i=1+floor(H(day(),3,0x5d5)*(N-1));if(Q.of(i).over==null&&!Q.yours(i)&&H(day(),4,0x5d6)<.12){const e=mine(i).find(q=>!raw(i,q.b)&&Q.likes(i,q.b)<=-26);if(e&&Q.money(i)>cost(i,e.b)*.3&&(!F.state||F.state.decree(i)||F.state.ask(i,"wall:"+e.b,.6).ok)){order(i,e.b);Q.sour(e.b,i,-12);wire(Q.short(i)+" is building a wall on its border with "+Q.short(e.b)+".");}}
    if(ch)touch();}
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));};
  const lines=()=>{const W=book(),out=[];if(W)for(const k in W){const [i,b]=both(k),S=cut(i,b),up=ceil(S.length*W[k].d),hit=new Set(W[k].hit||[]),L=S.filter(q=>q.n<up&&!hit.has(q.n)).map(q=>[q.x,q.z,q.u,q.v]);out.push({by:i,to:b,done:W[k].d,L});}return out;},ceil=Math.ceil;

  // ================================================================ what one sees
  const API=F.walls={of,mine,order,stop,raze,cost,km,keep,cover,lines,cut,kind,day:daily,strike,get ver(){return ver;}};
  const THREE=window.THREE;if(!THREE)return;
  const MAT={};
  function paint(k){
    const S=256,c=document.createElement("canvas");c.width=c.height=S;const x=c.getContext("2d"),r=C.seedStream?C.seedStream("wall "+k):Math.random,fill=(s,a,b,w,h)=>{x.fillStyle=s;x.fillRect(a,b,w,h);};
    if(k==="concrete"){
      fill("#8f8b82",0,0,S,S);for(let n=0;n<2600;n++){const v=r();fill("rgba("+(v<.5?"40,38,34":"205,200,188")+","+(.03+r()*.06)+")",r()*S,r()*S,1+r()*5,1+r()*3);}
      // four slabs one on the other, the holes of the shuttering, what the rain has washed down from the coping
      for(let n=1;n<4;n++){fill("rgba(30,28,25,.55)",0,n*S/4-1,S,2);fill("rgba(220,214,200,.22)",0,n*S/4+1,S,1);}fill("rgba(30,28,25,.5)",S/2-1,0,2,S);for(let j=0;j<4;j++)for(const u of [.12,.38,.62,.88])fill("rgba(28,26,23,.7)",u*S-1,j*S/4+S/8-1,3,3);
      for(let n=0;n<46;n++){const u=r()*S,l=30+r()*r()*200,w=1+r()*6,g=x.createLinearGradient(0,0,0,l),a=.10+r()*.22;g.addColorStop(0,"rgba(38,34,28,"+a+")");g.addColorStop(1,"rgba(38,34,28,0)");x.fillStyle=g;x.fillRect(u,0,w,l);}
      const g=x.createLinearGradient(0,S*.8,0,S);g.addColorStop(0,"rgba(74,60,42,0)");g.addColorStop(1,"rgba(74,60,42,.6)");x.fillStyle=g;x.fillRect(0,S*.8,S,S*.2);
    }else if(k==="steel"){
      for(let n=0;n<4;n++){const v=r(),b=v<.5?[116,78,56]:v<.8?[128,104,82]:[106,100,92];fill("rgb("+b+")",n*S/4,0,S/4,S);}
      for(let u=0;u<S;u+=4)fill("rgba(20,14,10,"+(.10+.22*(sin(u*PI/8)*.5+.5))+")",u,0,4,S);for(let n=0;n<900;n++)fill("rgba("+(r()<.6?"92,44,20":"150,120,92")+","+(.05+r()*.14)+")",r()*S,r()*S,2+r()*9,2+r()*16);
      for(let n=1;n<4;n++)fill("rgba(18,12,9,.75)",n*S/4-1,0,2,S);for(const v of [.2,.55,.9])fill("rgba(18,12,9,.45)",0,v*S,S,3);for(let n=0;n<30;n++){const u=r()*S,l=40+r()*160;fill("rgba(70,30,12,"+(.08+r()*.14)+")",u,r()*60,2+r()*4,l);}
    }else{
      for(let n=0;n<16;n++){const b=78+r()*34,w=S/16,g=x.createLinearGradient(n*w,0,(n+1)*w,0),t=(f)=>"rgb("+[b*f,b*.78*f,b*.56*f].map(round)+")";g.addColorStop(0,t(.34));g.addColorStop(.35,t(1.1));g.addColorStop(.7,t(.85));g.addColorStop(1,t(.3));x.fillStyle=g;x.fillRect(n*w,0,w+1,S);for(let m=0;m<26;m++)fill("rgba(25,17,10,"+(.08+r()*.2)+")",n*w+r()*w,r()*S,1,8+r()*50);}
      for(const v of [.24,.72]){fill("rgba(20,14,9,.6)",0,v*S-2,S,16);fill("rgb(92,70,48)",0,v*S,S,11);}
    }
    const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.wrapT=THREE.ClampToEdgeWrapping;t.anisotropy=8;t.name="border wall "+k;return t;}
  // (it goes over the mountain, and breathes what the mountain does, land.js highAir: in the street's haze it ran up there as a white ribbon)
  const mat=k=>{if(MAT[k])return MAT[k];const m=MAT[k]=new THREE.MeshLambertMaterial({map:paint(k),vertexColors:true,name:"border wall "+k,side:k==="steel"?THREE.DoubleSide:THREE.FrontSide});F.highAir?.(m,null,"border-wall");return m;};
  let WIRE=null;const wireMat=()=>{if(WIRE)return WIRE;const c=document.createElement("canvas");c.width=256;c.height=64;const x=c.getContext("2d");x.strokeStyle="#9a9c9b";x.lineWidth=3;for(let k=-1;k<9;k++){x.beginPath();x.ellipse(k*32+16,32,24,27,0,0,PI*2);x.stroke();}x.lineWidth=2;for(const y of [8,32,56]){x.beginPath();x.moveTo(0,y);x.lineTo(256,y);x.stroke();}
    const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;return WIRE=new THREE.MeshLambertMaterial({map:t,alphaTest:.32,side:THREE.DoubleSide,name:"border wire"});};
  function maker(){
    const P=[],NN=[],U=[],K=[],quad=(a,b,c,d,n,uv,s)=>{for(const k of [0,1,2,0,2,3]){const p=[a,b,c,d][k];P.push(p[0],p[1],p[2]);NN.push(n[0],n[1],n[2]);U.push(uv[k][0],uv[k][1]);K.push(s,s,s);}};
    /* a box along the wall: at its middle, l long, t thick, from y0 (or its two ends' feet) to y1 and y2 (their tops); su: the picture across it, top: where the picture ends, for the box or for each end */
    const box=(x,z,tx,tz,l,t,y0,y1,y2,s,su,top,h)=>{const nx=-tz,nz=tx,a=l/2,b=t/2,g=y0.length?y0[0]:y0,f=y0.length?y0[1]:y0,p=(i,j,y)=>[x+tx*a*i+nx*b*j,y,z+tz*a*i+nz*b*j],v=(y,k)=>1-((top.length?top[k?1:0]:top)-y)/h,q=[[su[0],v(g)],[su[1],v(f,1)],[su[1],v(y2,1)],[su[0],v(y1)]],e=[[su[0],v(g)],[su[0]+.06,v(g)],[su[0]+.06,v(y1)],[su[0],v(y1)]],o=[[su[0],.96],[su[1],.96],[su[1],.98],[su[0],.98]];
      quad(p(-1,1,g),p(1,1,f),p(1,1,y2),p(-1,1,y1),[nx,0,nz],q,s);quad(p(1,-1,f),p(-1,-1,g),p(-1,-1,y1),p(1,-1,y2),[-nx,0,-nz],[[su[1],v(f,1)],[su[0],v(g)],[su[0],v(y1)],[su[1],v(y2,1)]],s);
      quad(p(-1,1,y1),p(1,1,y2),p(1,-1,y2),p(-1,-1,y1),[0,1,0],o,s*1.12);quad(p(1,1,f),p(1,-1,f),p(1,-1,y2),p(1,1,y2),[tx,0,tz],e,s*.92);quad(p(-1,-1,g),p(-1,1,g),p(-1,1,y1),p(-1,-1,y1),[-tx,0,-tz],e,s*.92);};
    return{box,quad,geo(){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(NN,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setAttribute("color",new THREE.Float32BufferAttribute(K,3));g.computeBoundingSphere();return P.length?g:null;}};}
  function piece(M,WM,k,s,state,seen){
    const D=KIND[k],l=hypot(s.u-s.x,s.v-s.z),tx=(s.u-s.x)/l,tz=(s.v-s.z)/l,mx=(s.x+s.u)/2,mz=(s.z+s.v)/2,top=s.hi+D.h,y0=s.lo-1.4,c=.86+.2*H(s.x,s.z,0x5e1),box=(d,o,L,t,a,b,b2,f,su,to)=>M.box(mx+tx*d-tz*o,mz+tz*d+tx*o,tx,tz,L,t,a,b,b2,c*f,su||[.1,.2],to||top,D.h);
    // the pier between two pieces is there first
    const pier=()=>{if(k==="concrete"){box(-l/2,0,1.1,1.5,y0,top+.25,top+.25,.82);box(-l/2,0,1.7,2.3,y0,s.lo+1.1,s.lo+1.1,.75);}else if(k==="steel"){box(-l/2,.16,.24,.3,y0,s.y0+D.h+.5,s.y0+D.h+.5,.55);box(-l/2,1,.18,.18,y0,s.lo+.4,s.lo+.4,.55);}else box(-l/2,.42,.4,.4,y0,s.y0+D.h+.35,s.y0+D.h+.35,.7);};
    if(state==="post"){pier();return;}
    if(state==="hit"){
      pier();const g=q=>H(s.x+q*3.1,s.z,0x5e2);                                                     // what is left at both sides, broken off, and the pieces of it on the ground
      box(-l*.36,0,l*.28,D.t,y0,s.lo+D.h*(.55+.4*g(1)),s.lo+D.h*(.12+.2*g(2)),.95,[0,.28]);box(l*.38,0,l*.24,D.t,y0,s.lo+D.h*(.08+.16*g(3)),s.lo+D.h*(.5+.4*g(4)),.95,[.76,1]);
      for(let n=0;n<16;n++){const a=(g(n+5)-.5)*l*1.1,o=(g(n+30)-.5)*7,z=.35+1.3*g(n+60)*g(n+61),b=g(n+90)*PI,h=F.height(mx+tx*a-tz*o,mz+tz*a+tx*o);M.box(mx+tx*a-tz*o,mz+tz*a+tx*o,cos(b),sin(b),z*1.5,z,h-.25,h+z*(.3+.5*g(n+120)),h+z*(.1+.5*g(n+150)),.7+.4*g(n+9),[.3,.3+z*.1],top,D.h);}
      return;}
    pier();if(k==="concrete")box(0,0,l+.05,D.t,y0,top,top,1,[0,1]);else box(0,0,l+.05,D.t,y0,s.y0+D.h,s.y1+D.h,1,[0,1],[s.y0+D.h,s.y1+D.h]);      // (slabs stand level and step down a slope; logs, their rails and sheets go with it)
    if(k==="concrete"){box(0,0,l+.05,1.15,top,top+.35,top+.35,1.05,[.1,.6]);box(0,0,l+.05,1.3,y0,s.lo+.55,s.lo+.55,.72,[0,.5]);}
    else if(k==="steel"){for(const h of [.3,.75]){const a=s.y0+D.h*h,b=s.y1+D.h*h;box(0,.16,l,.14,[a,b],a+.16,b+.16,.5);}}
    if(k!=="log"){const y=k==="concrete"?top+.35:s.y0+D.h,w=k==="concrete"?y:s.y1+D.h,n=[-tz,0,tx],e=l/2;for(const o of [-.34,.34])WM.quad([mx-tx*e-tz*o,y,mz-tz*e+tx*o],[mx+tx*e-tz*o,w,mz+tz*e+tx*o],[mx+tx*e+tz*o,w+.95,mz+tz*e-tx*o],[mx-tx*e+tz*o,y+.95,mz-tz*e-tx*o],[n[0]*.5,.85,n[2]*.5],[[0,0],[1,0],[1,1],[0,1]],1);}
    // a tower behind it every now and then
    if(s.n%27===13){const o=seen*(k==="concrete"?2.6:2.2),b=top+(k==="concrete"?1.6:.6),w=3.2;if(k==="concrete")box(0,o,2.2,2.2,y0,b,b,.9,[.1,.4]);else for(const p of [-1,1])for(const q of [-1,1])box(p*1.25,o+q*1.25,.24,.24,y0,b,b,.6);
      box(0,o,w+.5,w+.5,b,b+.25,b+.25,.7,[.1,.6]);for(const p of [-1,1]){box(p*w/2,o,.14,w,b+.25,b+1.35,b+1.35,.95,[.1,.5]);box(0,o+p*w/2,w,.14,b+.25,b+1.35,b+1.35,.95,[.1,.5]);for(const q of [-1,1])box(p*w/2,o+q*w/2,.16,.16,b+1.3,b+2.6,b+2.6,.6);}box(0,o,w+1.1,w+1.1,b+2.6,b+2.85,b+2.85,.6,[.1,.6]);}
  }
  const SPAN=30,LIVE=new Map();                                                                 // "by>to:n" -> { g, box: [cx, cz], cols, sig, S }
  const FAR=2700;
  function raise(id,k,S,up,hit,by,sig){
    const M=maker(),W=maker();let any=0;const side=q=>{const mx=(q.x+q.u)/2,mz=(q.z+q.v)/2,l=hypot(q.u-q.x,q.v-q.z),nx=-(q.v-q.z)/l,nz=(q.u-q.x)/l;return F.lands.at(mx+nx*46,mz+nz*46)===by?1:-1;};
    for(const q of S){const st=q.n<up?hit.has(q.n)?"hit":"up":q.n<up+5?"post":"";if(!st)continue;any=1;piece(M,W,k,q,st,q.n%27===13?side(q):1);}
    if(!any)return null;const g=new THREE.Group(),a=M.geo(),b=W.geo();g.name="border wall";if(a){const m=new THREE.Mesh(a,mat(k));m.castShadow=m.receiveShadow=true;m.name="border wall";m.userData.drawDist=FAR;g.add(m);}if(b){const m=new THREE.Mesh(b,wireMat());m.name="border wire";m.userData.drawDist=420;g.add(m);}
    g.userData.dynamic=true;(C.city&&C.city.arena&&C.city.arena.root||C.scene).add(g);g.updateMatrixWorld(true);return g;}
  const drop=e=>{if(e.job){e.job.off();e.job=null;}solid(e,false);if(e.g){e.g.removeFromParent();e.g.traverse(m=>m.geometry&&m.geometry.dispose());}};
  // solid where somebody is near: a piece lies at any angle, a wall of the engine does not, so it is short ones in a row
  function solid(e,on){
    if(!!e.cols===!!on)return;const L=C.colliders;if(!L)return;if(!on){C.colliderRemoveMany(e.cols);e.cols=null;return;}
    e.cols=[];const D=KIND[e.k];for(const q of e.S){if(q.n>=e.up||e.hit.has(q.n))continue;const l=hypot(q.u-q.x,q.v-q.z),flat=min(abs(q.u-q.x),abs(q.v-q.z))<.5,of={k:e.k,q,e,worn:0},n=flat?1:Math.ceil(l/1.3),t=max(.3,D.t)/2;
      for(let k=0;k<n;k++){const a=k/n,b=(k+1)/n,x=q.x+(q.u-q.x)*a,z=q.z+(q.v-q.z)*a,u=q.x+(q.u-q.x)*b,v=q.z+(q.v-q.z)*b;const c={minX:min(x,u)-t,maxX:max(x,u)+t,minZ:min(z,v)-t,maxZ:max(z,v)+t,y0:q.lo-1.5,y1:q.hi+D.h+.8,noCam:true,borderWall:true,of};e.cols.push(c);}}
    C.colliderAddMany(e.cols);}
  // somebody has driven through the piece a box of it belongs to (city/standing.js): its boxes go at once, its picture a frame later
  function fell(of,x,z){const e=of.e,a=e.key,q=book()&&book()[a];if(!q||e.hit.has(of.q.n))return 0;(q.hit||(q.hit=[])).push(of.q.n);e.hit.add(of.q.n);BROKE.add(a+":"+of.q.n);
    if(e.cols){const out=e.cols.filter(c=>c.of===of);C.colliderRemoveMany(out);e.cols=e.cols.filter(c=>c.of!==of);}
    touch();acc=9;if(C.cityDustKick)safe(()=>C.cityDustKick(x,F.height(x,z)+2,z,1.6));return 1;}
  let due=[],acc=0,ROOT=null,KNOWN=null;const BROKE=new Set();                                 // BROKE: "by>to:n" of a piece knocked out just now
  /* IT CHANGES WHERE NOBODY SEES IT. A day's building, mending or razing waits for that (core/sight.js), picture and boxes together;
     what is knocked out of it goes at once, that is something breaking. The spot asked about is the changed pieces, not the whole run. */
  const state=(n,up,hit)=>n<up?hit.has(n)?2:1:n<up+5?3:0;
  const broken=(S,e,hit)=>e&&e.g?S.filter(s=>hit.has(s.n)&&BROKE.has(e.key+":"+s.n)&&state(s.n,e.up,e.was)===1):[];
  function changed(S,e,up,hit){                                                                 // the spot that changes, or null
    let a=1e9,b=-1e9,c=1e9,d=-1e9,lo=1e9,hi=-1e9;
    for(const s of S){const o=e&&e.g?state(s.n,e.up,e.was):0,n=state(s.n,up,hit);if(o===n)continue;a=min(a,s.x,s.u);b=max(b,s.x,s.u);c=min(c,s.z,s.v);d=max(d,s.z,s.v);lo=min(lo,s.lo);hi=max(hi,s.hi);}
    return b<a?null:{x:(a+b)/2,z:(c+d)/2,y:lo,r:hypot(b-a,d-c)/2,h:hi-lo+11};}
  function put(d,id,k,r,up,hit,by,sig){
    const e=LIVE.get(id);if(e)drop(e);const g=raise(id,k,r.S,up,hit,by,sig),n={g,k,S:r.S,up,hit,was:new Set(hit),sig,cols:null,job:null,x:r.x,z:r.z,key:id.split(":")[0]};for(const s of r.S)BROKE.delete(n.key+":"+s.n);LIVE.set(id,n);solid(n,d<430);}
  function look(){
    const W=book(),p=C.camera&&C.camera.position,A=C.city&&C.city.arena;if(!W||!p||!pairs())return;if(A!==ROOT){ROOT=A;KNOWN=null;for(const e of LIVE.values())drop(e);LIVE.clear();}
    const keepIt=new Set();due=[];
    for(const key in W){const [i,b]=both(key),q=W[key],S=cut(i,b),up=Math.ceil(S.length*max(0,q.d)),hit=new Set(q.hit||[]),k=kind(i);
      if(!S.runs){const R=S.slice().sort((p,q)=>p.x-q.x||p.z-q.z),cell={};for(const s of R){const c=floor(s.x/240)+"_"+floor(s.z/240);(cell[c]||(cell[c]=[])).push(s);}S.runs=Object.keys(cell).map(c=>({c,S:cell[c],x:cell[c].reduce((a,s)=>a+s.x,0)/cell[c].length,z:cell[c].reduce((a,s)=>a+s.z,0)/cell[c].length}));}
      for(const r of S.runs){const id=key+":"+r.c,d=hypot(r.x-p.x,r.z-p.z);if(d>FAR+250)continue;keepIt.add(id);const n=r.S.filter(s=>s.n<up+5).length,sig=n+"/"+r.S.filter(s=>s.n<up).length+"/"+r.S.filter(s=>hit.has(s.n)).map(s=>s.n);const e=LIVE.get(id);if(e&&e.job&&(e.job.done||e.want!==sig)){e.job.off();e.job=null;}
        if(e&&(e.sig===sig||e.job))solid(e,d<430);
        if(!e||(e.sig!==sig&&!e.job))due.push([d,id,k,r,up,hit,i,sig,!e&&!!KNOWN&&!KNOWN.has(key)]);}}
    for(const [id,e] of LIVE)if(!keepIt.has(id)){
      const gone=()=>{drop(e);if(LIVE.get(id)===e)LIVE.delete(id);};
      if(W[e.key]||!e.g||!C.unseen)gone();else if(e.want!=="gone"||!e.job){if(e.job)e.job.off();e.want="gone";const j=C.unseen(e.g,gone);e.job=j.done?null:j;}
      if(LIVE.get(id)===e)solid(e,hypot(e.x-p.x,e.z-p.z)<430);}      // (pulled down: not before your eyes, and solid till then. Out of range: at once)
    KNOWN=new Set(Object.keys(W));
    due.sort((a,b)=>a[0]-b[0]);}
  function strike(x,z,r){
    const W=book();let n=0;if(!W||!GRID)return 0;for(const key in W){const [i,b]=both(key),q=W[key],S=cut(i,b),up=S.length*q.d;for(const s of S){if(s.n>=up||(q.hit||[]).includes(s.n))continue;const l=max(1,hypot(s.u-s.x,s.v-s.z)),t=max(0,min(1,((x-s.x)*(s.u-s.x)+(z-s.z)*(s.v-s.z))/l/l));if(hypot(s.x+(s.u-s.x)*t-x,s.z+(s.v-s.z)*t-z)<r){(q.hit||(q.hit=[])).push(s.n);BROKE.add(key+":"+s.n);n++;}}}
    if(n){touch();acc=9;if(C.cityDustKick)safe(()=>C.cityDustKick(x,F.height(x,z)+2,z,1.6));}return n;}
  API._live=LIVE;API._look=look;API.fell=fell;
  /* the standing piece nearest to (x, z), as somebody at the foot of it sees it: { s, key, kind, by, to, d, x, z (on its middle line),
     nx, nz (towards him), t (from the middle to its face at the foot), top (what one has to get over) }, or null */
  const FACE={concrete:.72,steel:.42,log:.52};
  API.near=(x,z,r)=>{let b=null,bd=r||3;for(const [id,e] of LIVE){if(!e.cols)continue;for(const s of e.S){if(s.n>=e.up||e.hit.has(s.n))continue;const vx=s.u-s.x,vz=s.v-s.z,l=hypot(vx,vz),t=max(.12,min(.88,((x-s.x)*vx+(z-s.z)*vz)/l/l)),px=s.x+vx*t,pz=s.z+vz*t,d=hypot(px-x,pz-z);if(d>=bd)continue;bd=d;let nx=-vz/l,nz=vx/l;if((x-px)*nx+(z-pz)*nz<0){nx=-nx;nz=-nz;}const [by,to]=both(id.split(":")[0]);b={s,key:id.split(":")[0],kind:e.k,by,to,d,x:px,z:pz,nx,nz,t:FACE[e.k],top:s.hi+KIND[e.k].h+(e.k==="concrete"?.35:0),wire:e.k!=="log"};}}return b;};
  API.standing=(key,n)=>{const W=book(),q=W&&W[key];if(!q)return false;const [i,b]=both(key);return n<cut(i,b).length*q.d&&!(q.hit||[]).includes(n);};
  let hooked=0;
  if(C.onUpdate)C.onUpdate(41.99,dt=>{
    if(!C.FRONTIER)return;
    if(C.game&&C.game.mode!=="city")return;if(!hooked&&C.cityExplosion){hooked=1;const was=C.cityExplosion;C.cityExplosion=function(x,z,o){const v=was.apply(this,arguments),w=o&&o.power||1;if(!(o&&(o.noDamage||o.airburst))&&w>=.8&&(!(o&&o.y>0)||o.y<F.height(x,z)+13))strike(x,z,1.6+2.2*w);return v;};}
    if((acc+=dt||0)>1){acc=0;look();}
    if(due.length){const [d,id,k,r,up,hit,by,sig,fresh]=due.shift(),e=LIVE.get(id),out=C.unseen?broken(r.S,e,hit):[];
      // (what was knocked out goes now and alone; what a day changed in the same run is asked about by the next look)
      if(out.length){const was=new Set(e.was);for(const s of out)was.add(s.n);put(d,id,k,r,e.up,was,by,changed(r.S,{g:1,up:e.up,was},up,hit)?"part":sig);return;}
      const q=(e||fresh)&&C.unseen?changed(r.S,e,up,hit):null,go=()=>put(d,id,k,r,up,hit,by,sig);
      // (a run that only comes into range is put up at once; one newly ordered waits, and is not solid till it stands)
      if(!q)go();else{const w=e||{g:null,k,S:r.S,up:0,hit:new Set(),was:new Set(),sig:"",cols:null,job:null,key:id.split(":")[0]};LIVE.set(id,w);w.want=sig;const j=C.unseen(q,go);if(!j.done)w.job=j;}}
  });
})(window.CBZ);
