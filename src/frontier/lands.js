/* WHOSE GROUND IT IS. Realm.js says what the sixteen countries are; this says where each of them ends.

   A border is where it is as hard to reach from one town as from the other: over a crest, through broken ground, across water
   it costs more, so the lines lie on the ridges and wander through the plain; along a road it costs next to nothing, so a
   country has its roads up to the post. Where a road crosses is chosen first, on clear level ground between the two towns
   (CROSS), and the line goes through there. Behind the steel fence at Salt Flats it is Kesh's; round Fort Brandt the Republic's.

     F.lands
       at(x, z)        country 0..16 (realm.js), 17 Kesh's Saltlands, -1 the open sea
       id(i) name(i)   as the other files know it; color(i): its colour on the map, the conqueror's when it has lost
       cross           [{ x, z, dx, dz, a, b, i }]: the road runs (dx, dz) there, out of a into b
       edge(x, z)      metres to the nearest border, up to 400
       grid            { own, X0, Z0, W, H, CELL }: city/borders.js draws the lines, the names and the colours from it
       steps()         works it out, a strip at a time, once the ground is there (world.js)
   LOAD: after realm.js, seats.js and town_bases.js, whose plots it keeps clear of                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places||!F.realm)return;
  const {abs,min,max,hypot,floor}=Math,CELL=40,X0=-5640,Z0=-4520,W=314,H=204,N=W*H,KESH=F.places.length,NONE=255,SEA=520,R=F.realm;
  // near its flag, and never the same as next door
  const TINT=["#4577c4","#c65a3c","#3f9a62","#86b9e2","#33519b","#17a5a2","#5d6875","#e3b52f","#c93241","#94406a","#f08c2c","#b8743c","#93344f","#93c243","#9478d0","#66842f",...(F.places.length>16?["#e07f9a"]:[]),"#7a4a9e"];
  const S=F.saltlands||{minX:2676,maxX:3690,minZ:-1200,maxZ:250};
  const kesh=(x,z)=>x<3960&&(x>=2663&&z>=S.minZ&&z<=S.maxZ||x>=2908&&z>S.maxZ&&z<=(S.south||1500));

  // ---------------------------------------------------------------- where a road crosses
  const onRoad=(x,z)=>F.routes.filter(([a,b,u,v])=>max(min(a,u)-x,x-max(a,u),min(b,v)-z,z-max(b,v))<1);
  const CROSS=[],ROAD=[];
  (function(){
    const P=F.places,M=F.motelSites(),G=F.motels;F.motels=M;const crews=F.crewSites();F.motels=G;
    const busy=(x,z)=>F.plots.some(p=>abs(p.x-x)<64&&abs(p.z-z)<64)||M.some(m=>abs(m.x-x)<62&&abs(m.z-z)<62)||crews.some(m=>abs(m.x-x)<56&&abs(m.z-z)<56)||(F.reserved||[]).some(q=>q.hx?abs(q.x-x)<q.hx+48&&abs(q.z-z)<q.hz+48:hypot(q.x-x,q.z-z)<q.r+48)||Object.values(F.government).some(q=>abs(q[0]-x)<250&&abs(q[1]-z)<260)||onRoad(x,z).length!==1||F.coast(x,z)<90;
    P.forEach(([,ax,az],a)=>P.forEach(([,bx,bz],b)=>{
      if(b===a||!(ax===bx?bz>az:az===bz&&bx>ax))return;const L=hypot(bx-ax,bz-az),dx=(bx-ax)/L,dz=(bz-az)/L;
      if(P.some(([,x,z],k)=>k!==a&&k!==b&&abs((x-ax)*dz-(z-az)*dx)<1&&(x-ax)*dx+(z-az)*dz>0&&(x-ax)*dx+(z-az)*dz<L))return;
      for(let t=20;t<L;t+=40)if(!onRoad(ax+dx*t,az+dz*t).length)return;                          // (a road all the way)
      // the middle, or as near to it as there is room; the Republic reaches further
      const mid=L*(a===0?.6:b===0?.4:.5);let c=null;
      for(let k=0;k<L*.34&&c==null;k+=10)for(const s of [1,-1]){const t=mid+s*k;if(t>240&&t<L-240&&!busy(ax+dx*t,az+dz*t)){c=t;break;}}
      ROAD.push({a,b,ax,az,dx,dz,L,c:c==null?mid:c});if(c!=null)CROSS.push({x:ax+dx*c,z:az+dz*c,dx,dz,a,b,i:CROSS.length});
    }));
    for(const q of CROSS)(F.reserved||(F.reserved=[])).push({id:"border-"+q.a+"-"+q.b,kind:"border",name:"The border",x:q.x,z:q.z,r:38});
  })();

  // ---------------------------------------------------------------- the ground, shared out
  let OWN=null,LAND=null,EDGE=null,ver=0;
  const cx=i=>X0+(i+.5)*CELL,cz=j=>Z0+(j+.5)*CELL;
  function*steps(){
    const cost=new Float32Array(N),land=new Uint8Array(N),own=new Uint8Array(N).fill(NONE),D=new Float64Array(N).fill(1e9),h=(x,z)=>C.hash01?C.hash01(x,z,0x1a4d):.5;
    const wave=(x,z,s)=>{x/=s;z/=s;const i=floor(x),j=floor(z),u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v);return(h(i,j)*(1-a)+h(i+1,j)*a)*(1-b)+(h(i,j+1)*(1-a)+h(i+1,j+1)*a)*b;};
    for(let j=0;j<H;j++){if(!(j&7))yield;for(let i=0;i<W;i++){const x=cx(i),z=cz(j),s=F.coast(x,z),k=j*W+i;if(s>=0){land[k]=1;cost[k]=.55+F.height(x,z)/45+1.5*Math.pow(wave(x,z,330),2)+.5*wave(x,z,120);}else cost[k]=s<-SEA?0:2.6;}}
    yield;
    // Dijkstra from all the towns and their roads at once; a bucket is ten metres of going
    const B=[],push=(k,d,o)=>{if(d<D[k]){D[k]=d;own[k]=o;const b=floor(d/10);(B[b]||(B[b]=[])).push(k);}},cell=(x,z)=>max(0,min(H-1,floor((z-Z0)/CELL)))*W+max(0,min(W-1,floor((x-X0)/CELL)));
    F.places.forEach(([,x,z],i)=>push(cell(x,z),i?250:0,i));
    for(const q of ROAD)for(let t=0;t<=q.L;t+=CELL/2){const o=t<q.c?q.a:q.b;push(cell(q.ax+q.dx*t,q.az+q.dz*t),(o?250:0)+.35*(o===q.a?t:q.L-t),o);}
    for(let b=0,n=0;b<B.length;b++){const L=B[b];if(!L)continue;for(let m=0;m<L.length;m++){const k=L[m];if(floor(D[k]/10)!==b)continue;if(!(++n&2047))yield;const i=k%W,j=(k-i)/W;
      for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){const a=i+u,c=j+v;if(!u&&!v||a<0||c<0||a>=W||c>=H)continue;const e=c*W+a;if(cost[e])push(e,D[k]+(u&&v?1.414:1)*CELL*(cost[k]+cost[e])/2,own[k]);}}B[b]=null;}
    yield;
    // (a line on a map is never quite where the sum says: it wanders by a field or two, and stands still at a post and at Kesh's fence)
    const raw=own.slice(),still=CROSS.concat([{x:2650,z:-700}]);
    for(let k=0;k<N;k++){if(!cost[k]){own[k]=NONE;continue;}const x=cx(k%W),z=cz(floor(k/W));let a=1;for(const q of still)a=min(a,max(0,hypot(q.x-x,q.z-z)-90)/420);if(abs(x-2650)<60&&abs(z+700)<460)a=0;if(!(k&1023))yield;
      a*=210;const u=x+a*(wave(x+900,z,300)-.5+.6*(wave(x,z+500,130)-.5)),v=z+a*(wave(x,z+7000,300)-.5+.6*(wave(x+3000,z,130)-.5)),o=raw[cell(u,v)];
      own[k]=F.places[16]&&x>5000&&z<10?16:x>3960||F.islands.some(q=>q[0]>3900&&hypot((q[0]-x)/(q[2]+130),(q[1]-z)/(q[3]+130))<1)?(z>-1700?5:own[k]):kesh(u,v)?KESH:hypot(u+3160,v+2350)<400?0:o===NONE?own[k]:o;}
    for(const q of CROSS)for(let k=0;k<N;k++){const x=cx(k%W)-q.x,z=cz(floor(k/W))-q.z,u=x*q.dx+z*q.dz;if(cost[k]&&abs(u)<105&&abs(x*q.dz-z*q.dx)<105)own[k]=u<0?q.a:q.b;}
    // no scraps: what is cut off from its own town goes to whoever is round it
    const seen=new Uint8Array(N);for(let k=0;k<N;k++){if(seen[k]||own[k]===NONE)continue;const o=own[k],Q=[k],near={};let shore=0;seen[k]=1;for(let m=0;m<Q.length;m++){const c=Q[m];if(!land[c])shore++;for(const e of [c-1,c+1,c-W,c+W]){if(e<0||e>=N)continue;if(own[e]===o){if(!seen[e]){seen[e]=1;Q.push(e);}}else if(own[e]!==NONE)near[own[e]]=(near[own[e]]||0)+1;}}
      if(Q.length<90&&!shore){const b=Object.keys(near).sort((p,q)=>near[q]-near[p])[0];if(b!=null)for(const c of Q)own[c]=+b;}}
    yield;
    // how far to the next country: there and back
    const E=new Float32Array(N);for(let k=0;k<N;k++){const o=own[k],i=k%W;E[k]=o===NONE?0:i<W-1&&own[k+1]!==o&&own[k+1]!==NONE||i&&own[k-1]!==o&&own[k-1]!==NONE||k>=W&&own[k-W]!==o&&own[k-W]!==NONE||k<N-W&&own[k+W]!==o&&own[k+W]!==NONE?CELL/2:400;}
    const q=(k,e,d)=>{if(e>=0&&e<N&&E[e]+d<E[k])E[k]=E[e]+d;},dg=CELL*1.414;for(let k=0;k<N;k++){q(k,k-1,CELL);q(k,k-W,CELL);q(k,k-W-1,dg);q(k,k-W+1,dg);}for(let k=N-1;k>=0;k--){q(k,k+1,CELL);q(k,k+W,CELL);q(k,k+W+1,dg);q(k,k+W-1,dg);}
    OWN=own;LAND=land;EDGE=E;ver++;
  }
  const near=(x,z)=>{let b=-1,bd=1e9;F.places.forEach((p,i)=>{const d=hypot(p[1]-x,p[2]-z)-(i?0:280);if(d<bd){bd=d;b=i;}});return b;};
  function at(x,z){
    if(!OWN&&kesh(x,z)&&F.coast(x,z)>0)return KESH;
    // at a post the line is where the barrier is
    for(const q of CROSS){const u=(x-q.x)*q.dx+(z-q.z)*q.dz;if(abs(u)<48&&abs((x-q.x)*q.dz-(z-q.z)*q.dx)<48)return u<(F.barrierOffset||0)?q.a:q.b;}
    if(!OWN)return near(x,z);
    // the nine cells round the point, by a smooth weight: the corner of a cell is not a corner of a country
    const i=floor((x-X0)/CELL),j=floor((z-Z0)/CELL);if(i<1||j<1||i>=W-1||j>=H-1)return-1;const k=j*W+i,o=OWN[k];
    if(OWN[k-1]===o&&OWN[k+1]===o&&OWN[k-W]===o&&OWN[k+W]===o&&OWN[k-W-1]===o&&OWN[k-W+1]===o&&OWN[k+W-1]===o&&OWN[k+W+1]===o)return o===NONE?-1:o;
    const u=(x-X0)/CELL-i,v=(z-Z0)/CELL-j,p=[(1-u)*(1-u)/2,.5+u*(1-u),u*u/2],q=[(1-v)*(1-v)/2,.5+v*(1-v),v*v/2];let b=o,bw=-1;
    for(let n=0;n<9;n++){const a=OWN[k-W-1+n%3+floor(n/3)*W];let s=0;for(let m=0;m<9;m++)if(OWN[k-W-1+m%3+floor(m/3)*W]===a)s+=p[m%3]*q[floor(m/3)];if(s>bw+1e-9){bw=s;b=a;}}
    return b===NONE?-1:b;
  }
  function edge(x,z){
    if(!EDGE)return 400;const fx=max(0,min(W-1.01,(x-X0)/CELL-.5)),fz=max(0,min(H-1.01,(z-Z0)/CELL-.5)),i=floor(fx),j=floor(fz),u=fx-i,v=fz-j,k=j*W+i;
    return(EDGE[k]*(1-u)+EDGE[k+1]*u)*(1-v)+(EDGE[k+W]*(1-u)+EDGE[k+W+1]*u)*v;
  }
  /* WHAT BECAME OF THE ONES WHO LOST is seen in their colour: a province has its master's; a puppet its own, gone half over to his; an
     occupied one still its own, and his in stripes across it (fullmap.js). */
  const RGB=TINT.map(c=>[1,3,5].map(k=>parseInt(c.slice(k,k+2),16))),hex=c=>"#"+c.map(v=>("0"+Math.round(v).toString(16)).slice(-2)).join("");
  const held=i=>{if(i===KESH||R.head(i)===i)return"";const h=F.state&&F.state.hold(i);return h?h.st:"annexed";};
  const tint=i=>{const s=held(i),c=RGB[i]||RGB[0];if(!s||s==="occupied")return c;const m=RGB[R.head(i)];return s==="puppet"?c.map((v,k)=>v*.5+m[k]*.5):m;};
  /* the steps between cells as lines: segs [[i, j, m, n]] in corners of the grid -> [{ pts: [x, z, ...], loop, tags }] smoothed */
  function trace(segs,n){
    const w=W+1,at=new Map(),used=new Set(),put=(a,b,t)=>{let l=at.get(a);if(!l)at.set(a,l=[]);l.push([b,t]);},key=(a,b)=>a<b?a*1e6+b:b*1e6+a;
    for(const [i,j,m,q,t] of segs){const a=j*w+i,b=q*w+m;put(a,b,t);put(b,a,t);}const out=[];
    const run=s=>{const L=[s],T=[];for(;;){const h=L[L.length-1],e=at.get(h).find(q=>!used.has(key(h,q[0])));if(!e)break;used.add(key(h,e[0]));L.push(e[0]);T.push(e[1]);}if(L.length<4)return;
      const loop=L[0]===L[L.length-1];if(loop)L.pop();let P=L.map(k=>[X0+(k%w)*CELL,Z0+floor(k/w)*CELL]);const c=P.length;
      for(let k=0;k<(n||8);k++)P=P.map((q,i)=>!loop&&(!i||i===c-1)?q:[0,1].map(d=>(P[(i+c-1)%c][d]+q[d]*2+P[(i+1)%c][d])/4));out.push({pts:P,loop,tags:T});};
    for(const [s,l] of at)if(l.length!==2)for(let k=0;k<l.length;k++)run(s);for(const s of at.keys())run(s);return out;}
  /* EVERY WAR AS IT STANDS: who is driving whom, how deep, and where the line runs. The front (polwar.js: 0..1 between the two gates) is
     one point on a road; on either side of it an army holds the fields as well, less the further from the road, and never quite in a
     straight line. -> [{ a: who is winning, b, p: .5..1, x, z, zone: [{ pts, loop, tags: 1 at the front }] }] */
  let WK="",WL=[];
  function wars(){
    const PW=C.polwar,FL=C.frontline,L=PW&&PW.allWars&&OWN?PW.allWars():[],key=ver+L.map(w=>w.sides.join()+(w.fronts&&w.fronts[0]?Math.round(w.fronts[0].position*50):25)).join(";");if(key===WK)return WL;WK=key;WL=[];
    for(const w of L){
      let a=R.index(w.sides[0]),b=R.index(w.sides[1]);if(a<0||b<0||a===b)continue;let p=w.fronts&&w.fronts[0]?w.fronts[0].position:.5,q=null;try{q=FL&&FL.frontAt?FL.frontAt(w.sides[0],w.sides[1],p):null;}catch(e){}
      if(p<.5){const t=a;a=b;b=t;p=1-p;}const o={a,b,p,x:q?q.x:NaN,z:q?q.z:NaN,zone:[]};WL.push(o);if(!q){WK="";continue;}
      const mine=k=>own_(k)===a,D=new Float32Array(N).fill(1e9),Q=[];for(let k=W;k<N-W;k++)if(own_(k)===b&&(mine(k-1)||mine(k+1)||mine(k-W)||mine(k+W))){D[k]=CELL*.5;Q.push(k);}
      for(let m=0;m<Q.length;m++){const k=Q[m];for(const e of [k-1,k+1,k-W,k+W])if(D[e]>D[k]+CELL&&own_(e)===b){D[e]=D[k]+CELL;Q.push(e);}}
      const fk=floor((q.z-Z0)/CELL)*W+floor((q.x-X0)/CELL);let deep=own_(fk)===b?D[fk]:0;
      // (two who do not touch: he has landed, and holds what is round the front)
      const far=!Q.length,reach=far?500*(p-.4)*2:deep;if(reach<50)continue;
      const occ=k=>{if(own_(k)!==b)return false;const x=cx(k%W),z=cz(floor(k/W)),r=hypot(x-q.x,z-q.z),n=.72+.56*val(x,z,210,9);if(far)return r<reach*n;return D[k]<reach*n*(.22+.78*Math.exp(-r*r/(2*820*820)))||r<130;};
      const O=new Uint8Array(N);for(let k=W;k<N-W;k++)if(occ(k))O[k]=1;const S=[];for(let k=W;k<N-W;k++)if(O[k]){const i=k%W,j=floor(k/W),s=(e,seg)=>{if(!O[e]){seg.push(own_(e)===b?1:0);S.push(seg);}};s(k-1,[i,j,i,j+1]);s(k+1,[i+1,j,i+1,j+1]);s(k-W,[i,j,i+1,j]);s(k+W,[i,j+1,i+1,j+1]);}
      o.zone=trace(S,6).filter(t=>t.loop&&t.pts.length>7);}
    return WL;}
  const own_=k=>LAND[k]?OWN[k]:NONE;
  const kid=()=>C.polity&&C.polity.get?C.polity.get("kesh"):null;
  F.lands={at,edge,steps,cross:CROSS,KESH,n:KESH+1,
    id:i=>i===KESH?"kesh":i>=0?R.id(i):null,index:id=>id==="kesh"?KESH:R.index(id),
    name:i=>i===KESH?C.countrySetup?.name("kesh")||(kid()||{}).name||"The Kingdom of Kesh":i>=0?R.name(i):"",short:i=>i===KESH?C.countrySetup?.name("kesh")||"Kesh":R.short(i),
    head:i=>i===KESH?i:R.head(i),color:i=>hex(tint(i)),trace,wars,held,
    get ver(){let s=ver+"";for(let i=1;i<KESH;i++){const h=R.head(i);if(h!==i)s+=";"+i+">"+h+held(i);}return s;},
    get grid(){return OWN?{own:OWN,land:LAND,X0,Z0,W,H,CELL}:null;}};
  /* THE GROUND AS A MAP PRINTS IT (systems/fullmap.js asks once a sample): green low down, sand in the east, winter in the
     north, brown where it climbs and white on the tops; the woods as clumps; the sea by its depth with the lines a chart draws
     along a coast. Its light and shade the map puts on itself. cell: metres a sample; nothing finer than that is drawn        */
  const mix=(a,b,t)=>a+(b-a)*t,sm=(a,b,v)=>{v=(v-a)/(b-a);v=v<0?0:v>1?1:v;return v*v*(3-2*v);},out=[0,0,0];
  const val=(x,z,s,k)=>{x/=s;z/=s;const i=floor(x),j=floor(z),u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v),h=(p,q)=>{let n=Math.imul(p+k*911,374761393)+Math.imul(q-k*37,668265263)|0;n=Math.imul(n^n>>>13,1274126177);return((n^n>>>16)>>>0)/4294967296;};return mix(mix(h(i,j),h(i+1,j),a),mix(h(i,j+1),h(i+1,j+1),a),b);};
  const to=(r,g,b,t)=>{out[0]=mix(out[0],r,t);out[1]=mix(out[1],g,t);out[2]=mix(out[2],b,t);};
  F.lands.ink=(x,z,h,s,cell)=>{
    if(s<0){
      const d=-s;out[0]=126;out[1]=186;out[2]=192;to(84,152,172,sm(0,34,d));to(52,114,146,sm(24,130,d));to(31,80,114,sm(110,330,d));to(22,62,94,sm(300,620,d));to(15,46,74,sm(560,950,d));
      if(cell<26)for(let k=0,at=13;k<4;k++,at+=15+k*7)to(206,232,234,(.5-k*.11)*(1-sm(1.2,2.2+cell*.35,abs(d-at)))*(1-sm(9,26,cell)*.6));
      return out;}
    const n=val(x*.8-z*.6,x*.6+z*.8,260,1)*.6+val(x,z,95,2)*.28+val(z,x,38,3)*.12,cl=F.climate(x,z),east=sm(1000,1900,cl.e+320*(n-.5))*(1-F.greenIsle(x,z)),north=sm(1430,2150,-cl.s+420*(n-.5));
    out[0]=mix(134,150,n);out[1]=mix(158,168,n);out[2]=mix(100,112,n);to(214,190,141,east*(1-north*.8));to(222,228,230,north*(.92-.25*east));
    // the woods: whole ones, with an edge; at street scale the trees in them
    if(x<3900||x>5000){let w=sm(.505,.47,n+.10*val(x,z,17,4)-.05)*(1-east*.96)*(1-sm(170,250,h))*sm(20,70,s);if(w>0&&cell<9)w*=.72+.5*val(x,z,9,5);to(mix(88,128,north),mix(124,150,north),mix(80,142,north),w*.62);}
    if(h>26){to(168,150,116,sm(26,150,h)*(.62-.3*north));to(186,176,164,sm(150,290,h)*.8);to(246,248,251,sm(300-130*north,430-120*north,h+60*(n-.5))*.95);}
    if(s<34)to(236,220,178,.85*(1-sm(8,34,s)));return out;};
  // the ground is a survey with a point every twenty metres: a map shades the hill and not the triangles between them
  F.lands.relief=(x,z)=>{const fx=x/20,fz=z/20,i=Math.round(fx),j=Math.round(fz),u=fx-i+.5,v=fz-j+.5,p0=(1-u)*(1-u)/2,p1=.5+u*(1-u),p2=u*u/2,row=n=>{const q=(j+n)*20;return p0*F.height((i-1)*20,q)+p1*F.height(i*20,q)+p2*F.height((i+1)*20,q);};return(1-v)*(1-v)/2*row(-1)+(.5+v*(1-v))*row(0)+v*v/2*row(1);};
  // where a name could stand: [x, z, metres to the side, metres up and down] for each of them (fullmap.js drawLandNames)
  F.lands.spots=()=>{const it=F.lands.spotsSteps();let q;do q=it.next();while(!q.done);return q.value;};
  F.lands.spotsSteps=function*(){const S=[];for(let i=0;i<=KESH;i++)S.push([]);if(!OWN)return S;const own=k=>LAND[k]?OWN[k]:NONE;
    for(let j=2;j<H-2;j+=2){yield;for(let i=2;i<W-2;i+=2){const k=j*W+i,o=own(k);if(o===NONE)continue;let a=30,b=30,c=1,d=1;for(const r of [k-2*W,k,k+2*W]){let e=0,f=0;while(e<a&&own(r-e)===o)e++;while(f<b&&own(r+f)===o)f++;a=e;b=f;}while(c<16&&j-c>=0&&own(k-c*W)===o)c++;while(d<16&&j+d<H&&own(k+d*W)===o)d++;const w=min(a,b),h=min(c,d);if(w>4&&h>2)S[o].push([cx(i),cz(j),w*CELL,h*CELL]);}}
    return S;};
  /* its colours: soft over the land, stronger along the border, as an atlas does it */
  const wash=[0,0,0,0];
  F.lands.wash=(x,z)=>{const i=at(x,z);if(i<0)return null;const c=tint(i);wash[0]=c[0];wash[1]=c[1];wash[2]=c[2];wash[3]=.15+.36*Math.exp(-edge(x,z)/105);return wash;};
  // realm.js answered for six hundred metres round a town: now for all of it
  R.at=(x,z)=>{const i=at(x,z);return i===KESH?-1:i;};
  C.installFrontierTravel?.(F);
})(window.CBZ);
