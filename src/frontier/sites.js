/* PLACES THAT ARE NOT SHOPS: a grain elevator, a courthouse, a drive-in, a lighthouse one can climb.
   A town's recipe (towns.js) sets out its lots and streets; these stand by themselves, each on ground of its own at the edge of a
   town or beside the highway. This file keeps the ground, puts them up with the streamer, names them on the map and has the parts
   they are all built of. The places: sites_farm.js, sites_civic.js, sites_road.js, sites_high.js, sites_shore.js.

     F.site({ id, name, note, icon,  what it is called, a word for the map, its picture there (systems/fullmap.js)
              x, z, q, w, d,         its middle, quarter turns (0: the front looks north, 1 west, 2 south, 3 east), size along and into the plot
              y,                     on a hill: the height of its ground; F.cuts levels the ground (the plot of the others is level by F.reserved)
              door: [x, z],          where the map leads, in the plot's own metres
              ground: [...],         [kind, patches] for F.patch, own metres
              shell(S), rooms(S),    the building, seen as far as the air allows; what is in it, only when one is near
              crew: [...] })         who works there (S.post's fields)
   Own metres: x along the front, y up, z into the plot; -z is the front.                                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.reserved)return;
  const PI=Math.PI,LIST=F.siteList=[],H=(a,b,s)=>C.hash01?C.hash01(a,b,s||0):((a*127.1+b*311.7+(s||0)*74.7)%1+1)%1;
  const turn=(o,x,z)=>{const a=(o.q||0)*PI/2,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a));return[o.x+x*c+z*s,o.z-x*s+z*c];};
  F.site=o=>{
    const odd=(o.q||0)%2,hx=(odd?o.d:o.w)/2,hz=(odd?o.w:o.d)/2;LIST.push(o);
    F.reserved.push(Object.assign({id:"place-"+o.id,kind:"place",name:o.name,x:o.x,z:o.z,r:Math.hypot(hx,hz),hx,hz},o.y==null?{flat:1}:{}));
    if(o.y!=null){(F.cuts=F.cuts||[]).push((x,z)=>{const d=Math.max(Math.abs(x-o.x)-hx,Math.abs(z-o.z)-hz);if(d>o.bank)return null;const t=Math.max(0,Math.min(1,(d-(o.level||4))/(o.bank-(o.level||4))));return{y:o.y,k:1-t*t*(3-2*t)};});}
    return o;
  };
  F.siteById=id=>LIST.find(o=>o.id===id)||null;
  F.siteAt=(o,x,z)=>turn(o,x,z);
  // (life.js F.sights)
  F.siteSights=()=>LIST.filter(o=>o.name&&!o.unlisted).map(o=>{const p=turn(o,...(o.door||[0,-o.d/2]));return{x:p[0],z:p[1],label:o.name,icon:o.icon||"town",note:o.note||"",kind:"place"};});
  if(!window.THREE)return;
  const THREE=window.THREE,PHONE=C.deviceClass==="phone";
  /* THE KIT'S FRAME, KEPT LIGHT: a round thing gets the sides its size shows, a thin bar no ends (they are always against something).
     On a phone fewer still: a thin bar is three-sided, and what is no bigger than a thumb is left out. */
  const sides=(n,r)=>{if(r>.9)return n;const m=Math.min(n,r<.03?5:r<.06?7:r<.12?9:n);return PHONE?Math.max(r<.06?3:5,Math.ceil(m*.6)):m;};
  let LIGHT=null;const frame=O=>LIGHT||(LIGHT=class extends O.Frame{
    cyl(k,x,y,z,a,b,h,n,...o){return super.cyl(k,x,y,z,a,b,h,sides(n||10,Math.max(a,b)),...o);}
    rod(k,a,b,c,d,e,f,r,n){return super.rod(k,a,b,c,d,e,f,r,sides(n||8,r));}
    bar(k,a,b,c,d,e,f,t,u){const v=Math.max(t,u||t);if(PHONE&&v<.075)return super.rod(k,a,b,c,d,e,f,v*.6,3);const g=super.bar(k,a,b,c,d,e,f,t,u);if(v<=.07&&g.index&&g.index.count===36)g.setIndex(new THREE.BufferAttribute(g.index.array.slice(0,24),1));return g;}
    box(k,x,y,z,w,h,d,...o){if(PHONE){const a=Math.max(w,h,d),c=w+h+d-a-Math.min(w,h,d);if(a<.1||c<.026)return null;}return super.box(k,x,y,z,w,h,d,...o);}
  });

  /* ---- SURFACES: one grey picture a kind, laid in metres, the colour from the material. ---- */
  const TILE={clap:[2.4,1.2],board:[1.2,2.4],brick:[1.8,1.2],stone:[3.2,1.6],rubble:[2.4,2.4],shingle:[2.4,1.2],seam:[1.8,1.8],corr:[.6,.6],plank:[1.6,3.2],tile:[1.2,1.2],adobe:[4,4],glazed:[.8,.8],mosaic:[.6,.6],rug:[1,1],log:[3,1.5]},PIC={},SKIN={};
  const g=(x,v,a)=>{x.fillStyle="rgba("+(v>0?"255,255,255":"0,0,0")+","+(a==null?Math.abs(v):a)+")";};
  const DRAW={
    clap(x,W,h){const n=8,e=h/n;for(let j=0;j<n;j++){const cut=H(j,3,1)*W;for(const [a,b] of [[0,cut],[cut,W]]){const v=214+26*H(j,Math.round(a),5);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(a,j*e,b-a,e);}for(let i=0;i<9;i++){g(x,H(i,j,7)>.5?.05:-.06);x.fillRect(H(i,j,8)*W,j*e+H(i,j,9)*e,60+H(i,j,2)*90,1);}g(x,-.42);x.fillRect(0,(j+1)*e-3,W,3);g(x,.25);x.fillRect(0,j*e,W,1);g(x,-.35);x.fillRect(cut,j*e,1.5,e);}},
    board(x,W,h){const n=4,e=W/n;for(let j=0;j<n;j++){const v=206+34*H(j,2,1);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(j*e,0,e,h);for(let i=0;i<14;i++){g(x,H(i,j,3)>.5?.06:-.08);x.fillRect(j*e+H(i,j,4)*e,H(i,j,6)*h*.6,1,h*(.2+.4*H(i,j,5)));}g(x,-.4);x.fillRect(j*e+e*.8,0,2,h);x.fillRect(j*e+e-1.5,0,1.5,h);g(x,.16);x.fillRect(j*e+e*.8+2,0,e*.2-4,h);}},
    brick(x,W,h){x.fillStyle="#c9c3b8";x.fillRect(0,0,W,h);const n=16,m=8,e=h/n,b=W/m;for(let j=0;j<n;j++)for(let i=-1;i<m;i++){const v=178+70*H((i+m)%m+(j%2)*9,j,11),r=v+8*H(i,j,3);x.fillStyle="rgb("+Math.min(255,r)+","+v+","+v+")";x.fillRect((i+(j%2)*.5)*b+1.2,j*e+1.2,b-2.4,e-2.4);}},
    stone(x,W,h){x.fillStyle="#8d8d8d";x.fillRect(0,0,W,h);const n=4,m=4,e=h/n,b=W/m;for(let j=0;j<n;j++)for(let i=-1;i<m;i++){const v=208+34*H((i+m)%m+(j%2)*7,j,21),X=(i+(j%2)*.5)*b+1.5;x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(X,j*e+1.5,b-3,e-3);for(let k=0;k<12;k++){g(x,H(k,j*9+i,22)>.5?.05:-.06);x.fillRect(X+2+H(k,j*9+i,23)*(b-12),j*e+3+H(k,j*9+i,24)*(e-9),6,2);}g(x,.22);x.fillRect(X,j*e+1.5,b-3,1.5);}},
    rubble(x,W,h){x.fillStyle="#6f6c66";x.fillRect(0,0,W,h);const n=9;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=150+96*H(i,j,31),a=W/n,X=(i+.5+(j%2)*.5+.22*(H(i,j,32)-.5))*a,Y=(j+.5+.2*(H(i,j,33)-.5))*a,p=a*(.44+.1*H(i,j,34)),q=a*(.4+.08*H(i,j,35));for(const o of [0,-W]){x.fillStyle="rgb("+v+","+v*.985+","+v*.95+")";x.beginPath();for(let k=0;k<8;k++){const w=k/8*6.2832+H(i,j,36),r=.86+.2*H(i*9+k,j,37);x[k?"lineTo":"moveTo"](X+o+Math.cos(w)*p*r*1.12,Y+Math.sin(w)*q*r*1.12);}x.closePath();x.fill();}}},
    shingle(x,W,h){const n=8,m=8,e=h/n,b=W/m;for(let j=0;j<n;j++){for(let i=-1;i<m;i++){const v=176+64*H((i+m)%m,j,41);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect((i+(j%2)*.5)*b,j*e,b,e);g(x,-.35);x.fillRect((i+(j%2)*.5)*b,j*e,1.5,e);}g(x,-.34);x.fillRect(0,(j+1)*e-3,W,3);}},
    seam(x,W,h){x.fillStyle="#e4e4e4";x.fillRect(0,0,W,h);const n=4,b=W/n;for(let i=0;i<n;i++){g(x,-.05*H(i,1,51));x.fillRect(i*b,0,b,h);g(x,.5);x.fillRect(i*b,0,3,h);g(x,-.45);x.fillRect(i*b+3,0,3,h);}for(let k=0;k<40;k++){g(x,H(k,2,52)>.6?.05:-.05);x.fillRect(H(k,3,53)*W,H(k,4,54)*h,2,30*H(k,5,55));}},
    corr(x,W,h){const n=8;for(let i=0;i<W;i++){const v=196+52*Math.sin(i/W*n*6.2832);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(i,0,1,h);}for(let k=0;k<26;k++){g(x,-.05);x.fillRect(H(k,1,61)*W,0,3,h);}},
    plank(x,W,h){const n=10,b=W/n;for(let i=0;i<n;i++){const cut=H(i,7,71)*h;for(const [a,c] of [[0,cut],[cut,h]]){const v=190+58*H(i,Math.round(a),72);x.fillStyle="rgb("+v+","+v*.98+","+v*.95+")";x.fillRect(i*b,a,b,c-a);}for(let k=0;k<8;k++){g(x,-.07);x.fillRect(i*b+H(i,k,73)*b,H(i,k,74)*h,1,h*.4);}g(x,-.5);x.fillRect(i*b,0,1.4,h);x.fillRect(i*b,cut,b,1.4);}},
    tile(x,W,h){const n=4,b=W/n;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=((i+j)%2?238:168)+8*H(i,j,81);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(i*b,j*b,b,b);g(x,-.22);x.fillRect(i*b,j*b,b,1);x.fillRect(i*b,j*b,1,b);}},
    glazed(x,W,h){x.fillStyle="#b9bdb9";x.fillRect(0,0,W,h);const n=8,m=4,e=h/n,b=W/m;for(let j=0;j<n;j++)for(let i=-1;i<m;i++){const v=238+14*H((i+m)%m+(j%2)*5,j,101),X=(i+(j%2)*.5)*b+1;x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(X,j*e+1,b-2,e-2);g(x,.5);x.fillRect(X+1,j*e+2,b-4,1.5);}},
    mosaic(x,W,h){x.fillStyle="#b4b8b5";x.fillRect(0,0,W,h);const n=12,b=W/n;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const v=((i*5+j*7)%12?232:196)+16*H(i,j,102);x.fillStyle="rgb("+v+","+v+","+v+")";x.fillRect(i*b+.8,j*b+.8,b-1.6,b-1.6);}},
    adobe(x,W,h){x.fillStyle="#ececec";x.fillRect(0,0,W,h);for(let k=0;k<260;k++){const X=H(k,1,91)*W,Y=H(k,2,92)*h,r=5+26*H(k,3,93);for(const o of [0,-W,W])for(const p of [0,-h,h]){if(X+o<-r||X+o>W+r||Y+p<-r||Y+p>h+r)continue;const q=x.createRadialGradient(X+o,Y+p,0,X+o,Y+p,r),c=H(k,4,94)>.5?"255,255,255":"0,0,0";q.addColorStop(0,"rgba("+c+",.009)");q.addColorStop(1,"rgba("+c+",0)");x.fillStyle=q;x.fillRect(X+o-r,Y+p-r,r*2,r*2);}}},
    rug(x,W,h){x.fillStyle="#dcdcdc";x.fillRect(0,0,W,h);for(let k=0;k<2600;k++){g(x,H(k,1,96)>.5?.13:-.13);x.fillRect(H(k,2,97)*W,H(k,3,98)*h,1.6,1.6);}},
    log(x,W,h){const n=6,e=h/n;for(let j=0;j<h;j++){const t=(j%e)/e,v=120+120*Math.sin(Math.PI*Math.min(1,t*1.05));x.fillStyle="rgb("+v+","+v*.98+","+v*.94+")";x.fillRect(0,j,W,1);}for(let k=0;k<70;k++){g(x,H(k,1,99)>.5?.07:-.1);x.fillRect(H(k,2,95)*W,H(k,3,94)*h,40+90*H(k,4,93),1);}for(let j=0;j<n;j++){g(x,.3);x.fillRect(0,j*e,W,2);}}
  };
  function picture(kind){
    if(PIC[kind])return PIC[kind];const [a,b]=TILE[kind],n=PHONE?128:256,w=n,h=Math.max(32,Math.min(512,Math.round(Math.pow(2,Math.round(Math.log2(n*b/a))))));
    const t=C.airfieldParts.canvasTex(w,h,(x,W,h)=>{x.save();DRAW[kind](x,W,h);x.restore();},false);t.repeat.set(1/a,1/b);t.name="site "+kind;t._shared=true;return PIC[kind]=t;
  }
  const skin=(kind,hex)=>SKIN[kind+hex]||(SKIN[kind+hex]=Object.assign(new THREE.MeshLambertMaterial({color:hex,map:picture(kind),name:"site-"+kind}),{_shared:true}));

  /* ---- THE HAND THAT BUILDS ---- */
  // what is left of a flat shape P when the rectangles are taken out of it, in plan
  const clip=(P,ax,v,s)=>{const o=[];for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length],da=(a[ax]-v)*s,db=(b[ax]-v)*s;if(da>=0)o.push(a);if(da>=0!==db>=0){const t=da/(da-db);o.push([0,1,2].map(k=>a[k]+(b[k]-a[k])*t));}}return o;},
    size=P=>{let a=0;for(let i=0;i<P.length;i++){const p=P[i],q=P[(i+1)%P.length];a+=p[0]*q[2]-q[0]*p[2];}return Math.abs(a)/2;},
    less=(P,R)=>{let L=[P];for(const [x0,x1,z0,z1] of R)L=L.flatMap(q=>{const m=clip(clip(q,0,x0,1),0,x1,-1);return[clip(q,0,x0,-1),clip(q,0,x1,1),clip(m,2,z0,-1),clip(m,2,z1,1)].filter(w=>w.length>2&&size(w)>.002);});return L;};
  // inside out: a shape seen from its other side
  const turned=G=>{const I=G.index,N=G.attributes.normal;for(let i=0;i<I.count;i+=3){const a=I.getX(i);I.setX(i,I.getX(i+2));I.setX(i+2,a);}for(let i=0;i<N.count;i++)N.setXYZ(i,-N.getX(i),-N.getY(i),-N.getZ(i));return G;};
  // a shape that is a box but for its rounded edges (a chair's rail): from two steps off, a box. Its middle and size, or null
  const boxy=q=>{if(q._boxy!==undefined)return q._boxy;const P=q.attributes.position,n=(q.index?q.index.count:P.count)/3;q.boundingBox||q.computeBoundingBox();const b=q.boundingBox,m=[b.min.x,b.min.y,b.min.z,b.max.x,b.max.y,b.max.z],e=PHONE?.05:.033;let ok=n>(PHONE?12:31);
    for(let i=0;i<P.count&&ok;i++){let k=0;for(let a=0;a<3;a++){const v=P.array[i*3+a];if(v-m[a]<e||m[a+3]-v<e)k++;}ok=k>1;}return q._boxy=ok?[(m[0]+m[3])/2,(m[1]+m[4])/2,(m[2]+m[5])/2,m[3]-m[0],m[4]-m[1],m[5]-m[2]]:null;};
  class Hand{
    constructor(A,o){const O=C.outskirts;this.A=A;this.o=o;this.L=O.mats();this.oy=o.y||0;this.K=new (frame(O))(A.root,o.x,this.oy,o.z,(o.q||0)*PI/2);this.m={};this.flat={};this.B=null;this.rooms=[];this.hull=[];}
    w(x,z){return turn(this.o,x,z);}
    // a paint, a textured skin, a light: paint("name",0xhex), paint("name",0xhex,"brick"), lamp("name",0xhex,strength)
    paint(k,hex,kind){this.m[k]=kind==="conc"?this.L.conc(hex):kind?skin(kind,hex):this.L.paint(hex);return k;}
    paints(o){for(const k in o)Array.isArray(o[k])?this.paint(k,o[k][0],o[k][1]):this.paint(k,o[k]);}
    glow(k,hex,e,always){this.m[k]=this.L.glow(hex,e,always);this.flat[k]=false;return k;}
    // from corner to corner. on: 1 it stops a body, 2 one stands on it too, 3 stands on it only
    b(k,x0,x1,y0,y1,z0,z1,on){this.K.box(k,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2,x1-x0,y1-y0,z1-z0);if(on&&on<3)this.K.solid(x0,x1,z0,z1,y0,y1);if(on>1)this.K.plat(x0,x1,z0,z1,y1);}
    ball(k,x,y,z,r,n){n=sides(n||12,r);const G=new THREE.SphereGeometry(r,n,Math.max(4,n>>1));G.translate(x,y,z);this.K.put(k,G);}
    /* a boulder that has lain there: broad, low, rounded off, no two alike, a third of it in the ground. r its half width */
    boulder(k,x,z,r,seed){
      const G=new THREE.IcosahedronGeometry(1,2),P=G.attributes.position,n=seed||0,v=new THREE.Vector3(),cut=[];for(let i=0;i<5;i++){const a=H(i,n,111)*6.283,e=.15+.8*H(i,n,112);cut.push([Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e),.62+.24*H(i,n,113)]);}
      for(let i=0;i<P.count;i++){v.fromBufferAttribute(P,i);const w=.1*Math.sin(v.x*3.1+n)+.08*Math.sin(v.z*4.3+n*2)+.06*Math.sin(v.y*5+n*3);v.multiplyScalar(1+w);for(const [a,b,c,d] of cut){const o=v.x*a+v.y*b+v.z*c-d;if(o>0){v.x-=a*o*.86;v.y-=b*o*.86;v.z-=c*o*.86;}}P.setXYZ(i,v.x*r*(1.1+.35*H(n,1,114)),v.y*r*(.5+.2*H(n,2,114)),v.z*r);}
      G.computeVertexNormals();G.rotateY(H(n,3,114)*6.283);G.translate(x,r*.12,z);this.K.put(k,G);this.K.solid(x-r*.85,x+r*.85,z-r*.8,z+r*.8,0,r*.5);
    }
    /* A SURFACE from a function of (u, v), nu by nv pieces, smooth over its edges. shut: u goes round and meets itself (a sleeve, a neck),
       and it looks outwards; otherwise it looks up */
    sheet(k,fn,nu,nv,shut){
      const P=[],U=[],I=[],n=nu+1,far=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);let lu=0,lv=0;for(let i=0;i<nu;i++)lu+=far(fn(i/nu,.5),fn((i+1)/nu,.5));for(let j=0;j<nv;j++)lv+=far(fn(.5,j/nv),fn(.5,(j+1)/nv));
      for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){P.push(...fn(shut&&i===nu?0:i/nu,j/nv));U.push(i/nu*lu,j/nv*lv);if(i<nu&&j<nv){const a=j*n+i;I.push(a,a+1,a+n+1,a,a+n+1,a+n);}}
      const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.Float32BufferAttribute(P,3));G.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));G.setIndex(I);G.computeVertexNormals();
      const N=G.attributes.normal;let way=0;for(let j=0;j<=nv;j++){const c=[0,0,0];for(let i=0;i<nu;i++)for(let q=0;q<3;q++)c[q]+=P[(j*n+i)*3+q]/nu;if(shut){const a=j*n,b=a+nu,m=[0,1,2].map(q=>N.array[a*3+q]+N.array[b*3+q]),l=Math.hypot(...m)||1;for(const e of [a,b])N.setXYZ(e,m[0]/l,m[1]/l,m[2]/l);}for(let i=0;i<nu;i++){const e=(j*n+i)*3;way+=shut?N.array[e]*(P[e]-c[0])+N.array[e+1]*(P[e+1]-c[1])+N.array[e+2]*(P[e+2]-c[2]):N.array[e+1];}}
      if(way<0)turned(G);this.K.put(k,G);
    }
    // a bell hung mouth down, its lip at y: r there, h high. A skin outside and one inside, as thick as bronze is
    bell(k,x,y,z,r,h){for(const P of [[[.95,0],[1,.02],[.75,.25],[.62,.55],[.56,.86],[.4,.98],[.02,1]],[[.02,.93],[.48,.84],[.55,.55],[.67,.25],[.95,0]]]){const G=new THREE.LatheGeometry(P.map(p=>new THREE.Vector2(p[0]*r,p[1]*h)),24);G.translate(x,y,z);this.K.put(k,G);}}
    /* A coat on its peg at (x,y,z), the wall behind it (yaw: the way it looks): shoulders, sleeves that hang, a hem that swings out. l long */
    coat(k,x,y,z,yaw,l,seed){
      const c=Math.cos(yaw),s=Math.sin(yaw),at=(a,h,b)=>[x+a*c+b*s,y+h,z-a*s+b*c],n=seed||0,L=l||.95,R=[[.05,.035,0],[.09,.05,-.03],[.215,.06,-.13],[.215,.075,-.3],[.2,.08,-L*.55],[.235,.095,-L]];
      this.sheet(k,(u,v)=>{const j=Math.min(R.length-2,Math.floor(v*(R.length-1))),t=v*(R.length-1)-j,e=R[j].map((q,i)=>q+(R[j+1][i]-q)*t),a=u*2*PI,w=1+.12*v*Math.sin(a*4+n*2)*Math.max(0,Math.sin(a)+.2);return at(Math.cos(a)*e[0]*w,e[2],.1+Math.sin(a)*e[1]*w);},14,10,true);
      for(const q of [-1,1]){const sw=.03*Math.sin(n*3+q);this.K.rod(k,...at(q*.19,-.14,.1),...at(q*.262,-.42,.11+sw),.055,7);this.K.rod(k,...at(q*.262,-.42,.11+sw),...at(q*.255,-.7,.15+sw),.048,7);}
      this.K.bar("iron",...at(0,.02,-.01),...at(0,.03,.09),.022);
    }
    /* A ROUND ARCH in a wall of `k`, from the springing at y up to `top`, between u0 and u1 along x (X) or z, `at` its middle, d thick;
       a ring of cut stones (`stone`) in it, each a wedge against the next */
    arch(o){
      const {X,u0,u1,at,y,top,d,k,stone}=o,r=(u1-u0)/2,m=(u0+u1)/2,n=o.n||11,w=o.ring||.24,V=(a,q,e)=>{const u=m+Math.cos(a)*q,h=y+Math.sin(a)*q;return X?[u,h,at+e]:[at+e,h,u];},O=e=>X?[0,0,e]:[e,0,0],W=(u,h,e)=>X?[u,h,at+e]:[at+e,h,u],wall=(a)=>[m+Math.cos(a)*(r+w-.03),y+Math.sin(a)*(r+w-.03)];
      const lim=u=>Math.max(u0,Math.min(u1,u));
      for(const e of [-1,1]){const E=e*d/2;for(let i=0;i<n*2;i++){const a=wall(PI*i/n/2),b=wall(PI*(i+1)/n/2),p=lim(a[0]),q=lim(b[0]);if(p-q<.002)continue;this.face(k,[W(p,Math.min(top,a[1]),E),W(q,Math.min(top,b[1]),E),W(q,top,E),W(p,top,E)],O(e));}}
      for(let i=0;i<n;i++){const j=.004,a=PI*i/n+j,b=PI*(i+1)/n-j,key=i===(n-1)/2?.07:0,R=r+w+key,E=d/2+.035+key*.4,c=(a+b)/2;for(const e of [-1,1])this.face(stone,[V(a,r-key*.3,E*e),V(b,r-key*.3,E*e),V(b,R,E*e),V(a,R,E*e)],O(e));
        const dir=(q,g)=>{const u=Math.cos(q)*g,h=Math.sin(q)*g;return X?[u,h,0]:[0,h,u];};this.face(stone,[V(a,r-key*.3,-E),V(b,r-key*.3,-E),V(b,r-key*.3,E),V(a,r-key*.3,E)],dir(c,-1));this.face(stone,[V(a,R,-E),V(b,R,-E),V(b,R,E),V(a,R,E)],dir(c,1));for(const [q,g] of [[a,PI/2],[b,-PI/2]])this.face(stone,[V(q,r-key*.3,-E),V(q,R,-E),V(q,R,E),V(q,r-key*.3,E)],dir(q-g,1));}
    }
    post(k,x,z,y0,y1,s,on){this.b(k,x-s/2,x+s/2,y0,y1,z-s/2,z+s/2,on);}
    // a flat piece with corners P (3 or 4, [x,y,z]), its picture in metres along the first edge; faces up, or `out` ([x,y,z] it looks towards); N: a normal of its own for every corner
    // a flat piece. out: which way it looks; N: a normal a corner; O: the shape it is a part of, whose grain it keeps
    face(k,P,out,N,O){
      const Q=O||P,a=Q[0],b=Q[1],c=Q[Q.length-1],u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],l=Math.hypot(...u)||1,e=u.map(t=>t/l);
      let n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];const q=Math.hypot(...n)||1;n=n.map(t=>t/q);const f=[n[1]*e[2]-n[2]*e[1],n[2]*e[0]-n[0]*e[2],n[0]*e[1]-n[1]*e[0]],s=out?n[0]*out[0]+n[1]*out[1]+n[2]*out[2]:n[1],flip=s<0;
      const pos=[],nor=[],uv=[],ix=[];for(const [i,p] of P.entries()){const d=[p[0]-a[0],p[1]-a[1],p[2]-a[2]];pos.push(...p);nor.push(...(N?N[i]:n.map(t=>flip?-t:t)));uv.push(d[0]*e[0]+d[1]*e[1]+d[2]*e[2]+a[0]*.37,d[0]*f[0]+d[1]*f[1]+d[2]*f[2]);}
      for(let i=1;i+1<P.length;i++)flip?ix.push(0,i+1,i):ix.push(0,i,i+1);
      const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));G.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));G.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));G.setIndex(ix);this.K.put(k,G);
    }
    // a plate of that shape, t thick, its underside and its edges in another paint: a roof. but: [[x0,x1,z0,z1]], what is left out of it
    // where something stands up through it, or where it would go on into the next building
    slab(k,P,t,under,but){
      for(const q of but?less(P,but):[P]){
        this.face(k,q,null,null,P);const D=q.map(p=>[p[0],p[1]-t,p[2]]),m=[0,1,2].map(i=>q.reduce((s,p)=>s+p[i],0)/q.length);this.face(under,D,[0,-1,0],null,P);
        for(let i=0;i<q.length;i++){const a=q[i],b=q[(i+1)%q.length];this.face(under,[a,b,D[(i+1)%q.length],D[i]],[(a[0]+b[0])/2-m[0],0,(a[2]+b[2])/2-m[2]]);}
      }
    }
    /* A pitched roof over x0..x1, z0..z1 whose walls end at y. axis: the way its ridge runs. rise at the ridge, over the eaves,
       rake past the gables; gable: the wall key of the two triangles (and gin their inside); but: as a slab's.
       into: {at: -1 its low end | 1 its high end, u}: that end stops at u against a wall; with {y, p} too, against a roof whose top is
       y high there and climbs p a metre: it runs on up that */
    gable(o){
      const {x0,x1,z0,z1,y,rise}=o,over=o.over==null?.5:o.over,rake=o.rake==null?.4:o.rake,t=o.t||.14,X=o.axis==="x",half=(X?z1-z0:x1-x0)/2,mid=X?(z0+z1)/2:(x0+x1)/2,p=rise/half,top=y+rise+t,low=y-over*p+t,I=o.into,a=I&&I.at<0?I.u:(X?x0:z0)-rake,b=I&&I.at>0?I.u:(X?x1:z1)+rake,P=(u,h,v)=>X?[v,h,u]:[u,h,v],J=I&&I.y!=null?I:null,tip=J?(top-J.y)/J.p:0,A=(v,n)=>I&&I.at===-1?v:v+n,B=(v,n)=>I&&I.at===1?v:v-n;
      const roof=(k,up,d,u,v0,in0)=>{                                  // the two slopes, `up` over the roof itself, d thick
        for(const s of [-1,1]){const e=mid+s*(half+over-in0);this.slab(k,[P(e,low+in0*p+up,A(a,in0/2)),P(e,low+in0*p+up,B(b,in0/2)),P(mid,top+v0,B(b,in0/2)),P(mid,top+v0,A(a,in0/2))],d,u,o.but);
          if(tip>0){const g=J.at>0?b:a;this.slab(k,[P(mid+s*(top-J.y)/p,J.y+up,g),P(mid,top+v0,g),P(mid,top+v0,g+J.at*tip)],d,u,o.but);}}
      };
      roof(o.k,0,t,o.under||o.k,0,0);if(o.snow)roof(o.snow,.14,.135,o.snow,.2,.25);                    // (last winter's, lying as deep as it does, short of the edges)
      if(o.ridge!==false&&!o.snow){let L=[[I&&I.at<0?a-tip:a,I&&I.at>0?b+tip:b]];for(const c of o.but||[]){const [u0,u1,v0,v1]=X?[c[2],c[3],c[0],c[1]]:c;if(mid>u0&&mid<u1)L=L.flatMap(([m,n])=>[[m,Math.min(n,v0)],[Math.max(m,v1),n]]).filter(q=>q[1]-q[0]>.02);}
        for(const [m,n] of L)X?this.b(o.cap||o.under||o.k,m,n,top-.05,top+.05,mid-.14,mid+.14):this.b(o.cap||o.under||o.k,mid-.14,mid+.14,top-.05,top+.05,m,n);}
      if(o.gable)for(const [v,s] of [[X?x0:z0,-1],[X?x1:z1,1]]){if(I&&I.at===s)continue;const w=o.wt||.2,i=v-s*w;this.face(o.gable,[P(mid-half,y,v),P(mid+half,y,v),P(mid,y+rise,v)],X?[s,0,0]:[0,0,s]);this.face(o.gin||o.gable,[P(mid-half,y,i),P(mid+half,y,i),P(mid,y+rise,i)],X?[-s,0,0]:[0,0,-s]);}
    }
    // a hipped roof, or a pyramid where the plan is square. flat: "x0"|"x1", the end that stands against a wall instead (ridge along x)
    hip(o){
      const {x0,x1,z0,z1,y,rise}=o,v=o.over==null?.5:o.over,t=o.t||.14,W=x1-x0,D=z1-z0,X=o.flat||W>=D,h=(X?D:W)/2,p=rise/h,lo=y-v*p+t,hi=y+rise+t,f0=o.flat==="x0",f1=o.flat==="x1",e0=x0-(f0?0:v),e1=x1+(f1?0:v),A=[e0,lo,z0-v],B=[e1,lo,z0-v],E=[e1,lo,z1+v],G=[e0,lo,z1+v],m=[(x0+x1)/2,(z0+z1)/2],r=X?[[f0?x0:x0+h,hi,m[1]],[f1?x1:x1-h,hi,m[1]]]:[[m[0],hi,z0+h],[m[0],hi,z1-h]];
      const same=!o.flat&&Math.abs(W-D)<.02,u=o.under||o.k;
      const four=X?[[A,B,r[1],r[0]],[E,G,r[0],r[1]],f1?null:[B,E,r[1]],f0?null:[G,A,r[0]]]:[[B,E,r[1],r[0]],[G,A,r[0],r[1]],[A,B,r[0]],[E,G,r[1]]];
      for(const q of four)if(q)this.slab(o.k,same&&q.length===4?q.slice(0,3):q,t,u,o.but);
    }
    /* A WALL WITH OPENINGS, from (x0,z0) to (x1,z1) along one axis, t thick to the inside (s: +1 or -1, which side of the line that is).
       holes: {c middle along the wall, w, y0, y1, is: "win" (panes: [across, up]) | "door" | "pair" | "open" | "slit", hex, label;
       blind: 1, a window with its blind down and the room's wall run on behind it, where something stands against that wall}
       dado: [[paint, y0, y1, rail paint], ...], the inside in another colour between those heights with a rail along its top */
    wall(o){
      const X=Math.abs(o.x1-o.x0)>Math.abs(o.z1-o.z0),a=X?Math.min(o.x0,o.x1):Math.min(o.z0,o.z1),b=X?Math.max(o.x0,o.x1):Math.max(o.z0,o.z1),at=X?o.z0:o.x0,t=o.t||.2,s=o.s,y0=o.y0||0,y1=o.y1,T=o.trim||"trim",K=this.K;(this.cased||(this.cased=new Set())).add(T);
      const lo=Math.min(at,at+s*t),hi=Math.max(at,at+s*t),ia=at+s*t,ib=at+s*(t+.018),box=(k,u0,u1,h0,h1,v0,v1)=>{if(u1-u0<.004||h1-h0<.004)return;const p=Math.min(v0,v1),q=Math.max(v0,v1);X?this.b(k,u0,u1,h0,h1,p,q):this.b(k,p,q,h0,h1,u0,u1);};
      const L=(o.holes||[]).map(h=>Object.assign({},h,{a:h.c-h.w/2,b:h.c+h.w/2})).sort((p,q)=>p.a-q.a),[pa,pb]=o.pad||[0,0],lap=.003;
      // a wall is two skins, each with one grain, their pieces lapping by a hair; no piece has ends of its own (edge on, those show as threads at the joins)
      const skin=(k,p,q,h0,h1,v,e)=>{if(q-p<.002||h1-h0<.002)return;const C4=(p,q,h0,h1)=>X?[[p,h0,v],[q,h0,v],[q,h1,v],[p,h1,v]]:[[v,h0,p],[v,h0,q],[v,h1,q],[v,h1,p]];this.face(k,C4(p,q,h0,h1),X?[0,0,e]:[e,0,0],null,C4(a,b,y0,y1));};
      const line=(k,u0,u1,h0,h1,v,e)=>{
        const p=Math.max(u0-lap,a+pa),q=Math.min(u1+lap,b-pb),cut=(u,y)=>L.some(h=>!h.blind&&h.y0<y&&h.y1>y&&(Math.abs(u-h.a)<.001||Math.abs(u-h.b)<.001))?(o.case==null?.11:o.case):0;let y=h0;
        for(const [dk,d0,d1,rk] of o.dado||[]){if(d1<=h0||d0>=h1)continue;if(d0>y)skin(k,p,q,Math.max(y-lap,y0),d0,v,e);skin(dk,p,q,Math.max(h0-lap,d0),Math.min(h1,d1),v,e);if(rk&&d1<h1)box(rk,p+cut(u0,d1),q-cut(u1,d1),d1-.035,d1+.035,v,v+e*.026);y=Math.min(h1,d1);}
        if(y<h1)skin(k,p,q,Math.max(y-(y===h0?lap:0),y0),Math.min(h1+lap,y1),v,e);};
      const hull=(u0,u1,h0,h1,v,e)=>skin(o.k,Math.max(u0-lap,a),Math.min(u1+lap,b),Math.max(h0-lap,y0),Math.min(h1+lap,y1),v,e);
      const part=(u0,u1,h0,h1)=>{if(u1-u0<.004||h1-h0<.004)return;if(o.dado&&o.k===o.in)line(o.k,u0,u1,h0,h1,at,-s);else hull(u0,u1,h0,h1,at,-s);o.in?line(o.in,u0,u1,h0,h1,ib,s):hull(u0,u1,h0,h1,ia,s);{const p=Math.min(at,o.in?ib:ia),q=Math.max(at,o.in?ib:ia);this.hull.push(X?[u0,u1,h0,h1,p,q]:[p,q,h0,h1,u0,u1]);}if(o.soft)return;X?K.solid(u0,u1,lo,hi,h0,h1):K.solid(lo,hi,u0,u1,h0,h1);};
      const back=(u0,u1,h)=>{const m=at+s*t/2;box("shade",u0,u1,h.y0,h.y1,m+s*.035,m+s*.05);if(!this.m.shade)this.paint("shade",0xcfc6ae);if(o.in)line(o.in,u0,u1,h.y0,h.y1,ib,s);if(!o.soft)X?K.solid(u0,u1,lo,hi,h.y0,h.y1):K.solid(lo,hi,u0,u1,h.y0,h.y1);};
      const cols=[...new Set([a,b,...L.flatMap(h=>[h.a,h.b])])].sort((p,q)=>p-q);
      for(let i=1;i<cols.length;i++){const u=(cols[i-1]+cols[i])/2,mine=L.filter(h=>u>h.a&&u<h.b).sort((p,q)=>p.y0-q.y0);let y=y0;for(const h of mine){part(cols[i-1],cols[i],y,h.y0);if(h.blind)back(cols[i-1],cols[i],h);y=Math.max(y,h.y1);}part(cols[i-1],cols[i],y,y1);}
      // (a threshold is stood on the whole way through the wall, whatever the floors to both sides of it come to)
      if(!o.soft)for(const h of L)if(h.y0>.02&&(h.is==="door"||h.is==="pair"||h.is==="open"||h.is==="roll")){const p=lo-.06,q=hi+.06;X?K.plat(h.a,h.b,p,q,h.y0):K.plat(p,q,h.a,h.b,h.y0);}
      const out=-s,rk=o.in||o.k,c=o.case==null?.11:o.case,W=(u,y,v)=>X?[u,y,v]:[v,y,u],D=e=>X?[e,0,0]:[0,0,e],thick=o.in?ib:ia;
      if(o.ends!==0)for(const [u,e] of [[a,-1],[b,1]])this.face(o.k,[W(u,y0,at),W(u,y0,ia),W(u,y1,ia),W(u,y1,at)],D(e));
      for(const [y,e] of [[y0,-1],[y1,1]]){let u=a;for(const h of [...L.filter(h=>e<0?h.y0<=y0+.01:h.y1>=y1-.01),null]){const v=h?h.a:b;if(v-u>.01)this.face(e<0?rk:o.k,[W(u,y,at),W(v,y,at),W(v,y,thick),W(u,y,thick)],[0,e,0]);if(h)u=h.b;}}
      for(const h of L){
        const f=at+out*.025,d=.05,door=h.is==="door"||h.is==="pair"||h.is==="open"||h.is==="roll",sill=door?h.y0:h.y0-.05;
        if(h.is!=="slit"){
          // the reveal, and the casing outside and in
          const ro=at+out*.01,ri=h.blind?at+s*t/2:at+s*(t+.02);box(T,h.a-.001,h.a+.035,h.y0,h.y1,ro,ri);box(T,h.b-.035,h.b+.001,h.y0,h.y1,ro,ri);box(T,h.a,h.b,h.y1-.035,h.y1+.001,ro,ri);
          for(const [v,e] of [[at,out],[ib,s]]){if(e===s&&(!o.in||h.blind||PHONE&&!door))continue;const p=v,q=v+e*(e===s?.022:d);box(T,h.a-c,h.a,sill,h.y1+c,p,q);box(T,h.b,h.b+c,sill,h.y1+c,p,q);box(T,h.a,h.b,h.y1,h.y1+c,p,q);}
          if(h.hood)box(T,h.a-c-.08,h.b+c+.08,h.y1+c,h.y1+c+.09,at,at+out*.16);
          if(!door){box(T,h.a-c-.05,h.b+c+.05,h.y0-.06,h.y0,at-s*0,at+out*.12);if(o.in&&!h.blind&&!PHONE)box(T,h.a-c,h.b+c,h.y0-.04,h.y0,ib,ib+s*.06);box(T,h.a,h.b,h.y0,h.y0+.035,ro,ri);}
        }
        else{for(const [u,e] of [[h.a,1],[h.b,-1]])this.face(rk,[W(u,h.y0,at),W(u,h.y0,thick),W(u,h.y1,thick),W(u,h.y1,at)],D(e));for(const [y,e] of [[h.y0,1],[h.y1,-1]])this.face(rk,[W(h.a,y,at),W(h.b,y,at),W(h.b,y,thick),W(h.a,y,thick)],[0,e,0]);}
        const m=(lo+hi)/2,cx=(h.a+h.b)/2;
        if(h.is==="win"||h.is==="slit"||!h.is){
          const [n,r]=(h.panes||[1,2]).map(v=>PHONE?Math.min(2,v):v),cy=(h.y0+h.y1)/2,gk=o.glass||"glass";
          if(h.glass!==0)X?K.glaze(gk,cx,cy,m,h.w-.06,h.y1-h.y0-.06,.02):K.glaze(gk,m,cy,cx,.02,h.y1-h.y0-.06,h.w-.06);
          if(h.is!=="slit"){for(let i=1;i<n;i++){const u=h.a+h.w*i/n;box(h.bar||T,u-.018,u+.018,h.y0+.03,h.y1-.03,m-.028,m+.028);}for(let j=1;j<r;j++){const v=h.y0+(h.y1-h.y0)*j/r,q=r===2||j===r/2?.028:.018;box(h.bar||T,h.a+.03,h.b-.03,v-q,v+q,m-.032,m+.032);}}
        }else if(h.is==="door"||h.is==="pair")this.hang(X,at+s*Math.min(.07,t/2),h,o);
        else if(h.is==="roll"){for(let i=0;i<5;i++)box(h.k||T,h.a+.03,h.b-.03,h.y1-.1-i*.1,h.y1-.012-i*.1,m-.045,m+.045);X?K.solid(h.a,h.b,lo,hi,h.y1-.5,h.y1):K.solid(lo,hi,h.a,h.b,h.y1-.5,h.y1);}
      }
    }
    // the leaves, on the game's own hinges (city/interior_programs.js cityUnitDoors)
    hang(X,v,h,o){
      const K=this.K,n=h.is==="pair"?2:1,w=(h.w-.08)/n;K._doors=K._doors||[];
      for(let i=0;i<n;i++){const u0=h.a+.04+i*w,u1=u0+w,col=X?K.solid(u0,u1,v-.04,v+.04,h.y0,h.y1-.03,{door:true}):K.solid(v-.04,v+.04,u0,u1,h.y0,h.y1-.03,{door:true}),mid=(u0+u1)/2;
        K._doors.push({wp:X?K.wp(mid,h.y0,v):K.wp(v,h.y0,mid),dir:X?K.dir(1,0):K.dir(0,1),w:w-.01,h:h.y1-h.y0-.04,col,label:h.label||"Door",hex:h.hex==null?0x4a3526:h.hex,free:h.free!==false,side:h.side||1,hinge:n===2?(i?1:-1):h.hinge||-1,kit:h.kit!==false});}
    }
    /* A HOUSE'S FOUR WALLS: f front, b back, l and r its sides (holes as in wall); inside lining, skirting, floor. */
    walls(o){
      const {x0,x1,z0,z1,y0,y1}=o,t=o.t||.2,T=h=>h===null?0:t,q=(p,h)=>this.wall(Object.assign({k:o.k,in:o.in,t,y0,y1,trim:o.trim,glass:o.glass,case:o.case,soft:o.soft,dado:o.dado,holes:h},p));
      const pad=[T(o.l),T(o.r)],za=z0+T(o.f),zb=z1-T(o.b);                          // (a side that is null is the next building's wall: the others run on to it)
      if(o.f!==null)q({x0,x1,z0,z1:z0,s:1,pad},o.f);if(o.b!==null)q({x0,x1,z0:z1,z1,s:-1,pad},o.b);if(o.l!==null)q({x0,x1:x0,z0:za,z1:zb,s:1,ends:0},o.l);if(o.r!==null)q({x0:x1,x1,z0:za,z1:zb,s:-1,ends:0},o.r);
      if(o.corner)for(const x of [x0,x1])for(const z of [z0,z1])this.b(o.corner,x-(x===x0?.03:.12),x+(x===x0?.12:.03),y0,y1,z-(z===z0?.03:.12),z+(z===z0?.12:.03));
      if(o.skirt!==false&&o.in){const k=o.skirt||"trim",e=t+.018,run=(X,at,s,H)=>{const D=(H||[]).filter(h=>h.is==="door"||h.is==="pair"||h.is==="open"||h.is==="roll").sort((a,b)=>a.c-b.c);let u=(X?x0:z0)+e;const end=(X?x1:z1)-e;for(const h of [...D,null]){const v=h?h.c-h.w/2-.11:end;if(v-u>.05)X?this.b(k,u,v,y0,y0+.128,Math.min(at,at+s*.02),Math.max(at,at+s*.02)):this.b(k,Math.min(at,at+s*.02),Math.max(at,at+s*.02),y0,y0+.128,u,v);if(h)u=h.c+h.w/2+.11;}};
        if(o.f!==null)run(1,z0+e,1,o.f);if(o.b!==null)run(1,z1-e,-1,o.b);if(o.l!==null)run(0,x0+e,1,o.l);if(o.r!==null)run(0,x1-e,-1,o.r);}
    }
    // (a floor in several pieces: they lap by two hairs, and so does the ceiling under them)
    floor(k,x0,x1,z0,z1,y,t,under){const e=.002;this.b(k,x0-e,x1+e,y-(t||.12),y,z0-e,z1+e);if(under)this.b(under,x0-e,x1+e,y-(t||.12)-.02,y-(t||.12),z0-e,z1+e);this.K.plat(x0,x1,z0,z1,y);}
    /* STAIRS THAT CLIMB, up along `to` ("x+","x-","z+","z-") from (x,z), the middle of the foot. rail: [left, right] as one goes up.
       A body is .76 m wide: none is narrower than .96, and a rail stops one at the edge of the tread, not at its bar */
    stair(o){
      const {x,z,to,y0,y1}=o,w=Math.max(.96,o.w),n=Math.max(1,Math.round((y1-y0)/(o.riser||.178))),run=o.run||n*.27,g=run/n,r=(y1-y0)/n,X=to[0]==="x",s=to[1]==="+"?1:-1,k=o.k||"wood",tk=o.tread||k,K=this.K;
      const box=(key,a0,a1,h0,h1,c0,c1)=>{const p=Math.min(s*a0,s*a1),q=Math.max(s*a0,s*a1);X?this.b(key,x+p,x+q,h0,h1,z+c0,z+c1):this.b(key,x+c0,x+c1,h0,h1,z+p,z+q);};
      const pl=(a0,a1,top)=>{const p=Math.min(s*a0,s*a1),q=Math.max(s*a0,s*a1);X?K.plat(x+p,x+q,z-w/2,z+w/2,top):K.plat(x-w/2,x+w/2,z+p,z+q,top);};
      for(let i=0;i<n;i++){const top=y0+r*(i+1);if(i<n-1||o.last!==false){box(tk,g*i-.025,g*(i+1),top-.04,top,-w/2,w/2);pl(g*i,g*(i+1)+.01,top);}if(o.closed)box(k,g*i,g*(i+1),o.closed===2?y0:top-r-.02,top-.04,-w/2+.02,w/2-.02);else if(o.riserKey)box(o.riserKey,g*i,g*i+.02,top-r,top-.04,-w/2+.02,w/2-.02);}
      const P=(a,h,c)=>X?[x+s*a,h,z+c]:[x+c,h,z+s*a];
      if(!o.closed)for(const c of [-w/2+.03,w/2-.03]){const a=P(0,y0+.02,c),b=P(run,y1-.12,c);K.bar(o.string||k,...a,...b,.05,.26);}
      if(o.closed===2)for(let i=0;i<n;i+=2){const p=s*g*i,q=s*g*Math.min(n,i+2),h=y0+r*i;if(h>y0+.3)X?K.solid(x+Math.min(p,q),x+Math.max(p,q),z-w/2,z+w/2,y0,h-.05):K.solid(x-w/2,x+w/2,z+Math.min(p,q),z+Math.max(p,q),y0,h-.05);}
      // (left as one climbs: +z when going up x+ ... the sign of the side)
      const lf=X?-s:s;(o.rail||[1,1]).forEach((on,i)=>{if(!on)return;const c=(i?1:-1)*lf*(X?1:-1)*-(w/2-.04),h=.95,rk=o.railKey||k;K.bar(rk,...P(0,y0+h+r*.5,c),...P(run,y1+h,c),.05,.07);
        for(let j=0;j<=n;j+=PHONE?3:o.balus||2){const a=Math.min(run,g*j+g*.4),yy=y0+(y1-y0)*a/run;K.bar(rk,...P(a,yy,c),...P(a,yy+h,c),.03);}
        for(let j=0;j<n;j+=3){const a0=g*j,a1=Math.min(run,g*(j+3)),b0=y0+r*j,p=s*a0,q=s*a1;const e0=c<0?-w/2-.05:w/2-.02,e1=e0+.07;X?K.solid(x+Math.min(p,q),x+Math.max(p,q),z+e0,z+e1,b0,b0+r*3+h):K.solid(x+e0,x+e1,z+Math.min(p,q),z+Math.max(p,q),b0,b0+r*3+h);}});
      return{run,n};
    }
    // a railing round an edge: points [x,z], h high; bars every `gap`
    rail(k,P,y,h,gap,t){h=h||1;gap=(gap||.13)*(PHONE&&(gap||.13)<.5?1.8:1);t=t||.022;const K=this.K;for(let i=0;i+1<P.length;i++){const [a,b]=[P[i],P[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(l/gap)),big=Math.max(1,Math.round(l/1.9));
      K.bar(k,a[0],y+h,a[1],b[0],y+h,b[1],.07,.05);if(gap<.9)K.bar(k,a[0],y+.1,a[1],b[0],y+.1,b[1],.04,.04);else K.bar(k,a[0],y+h*.52,a[1],b[0],y+h*.52,b[1],.05,.04);
      if(gap<.9)for(let j=1;j<n;j++){const u=j/n;K.bar(k,a[0]+(b[0]-a[0])*u,y+.1,a[1]+(b[1]-a[1])*u,a[0]+(b[0]-a[0])*u,y+h,a[1]+(b[1]-a[1])*u,t);}
      for(let j=0;j<=big;j++){const u=j/big,X=a[0]+(b[0]-a[0])*u,Z=a[1]+(b[1]-a[1])*u;K.bar(k,X,y,Z,X,y+h+.03,Z,.08);}
      K.solid(Math.min(a[0],b[0])-.04,Math.max(a[0],b[0])+.04,Math.min(a[1],b[1])-.04,Math.max(a[1],b[1])+.04,y,y+h);}}
    // a solid that lies along a round wall: 2h long, 2d thick, at the angle a, r out from the middle
    along(x,z,a,r,h,d,y0,y1){const K=this.K,s=Math.sin(a),c=Math.cos(a),X=x+s*r,Z=z+c*r,ex=Math.abs(c)*h+Math.abs(s)*d,ez=Math.abs(s)*h+Math.abs(c)*d,q=K.solid(X-ex,X+ex,Z-ez,Z+ez,y0,y1);
      return Object.assign(q,{yaw:K.ry+a,cx:(q.minX+q.maxX)/2,cz:(q.minZ+q.maxZ)/2,hw:h,hd:d});}
    // a round wall that stops a body: lengths along it (openings: [from, to] in turns)
    ring(x,z,r,t,y0,y1,open,step){const n=Math.max(12,Math.round(r*(step||5)));for(let i=0;i<n;i++){const u=(i+.5)/n;if((open||[]).some(([a,b])=>u>a&&u<b))continue;this.along(x,z,u*2*PI,r-t/2,r*Math.tan(PI/n)+.01,Math.max(.05,t/2),y0,y1);}}
    /* A ROUND WALL one can go inside: n flat lengths of it, r0 at the foot, r1 at the head (outside), t thick. holes: {i: [which lengths, 0 at +z,
       on towards +x], y0, y1, is: "win" | "open"} */
    roundWall(o){
      const {x,z,y0,y1,k}=o,n=o.n||24,t=o.t||.25,T=o.trim||"trim",K=this.K,R=(y,i)=>o.r0+((o.r1==null?o.r0:o.r1)-o.r0)*(y-y0)/(y1-y0)-i*t,P=(a,y,i)=>[x+Math.sin(a)*R(y,i),y,z+Math.cos(a)*R(y,i)];
      for(let j=0;j<n;j++){
        const a=(j-.5)/n*2*PI,b=(j+.5)/n*2*PI,m=j/n*2*PI,u=[Math.sin(a),0,Math.cos(a)],v=[Math.sin(b),0,Math.cos(b)],un=u.map(q=>-q),vn=v.map(q=>-q),mine=(o.holes||[]).filter(h=>h.i.includes(j)).sort((p,q)=>p.y0-q.y0);
        const stop=(p,q)=>{const c=R((p+q)/2,.5);this.along(x,z,m,c*Math.cos(PI/n),c*Math.sin(PI/n),t/2,p,q);};
        const part=(p,q)=>{if(q-p<.01)return;this.face(k,[P(a,p,0),P(b,p,0),P(b,q,0),P(a,q,0)],[Math.sin(m),0,Math.cos(m)],[u,v,v,u]);if(o.in)this.face(o.in,[P(a,p,1),P(b,p,1),P(b,q,1),P(a,q,1)],[-Math.sin(m),0,-Math.cos(m)],[un,vn,vn,un]);stop(p,q);};
        let y=y0;for(const h of mine){
          part(y,h.y0);y=h.y1;for(const [w,s] of [[h.y0,1],[h.y1,-1]])if(w>y0+.01||s<0)this.face(T,[P(a,w,-.03/t),P(b,w,-.03/t),P(b,w,1),P(a,w,1)],[0,s,0]);
          for(const [e,s] of [[a,j-1],[b,j+1]])if(!h.i.includes((s+n)%n)){const g=e===a?1:-1;this.face(T,[P(e,h.y0,-.03/t),P(e,h.y0,1),P(e,h.y1,1),P(e,h.y1,-.03/t)],[Math.cos(e)*g,0,-Math.sin(e)*g]);}
          if(h.is!=="open"){this.face("glass",[P(a,h.y0,.5),P(b,h.y0,.5),P(b,h.y1,.5),P(a,h.y1,.5)],[Math.sin(m),0,Math.cos(m)]);stop(h.y0,h.y1);const c=P(m,h.y0,.5),d=P(m,h.y1,.5);if(h.bar!==0){K.bar(T,...c,...d,.04);const e=(h.y0+h.y1)/2;K.bar(T,...P(a,e,.5),...P(b,e,.5),.04);}}
        }
        part(y,y1);
      }
    }
    // a band round it, r0..r1 and y0..y1, hollow; skip: the lengths (of n) it leaves out
    band(k,x,z,r0,r1,y0,y1,n,skip){for(let j=0;j<n;j++){if(skip&&skip.includes(j))continue;const a=(j-.5)/n*2*PI,b=(j+.5)/n*2*PI,m=j/n*2*PI,P=(q,r,y)=>[x+Math.sin(q)*r,y,z+Math.cos(q)*r],o=[Math.sin(m),0,Math.cos(m)];this.face(k,[P(a,r1,y0),P(b,r1,y0),P(b,r1,y1),P(a,r1,y1)],o);this.face(k,[P(a,r0,y1),P(b,r0,y1),P(b,r1,y1),P(a,r1,y1)],[0,1,0]);this.face(k,[P(a,r0,y0),P(b,r0,y0),P(b,r1,y0),P(a,r1,y0)],[0,-1,0]);}}
    // a round floor (with a round hole of r0): strips
    disc(x,z,r,y,r0){const n=Math.max(6,Math.round(r*2.2));for(let i=0;i<n;i++){const z0=-r+2*r*i/n,z1=-r+2*r*(i+1)/n,m=Math.max(Math.abs(z0),Math.abs(z1)),e=Math.sqrt(Math.max(0,r*r-Math.min(Math.abs(z0),Math.abs(z1))**2*.6-m*m*.4)),q=r0&&m<r0?Math.sqrt(r0*r0-m*m):0;if(q){this.K.plat(x-e,x-q,z+z0,z+z1,y);this.K.plat(x+q,x+e,z+z0,z+z1,y);}else this.K.plat(x-e,x+e,z+z0,z+z1,y);}}
    // one piece of a ring, between the angles a and b: seen and stood on
    wedge(k,x,z,r0,r1,a,b,y,t,under){
      const P=(q,R)=>[x+Math.sin(q)*R,y,z+Math.cos(q)*R];this.slab(k,[P(a,r0),P(a,r1),P(b,r1),P(b,r0)],t,under||k);
      const m=(a+b)/2,p=this.K.plat(0,1,0,1,y),R=(r0+r1)/2,c=this.w(x+Math.sin(m)*R,z+Math.cos(m)*R),e=this.w(x+Math.sin(m)*(R+1),z+Math.cos(m)*(R+1)),ux=e[0]-c[0],uz=e[1]-c[1],hl=(r1-r0)/2,hw=Math.max(.16,Math.abs(b-a)*r1*.53),X=Math.abs(ux)*hl+Math.abs(uz)*hw,Z=Math.abs(uz)*hl+Math.abs(ux)*hw;
      Object.assign(p,{minX:c[0]-X,maxX:c[0]+X,minZ:c[1]-Z,maxZ:c[1]+Z,obb:{cx:c[0],cz:c[1],ux,uz,hl,hw}});return p;
    }
    // a round floor, or the part of it between two angles (turns)
    fan(k,x,z,r0,r1,y,a0,a1,t,under){const n=Math.max(1,Math.round((a1-a0)*24));for(let i=0;i<n;i++)this.wedge(k,x,z,r0,r1,(a0+(a1-a0)*i/n)*2*PI,(a0+(a1-a0)*(i+1)/n)*2*PI,y,t,under);}
    /* STEPS ROUND A POST or up the inside of a round wall: from r0 to r1 (or r1(y)), `turns` of them, beginning at angle a0 (turns, 0 = +z) */
    winder(o){
      const {x,z,r0,r1,y0,y1,k}=o,n=Math.round((y1-y0)/(o.riser||.2)),da=o.turns*2*PI/n,r=(y1-y0)/n,K=this.K,base=(o.a0||0)*2*PI,T=o.t||.06;
      const far=typeof r1==="function"?r1:()=>r1;
      for(let i=0;i<n;i++){const a=base+da*i,b=a+da*1.12,y=y0+r*(i+1),r1=far(y),P=(q,R,h)=>[x+Math.sin(q)*R,h,z+Math.cos(q)*R];this.wedge(k,x,z,r0,r1,a,b,y,T,k);
        if(o.rail){const q=o.rail==="in"?r0+.05:r1-.05,s=P(a,q,y),t=P(a+da,q,y+r);K.bar(o.railKey||k,s[0],y+.92,s[2],t[0],y+r+.92,t[2],.05);if(i%2===0)K.bar(o.railKey||k,s[0],y,s[2],s[0],y+.92,s[2],.03);}}
      return n;
    }
    ladder(k,x,z,y0,y1,X){const K=this.K,d=.21;for(const s of [-1,1])X?K.bar(k,x,y0,z+s*d,x,y1,z+s*d,.05):K.bar(k,x+s*d,y0,z,x+s*d,y1,z,.05);for(let y=y0+.3;y<y1;y+=.3)X?K.bar(k,x,y,z-d,x,y,z+d,.03):K.bar(k,x-d,y,z,x+d,y,z,.03);}
    /* ---- PAINTED BOARDS: one picture a place. draw(x2d, w, h) in dots; lit: it burns by night ---- */
    board(x,y,z,w,h,yaw,draw,o){
      o=o||{};const id=o.lit?"L":"D",S=(this.B||(this.B={}))[id]||(this.B[id]={list:[],lit:0});S.lit=Math.max(S.lit,o.lit||0);S.clear=S.clear||o.clear;S.list.push({x,y,z,w,h,yaw,draw,px:o.px||(PHONE?64:128)});
    }
    boards(grp){
      for(const id in this.B||{}){
        const S=this.B[id],L=S.list.slice().sort((a,b)=>b.h*b.px-a.h*a.px);let W=PHONE?512:1024,Ht=256,ok=false;
        while(!ok){let x=2,y=2,row=0;ok=true;for(const q of L){q.pw=Math.min(W-4,Math.max(8,Math.round(q.w*q.px)));q.ph=Math.max(8,Math.round(q.h*q.px*q.pw/(q.w*q.px)));if(x+q.pw+2>W){x=2;y+=row+3;row=0;}q.X=x;q.Y=y;x+=q.pw+3;row=Math.max(row,q.ph);if(y+q.ph+2>Ht){ok=false;break;}}if(!ok){if(Ht<W)Ht*=2;else if(W<2048&&!PHONE)W*=2;else{for(const q of L)q.px*=.8;}}}
        const t=C.airfieldParts.canvasTex(W,Ht,x=>{for(const q of L){x.save();x.translate(q.X,q.Y);x.beginPath();x.rect(0,0,q.pw,q.ph);x.clip();q.draw(x,q.pw,q.ph);x.restore();}});t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.name="boards "+this.o.id;
        const P=[],N=[],U=[],I=[];for(const q of L){const c=Math.cos(q.yaw),s=Math.sin(q.yaw),o=P.length/3;for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){P.push(q.x+c*a*q.w/2,q.y+b*q.h/2,q.z-s*a*q.w/2);N.push(s,0,c);U.push((q.X+(a+1)/2*q.pw)/W,1-(q.Y+(1-b)/2*q.ph)/Ht);}I.push(o,o+1,o+2,o,o+2,o+3);}
        const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.Float32BufferAttribute(P,3));G.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));G.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));G.setIndex(I);
        const m=new THREE.MeshLambertMaterial(Object.assign({map:t,transparent:!!S.clear,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,name:"site-boards"},S.lit?{emissive:0xffffff,emissiveMap:t,emissiveIntensity:0}:{}));if(S.clear)m.depthWrite=false;if(S.lit&&C.airfieldParts.glow)C.airfieldParts.glow(m,0,S.lit);
        const o=new THREE.Mesh(G,m);o.name="boards";o.receiveShadow=true;o.matrixAutoUpdate=false;o.updateMatrix();grp.add(o);
      }
    }
    // a lamp of the town's: a pool on the ground, a real light when one is near, a point from far off
    lampAt(x,y,z){const p=this.w(x,z);F.lightAt&&F.lightAt(this.A,p[0],this.oy+y,p[1],0);}
    /* A ROOM THAT IS LIT BY NIGHT: its floor, its ceiling and its walls brightened by its lamps [x,y,z,strength], one mesh a place */
    light(x0,x1,y0,y1,z0,z1,lamps,c){this.rooms.push([x0,x1,y0,y1,z0,z1,lamps,c||[1,.76,.48]]);}
    lights(grp){
      if(!this.rooms.length)return;const P=[],K=[],I=[];
      for(const [x0,x1,y0,y1,z0,z1,L,c] of this.rooms){
        const plane=(o,u,v,n,lu,lv)=>{const g=PHONE?2:1,a=Math.max(2,Math.min(9/g|0,Math.round(lu/1.7/g))),b=Math.max(2,Math.min(9/g|0,Math.round(lv/1.5/g))),s=P.length/3;
          for(let j=0;j<=b;j++)for(let i=0;i<=a;i++){const p=[0,1,2].map(k=>o[k]+u[k]*lu*i/a+v[k]*lv*j/b+n[k]*.03);let e=0;for(const q of L){const d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],r=d[0]*d[0]+d[1]*d[1]+d[2]*d[2],k=(d[0]*n[0]+d[1]*n[1]+d[2]*n[2])/Math.sqrt(r+.01);e+=(q[3]||1)*(.25+.75*Math.max(0,k))*3.2/(r+2.4);}e=Math.min(.62,e*.42);P.push(...p);K.push(c[0]*e,c[1]*e,c[2]*e);if(i<a&&j<b){const w=s+j*(a+1)+i;I.push(w,w+1,w+a+2,w,w+a+2,w+a+1);}}};
        const X=x1-x0,Y=y1-y0,Z=z1-z0;plane([x0,y0,z1],[1,0,0],[0,0,-1],[0,1,0],X,Z);plane([x0,y1,z0],[1,0,0],[0,0,1],[0,-1,0],X,Z);plane([x0,y0,z0],[1,0,0],[0,1,0],[0,0,1],X,Y);plane([x1,y0,z1],[-1,0,0],[0,1,0],[0,0,-1],X,Y);plane([x0,y0,z1],[0,0,-1],[0,1,0],[1,0,0],Z,Y);plane([x1,y0,z0],[0,0,1],[0,1,0],[-1,0,0],Z,Y);
      }
      const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.Float32BufferAttribute(P,3));G.setAttribute("color",new THREE.Float32BufferAttribute(K,3));G.setIndex(I);
      const m=new THREE.Mesh(G,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,name:"site-light"}));
      m.name="room light";m.renderOrder=3;m.visible=false;m.userData.dynamic=true;m.matrixAutoUpdate=false;grp.add(m);LIT.push(m);
    }
    /* ---- FURNITURE: the city's own (city/furniture.js), into this house's one mesh; its seats are seats ---- */
    f(name,x,y,z,yaw,opts){
      const P=C.furnish&&C.furnish[name];if(!P)return null;const G0=C.CONFIG,whole=G0.FURNISH_SHAPES,row=name==="chair"||name==="table";      // (chairs come by the dozen: their pads are plain ones)
      const K=this.K,odd=(this.o.q||0)%2,ry=K.ry,c=K.c,s=K.s,key=(hex,oo)=>{const k=(oo&&oo.emissive!=null?"!":"#")+(hex||0).toString(16);if(!this.m[k])k[0]==="!"?this.glow(k,oo.emissive,oo.ei||.5):this.paint(k,hex);return k;};
      const box=(bx,by,bz,w,h,d,hex,oo)=>{
        const dx=bx-K.ox,dz=bz-K.oz,X=dx*c-dz*s,Z=dx*s+dz*c,Y=by-K.oy,W=odd?d:w,D=odd?w:d,S0=oo&&oo.furnShape,sh=S0&&S0.soft!=null&&row?{round:Math.min(.03,W*.3,h*.3,D*.3)}:S0,big=Math.max(W,h,D),less=big>=.45&&big<.8?.44/big:1,q=sh&&C.furnishShape?C.furnishShape(sh,W*less,h*less,D*less):null;      // (a chair's cushion is rounded no finer than a small one's)
        const R=q&&less===1&&!P.itemSize&&!q.attributes.position.isInterleavedBufferAttribute?boxy(q):null;if(R)K.box(key(hex,oo),X+R[0],Y+R[1],Z+R[2],R[3],R[4],R[5]);else if(q){const G=q.clone();G._shared=false;if(less<1)G.scale(1/less,1/less,1/less);G.translate(X,Y,Z);K.put(key(hex,oo),G);}else K.box(key(hex,oo),X,Y,Z,W,h,D);
        if(oo&&oo.solid)K.solid(X-W/2,X+W/2,Z-D/2,Z+D/2,(oo.y0==null?by-h/2:oo.y0)-K.oy,(oo.y1==null?by+h/2:oo.y1)-K.oy,{noStep:oo.noStep});return null;};
      const p=this.w(x,z);if(PHONE&&!/sofa|bed|armchair/.test(name))G0.FURNISH_SHAPES=false;                  // (a phone's chairs are the kit's plain ones)
      try{return name==="lamp"?P(p[0],K.oy+y,p[1],Object.assign({box},opts)):P(p[0],K.oy+y,p[1],(yaw||0)+ry,Object.assign({box},opts));}finally{G0.FURNISH_SHAPES=whole;}
    }
    // a seat of one's own making; keep: the name crew asks for it by
    seat(x,y,z,face,kind,cushion,keep){const p=this.w(x,z),r=C.propRegisterSeat?C.propRegisterSeat(p[0],this.oy+y,p[1],face+this.K.ry,kind||"chair",null,cushion==null?null:{cushion,floorBelow:0}):null;if(keep)this.keep(keep,r);return r;}
    keep(n,rec){const T=this.o.seats||(this.o.seats={});T[n]=rec&&rec.seats?rec.seats[0]&&rec.seats[0].rec:rec;return rec;}
    // a finished thing of world/propkit.js, foot at y; or lying along x or z, its middle at y
    model(name,o,x,y,z,ry,lie){const m=C.propModel(name,o);if(!m)return;const g=m.clone();if(ry)g.rotateY(ry);if(lie||name==="barrel")g.translate(0,-o.h/2,0);if(lie==="x")g.rotateZ(PI/2);if(lie==="z")g.rotateX(PI/2);g.translate(x,y,z);g.userData.tint=g.attributes.color.array;if(!this.m.asIs)this.paint("asIs",0xffffff);this.K.put("asIs",g);}
    // a piece somebody else made, with colours of its own (city/railstock.js): into the one mesh, seen from both sides
    tinted(G,x,y,z,ry){
      const c=G.attributes.color,q=G.attributes.position,N=G.attributes.normal,I=G.index,n=I?I.count:c.count,P=new Float32Array(n*6),M=new Float32Array(n*6),t=new Float32Array(n*6);
      for(let i=0;i<n;i++){const j=I?I.getX(i):i,r=n+(i-i%3)+2-i%3;for(const [o,s] of [[i,1],[r,-1]]){P[o*3]=q.getX(j);P[o*3+1]=q.getY(j);P[o*3+2]=q.getZ(j);M[o*3]=N.getX(j)*s;M[o*3+1]=N.getY(j)*s;M[o*3+2]=N.getZ(j)*s;t[o*3]=c.getX(j);t[o*3+1]=c.getY(j);t[o*3+2]=c.getZ(j);}}
      const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(P,3));g.setAttribute("normal",new THREE.BufferAttribute(M,3));if(ry)g.rotateY(ry);g.translate(x,y,z);g.userData.tint=t;if(!this.m.asIs)this.paint("asIs",0xffffff);this.K.put("asIs",g);
    }
    // one small thing many times over: parts [[geometry, 0xhex], ...] made one, set down at every [x, z, yaw, size, y]; card: a cut-out picture on it (the parts' own uv)
    scatter(parts,list,name,card){
      const P=[],N=[],K=[],U=[],col=new THREE.Color(),K0=this.K;for(const [G,hex] of parts){const g=G.index?G.toNonIndexed():G,p=g.attributes.position,n=g.attributes.normal;col.set(hex);for(let i=0;i<p.count;i++){P.push(p.getX(i),p.getY(i),p.getZ(i));N.push(n.getX(i),n.getY(i),n.getZ(i));if(card)U.push(g.attributes.uv.getX(i),g.attributes.uv.getY(i));const v=.86+.28*H(Math.round(p.getX(i)*40),Math.round(p.getY(i)*40),Math.round(p.getZ(i)*40));K.push(col.r*v,col.g*v,col.b*v);}}
      const G=new THREE.BufferGeometry();G.setAttribute("position",new THREE.Float32BufferAttribute(P,3));G.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));G.setAttribute("color",new THREE.Float32BufferAttribute(K,3));if(card)G.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));
      const m=new THREE.InstancedMesh(G,card||MANY||(MANY=Object.assign(new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,name:"site-many"}),{_shared:true})),list.length),d=new THREE.Object3D();
      list.forEach(([x,z,yaw,size,y],i)=>{const p=this.w(x,z);d.position.set(p[0],this.oy+(y||0),p[1]);d.rotation.set(0,(yaw||0)+K0.ry,0);d.scale.setScalar(size||1);d.updateMatrix();m.setMatrixAt(i,d.matrix);});
      m.name=name||"many";m.castShadow=!PHONE;m.receiveShadow=true;m.matrixAutoUpdate=false;m.computeBoundingSphere&&m.computeBoundingSphere();this.A.root.add(m);return m;
    }
    // the same hand at (x,y,z), q quarter turns round: things that stand this way or that
    sub(x,y,z,q){
      const S=this,c=[1,0,-1,0][q&3],s=[0,1,0,-1][q&3],X=(a,b)=>x+a*c+b*s,Z=(a,b)=>z-a*s+b*c;
      return{S,X,Z,yaw:(q&3)*PI/2,
        b(k,x0,x1,y0,y1,z0,z1,on){const p=X(x0,z0),r=X(x1,z1),u=Z(x0,z0),v=Z(x1,z1);S.b(k,Math.min(p,r),Math.max(p,r),y+y0,y+y1,Math.min(u,v),Math.max(u,v),on);},
        cyl(k,a,h,b,r0,r1,H,n,lie){const g=C.airfieldParts.round(r0,r1,H,n||12);if(lie==="x")g.rotateZ(PI/2);if(lie==="z")g.rotateX(PI/2);g.rotateY((q&3)*PI/2);g.translate(X(a,b),y+h,Z(a,b));S.K.put(k,g);},
        bar(k,a,h,b,a2,h2,b2,t,tt){S.K.bar(k,X(a,b),y+h,Z(a,b),X(a2,b2),y+h2,Z(a2,b2),t,tt);},
        rod(k,a,h,b,a2,h2,b2,r,n){S.K.rod(k,X(a,b),y+h,Z(a,b),X(a2,b2),y+h2,Z(a2,b2),r,n||6);},
        solid(x0,x1,z0,z1,y0,y1){const p=X(x0,z0),r=X(x1,z1),u=Z(x0,z0),v=Z(x1,z1);S.K.solid(Math.min(p,r),Math.max(p,r),Math.min(u,v),Math.max(u,v),y+y0,y+y1);},
        seat(a,h,b,kind,keep){return S.seat(X(a,b),y,Z(a,b),(q&3)*PI/2,kind||"bench",h,keep);},
        f(n,a,b,t,o){return S.f(n,X(a,b),y,Z(a,b),(q&3)*PI/2+(t||0),o);}};
    }
    // a fence: posts and rails along [x,z] points
    fence(k,P,h,rails,gap,y){y=y||0;for(let i=0;i+1<P.length;i++){const [a,b]=[P[i],P[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.round(l/(gap||2.6)));for(let j=0;j<=n;j++){const u=j/n,X=a[0]+(b[0]-a[0])*u,Z=a[1]+(b[1]-a[1])*u;this.K.box(k,X,y+h/2,Z,.13,h+.12,.13,H(X|0,Z|0,9)*.3);}for(let r=0;r<rails;r++){const hh=y+h*(r+1)/rails-.1;this.K.bar(k,a[0],hh,a[1],b[0],hh,b[1],.05,.13);}this.K.solid(Math.min(a[0],b[0])-.07,Math.max(a[0],b[0])+.07,Math.min(a[1],b[1])-.07,Math.max(a[1],b[1])+.07,y,y+h);}}
    // a roof that breaks once on its way up (a barn's): p the profile of one side, [[out, up], ...] from the eave to the ridge
    gambrel(o){const {x0,x1,z0,z1,y,p}=o,X=o.axis==="x",mid=X?(z0+z1)/2:(x0+x1)/2,a=(X?x0:z0)-(o.rake||.4),b=(X?x1:z1)+(o.rake||.4),t=o.t||.13,P=(u,h,v)=>X?[v,h,u]:[u,h,v];
      for(const s of [-1,1])for(let i=0;i+1<p.length;i++)this.slab(o.k,[P(mid+s*p[i][0],y+p[i][1]+t,a),P(mid+s*p[i][0],y+p[i][1]+t,b),P(mid+s*p[i+1][0],y+p[i+1][1]+t,b),P(mid+s*p[i+1][0],y+p[i+1][1]+t,a)],t,o.under);
      const w=o.half,Q=[[-w,0],[w,0]];const inn=p.filter(q=>q[0]<w-.01);for(const q of inn)Q.push([q[0],q[1]]);for(const q of inn.slice().reverse())if(q[0]>0)Q.push([-q[0],q[1]]);
      for(const [v,s] of [[X?x0:z0,-1],[X?x1:z1,1]])for(const [k,e] of [[o.gable,0],[o.gin||o.gable,.2]]){const d=s*(e?-1:1);this.face(k,Q.map(q=>P(mid+q[0],y+q[1],v-s*e)),X?[d,0,0]:[0,0,d]);}}
    chimney(k,x,z,y0,y1,w,d,cap){this.b(k,x-w/2,x+w/2,y0,y1,z-d/2,z+d/2,1);this.b(cap||k,x-w/2-.07,x+w/2+.07,y1,y1+.14,z-d/2-.07,z+d/2+.07);for(const s of [-1,1])this.K.cyl("pot",x,y1+.34,z+s*d*.2,.11,.13,.42,10);if(!this.m.pot)this.paint("pot",0x8d4a34);}
    // a barrel lying along x (or standing: up)
    barrel(x,y,z,r,l,lie){const q=1+Math.floor(H(x,z+y*3,91)*3);this.model("barrel",{r,h:l,n:q,staves:lie?14:16,stock:!!lie},x,y,z,q,lie);}
    bunk(x,y,z,q,levels){const P=this.sub(x,y,z,q),h=levels===1?.95:1.75;for(const a of [-.45,.45])for(const b of [-1,1])P.b("wood",a-.04,a+.04,0,h,b-.04,b+.04);for(let i=0;i<(levels||2);i++){const u=.32+i*.95;P.b("wood",-.46,.46,u,u+.1,-1,1,1);P.b("linen",-.42,.42,u+.1,u+.24,-.96,.96);P.b(i?"blanketB":"blanket",-.44,.44,u+.2,u+.27,-.975,.45);P.b("linen",-.32,.32,u+.24,u+.34,.58,.9);if(C.propRegisterBed){const w=this.w(P.X(0,0),P.Z(0,0)),d=this.K.dir(P.X(0,1)-P.X(0,0),P.Z(0,1)-P.Z(0,0));C.propRegisterBed(w[0],this.oy+y+u-.32,w[1],d[0],d[1],1.9,this.oy+y+u+.24,"bunk",null);}}for(const [k,c] of [["linen",0xd8d3c4],["blanket",0x6d2f2a],["blanketB",0x2f4458]])if(!this.m[k])this.paint(k,c);if(levels!==1)for(let i=0;i<4;i++)P.b("wood",.46,.5,.3+i*.36,.34+i*.36,.55,.95);}
    // what a kitchen has, along a wall: front to +z of its own
    stove(x,y,z,q){const P=this.sub(x,y,z,q);if(!this.m.cook)this.paints({cook:0x24262a,enam:0xd8d9d3,chrome:0xaeb3b7});P.b("enam",-.38,.38,.08,.9,-.32,.3,1);P.b("cook",-.38,.38,.9,.93,-.32,.3);P.b("cook",-.3,.3,.3,.66,.3,.312);P.b("chrome",-.3,.3,.71,.735,.325,.35);P.b("enam",-.38,.38,.93,1.12,-.32,-.26);for(const a of [-.19,.19])for(const b of [-.16,.14])P.cyl("chrome",a,.94,b,.1,.1,.02,12);for(let i=0;i<4;i++)P.cyl("cook",-.27+i*.18,.82,.315,.025,.025,.03,8,"z");}
    fridge(x,y,z,q,k){const P=this.sub(x,y,z,q);if(!this.m.enam)this.paints({enam:0xd8d9d3,chrome:0xaeb3b7});P.b(k||"enam",-.36,.36,.05,1.68,-.32,.3,1);P.b(k||"enam",-.35,.35,.07,1.18,.3,.34);P.b(k||"enam",-.35,.35,1.2,1.66,.3,.34);for(const [a,b] of [[.7,1.1],[1.26,1.5]])P.b("chrome",-.3,-.27,a,b,.34,.38);}
    cabinets(x,y,z,q,l,o){o=o||{};const P=this.sub(x,y,z,q),h=l/2,k=o.k||"cab",t=o.top||"slab";if(!this.m[k])this.paint(k,0xb9b196);if(!this.m[t])this.paint(t,0x6c5138);P.b("dkk",-h+.02,h-.02,0,.09,-.28,.24);if(!this.m.dkk)this.paint("dkk",0x26221d);P.b(k,-h,h,.09,.86,-.3,.28,1);P.b(t,-h-.02,h+.02,.86,.9,-.3,.32);const n=Math.max(1,Math.round(l/.55));for(let i=0;i<n;i++){const a=-h+l*i/n;P.b(k,a+.015,a+l/n-.015,.27,.83,.28,.3);P.b(k,a+.015,a+l/n-.015,.12,.255,.28,.3);P.b("knob",a+l/n/2-.05,a+l/n/2+.05,.76,.775,.3,.325);}if(!this.m.knob)this.paint("knob",0x8b8f92);
      if(o.sink!=null){P.b("knob",o.sink-.26,o.sink+.26,.895,.906,-.2,.2);P.b("dkk",o.sink-.22,o.sink+.22,.9,.908,-.16,.16);P.rod("knob",o.sink,.9,-.22,o.sink,1.14,-.22,.014);P.rod("knob",o.sink,1.14,-.22,o.sink,1.1,-.04,.012);}
      if(o.wall){P.b(k,-h,h,1.42,2.1,-.3,.02);for(let i=0;i<n;i++){const a=-h+l*i/n;P.b(k,a+.015,a+l/n-.015,1.44,2.08,.02,.04);P.b("knob",a+.05,a+.065,1.48,1.6,.04,.06);}}}
    toilet(x,y,z,q){const P=this.sub(x,y,z,q);if(!this.m.china)this.paints({china:0xe9e8e2,chrome:0xaeb3b7});P.cyl("china",0,.2,.12,.17,.12,.4,14);P.b("china",-.19,.19,.4,.43,-.12,.36);P.b("china",-.21,.21,.42,.8,-.32,-.12,1);P.b("china",-.23,.23,.8,.83,-.33,-.1);P.solid(-.2,.2,-.1,.36,0,.43);P.b("chrome",-.16,-.1,.7,.72,-.12,-.09);P.seat(0,.43,.12,"toilet");}
    basin(x,y,z,q){const P=this.sub(x,y,z,q);if(!this.m.china)this.paints({china:0xe9e8e2,chrome:0xaeb3b7});P.b("china",-.26,.26,.74,.86,-.22,.2,1);P.b("dkw",-.2,.2,.858,.864,-.14,.14);if(!this.m.dkw)this.paint("dkw",0xb9c0c2);P.rod("chrome",0,.86,-.18,0,1.0,-.18,.014);P.rod("chrome",0,1.0,-.18,0,.97,-.05,.012);P.rod("chrome",0,.4,-.05,0,.74,-.05,.02);P.b("chrome",-.24,.24,1.15,1.75,-.222,-.215);P.b("mirror",-.22,.22,1.17,1.73,-.215,-.21);if(!this.m.mirror)this.paint("mirror",0x9fb0b8);}
    // joinery: a counter one is served over (front +z), a desk with drawers, a case of shelves (front +z), a pew
    counter(x,y,z,q,l,o){o=o||{};const P=this.sub(x,y,z,q),h=l/2,H1=o.h||1.02,k=o.k||"wood",t=o.top||k,d=(o.deep||.62)/2;P.b(k,-h+.05,h-.05,0,.1,-d+.05,d-.07);P.b(k,-h,h,.1,H1-.05,-d,d-.03);P.solid(-h,h,-d,d,0,H1);P.b(t,-h-.05,h+.05,H1-.05,H1,-d-.03,d+.06);const n=Math.max(1,Math.round(l/.8));for(let i=0;i<=n;i++){const a=-h+l*i/n;P.b(k,Math.max(-h,a-.05),Math.min(h,a+.05),.1,H1-.05,d-.03,d);}for(const y0 of [.1,H1-.16])P.b(k,-h,h,y0,y0+.11,d-.03,d-.004);if(o.rail){P.rod(o.rail,-h,.2,d+.14,h,.2,d+.14,.022,8);for(let i=0;i<=n;i++)P.rod(o.rail,-h+l*i/n*.98+.01,.2,d+.14,-h+l*i/n*.98+.01,.2,d-.01,.014,6);}return P;}
    writingDesk(x,y,z,q,l,o){o=o||{};const P=this.sub(x,y,z,q),h=(l=l||1.5)/2,k=o.k||"wood",t=o.top||k;P.b(t,-h-.03,h+.03,.72,.76,-.38,.38);for(const s of o.one?[1]:[-1,1]){P.b(k,s<0?-h:h-.42,s<0?-h+.42:h,.05,.72,-.34,.34);for(let i=0;i<3;i++){P.b(k,(s<0?-h:h-.42)+.03,(s<0?-h+.42:h)-.03,.1+i*.205,.28+i*.205,-.355,-.34);P.b("knob",(s<0?-h:h-.42)+.17,(s<0?-h+.42:h)-.17,.18+i*.205,.2+i*.205,-.375,-.355);}}if(o.one)P.b(k,-h,-h+.05,0,.72,-.34,.34);P.b(k,-h,h,.25,.72,.3,.33);P.solid(-h,h,-.38,.38,0,.76);if(!this.m.knob)this.paint("knob",0x8b8f92);
      if(o.papers!==false){if(!this.m.paper)this.paint("paper",0xe4dfcf);for(let i=0;i<3;i++)P.b("paper",-.2+i*.34-.1,-.2+i*.34+.11,.76,.764+i*.004,-.2+i*.03,.1+i*.03);}
      if(o.lamp!==false){if(!this.m.brassy)this.paints({shadeG:0x2f5a40,brassy:0xa98a45});P.cyl("brassy",-h+.3,.77,.18,.08,.09,.02,12);P.rod("brassy",-h+.3,.77,.18,-h+.3,1.06,.18,.01);P.cyl("shadeG",-h+.3,1.1,.12,.05,.1,.3,10,"x");}return P;}
    // fill: "books" or a function(P, x0, x1, y, i) for every board
    shelves(x,y,z,q,l,h,o){o=o||{};const P=this.sub(x,y,z,q),w=l/2,k=o.k||"wood",d=o.d||.3,n=o.n||Math.max(2,Math.round(h/.38)),m=Math.max(1,Math.round(l/1)),e=(q&1);for(let i=0;i<=m;i++){const a=-w+(l-.04)*i/m;P.b(k,a,a+.04,0,h,-d/2,d/2);}P.b(k,-w,w,0,h,-d/2-.02,-d/2);P.b(k,-w-.03,w+.03,h,h+.06,-d/2-.02,d/2+.03);P.b(k,-w,w,0,.08,-d/2,d/2-.02);P.solid(-w,w,-d/2,d/2,0,h);
      for(let j=0;j<n;j++){const u=.08+(h-.1)*j/n;P.b(k,-w+.04,w-.04,u-.025,u,-d/2,d/2-.01);for(let i=0;i<m;i++){const a=-w+(l-.04)*i/m+.05,b=-w+(l-.04)*(i+1)/m-.01;if(typeof o.fill==="function")o.fill(P,a,b,u,j*m+i);else if(o.fill!==null){const b2=a+(b-a)*(.62+.38*H(i,j,x*7|0));const p=P.X(a,.02),r=P.X(b2,.02),u0=P.Z(a,.02),v=P.Z(b2,.02);const B={front:o.both?0:(q&3)===0||(q&3)===1?1:-1,top:u>1.5?0:1,big:o.big},s=j*7+i+(x*3|0)+(z*5|0);if(e)this.books(Math.min(u0,v),Math.max(u0,v),y+u,p,.2,s,1,B);else this.books(Math.min(p,r),Math.max(p,r),y+u,u0,.2,s,0,B);}}}return P;}
    pew(x,y,z,q,l,o){o=o||{};const P=this.sub(x,y,z,q),h=l/2,k=o.k||"wood";P.b(k,-h,h,.41,.46,-.24,.2,1);P.bar(k,-h,.72,-.27,h,.72,-.27,.05,.42);P.b(k,-h,h,.92,.97,-.33,-.25);P.solid(-h,h,-.32,-.22,0,.95);for(const a of [-h+.03,h-.03]){P.b(k,a-.03,a+.03,0,.62,-.3,.22);P.b(k,a-.03,a+.03,0,.95,-.32,-.24);P.b(k,a-.035,a+.035,.62,.66,-.3,.24);}const n=Math.max(1,Math.floor(l/.62));for(let i=0;i<n;i++)P.seat(-h+l*(i+.5)/n,.46,-.02,"bench",o.keep&&!i?o.keep:null);}
    // a clock: its dial painted (a board), its hands the game's own (core/clockface.js). z + is the way it looks; o: roman, lit, face, ink, range
    clock(x,y,z,yaw,r,o){
      o=o||{};const ink=o.ink||"#1d1c1a",face=o.face||"#efe9d8";
      this.board(x,y,z,r*2,r*2,yaw,(c,w)=>{const m=w/2;c.fillStyle=ink;c.beginPath();c.arc(m,m,m-1,0,7);c.fill();c.fillStyle=face;c.beginPath();c.arc(m,m,m*.94,0,7);c.fill();c.strokeStyle=ink;c.lineWidth=Math.max(1,m*.012);c.beginPath();c.arc(m,m,m*.88,0,7);c.stroke();c.fillStyle=ink;for(let i=0;i<60;i++){const a=i/60*2*PI;c.save();c.translate(m,m);c.rotate(a);c.fillRect(-m*(i%5?.006:.014),-m*.88,m*(i%5?.012:.028),m*(i%5?.03:.055));c.restore();}
        if(m>18){c.textAlign="center";c.textBaseline="middle";c.font="700 "+Math.round(m*(o.roman?.19:.22))+"px Georgia, serif";(o.roman?["XII","I","II","III","IIII","V","VI","VII","VIII","IX","X","XI"]:[12,1,2,3,4,5,6,7,8,9,10,11]).forEach((n,i)=>{const a=i/6*PI;c.save();c.translate(m+Math.sin(a)*m*.69,m-Math.cos(a)*m*.69);if(o.roman)c.rotate(a);c.fillText(String(n),0,0);c.restore();});}},{clear:1,lit:o.lit,px:o.px||(r<.4?200:128)});
      (this.dials=this.dials||[]).push({x,y,z,yaw,r,range:o.range||18,d1:o.off||Math.max(.02,r*.04),d2:(o.off||Math.max(.02,r*.04))*1.4,col:parseInt(ink.slice(1),16)});
    }
    /* STAIRS THAT GO ROUND IN A TOWER, x0..x1 by z0..z1 inside its walls: up the west wall to a landing in the corner, on along the front wall,
       and off at the other corner onto the floor above, which this lays with the well left out and railed. more: another round goes up from there */
    towerStair(o){
      const {x0,x1,z0,z1,y0,y1,k}=o,w=Math.max(.96,o.w||0),T=o.tread||k,m=(y0+y1)/2,run=Math.min(z1-z0-w-.82,o.run||4),rn=Math.min(x1-x0-2*w,o.run||4),fl=o.floor||T;
      this.stair({x:x0+w/2,z:z0+w+run,to:"z-",w,y0,y1:m,run,k,tread:T,rail:[0,1],riser:o.riser||.2});this.floor(T,x0,x0+w,z0,z0+w,m,.09);this.rail(k,[[x0+w,z0+w],[x0+w+.001,z0+w-.01]],m,.95,1.2);
      this.stair({x:x0+w,z:z0+w/2,to:"x+",w,y0:m,y1,run:rn,k,tread:T,rail:[0,1],riser:o.riser||.2});
      const e=x0+w+rn,h=y1-m<2.2?1.2:0;this.floor(fl,x0+w,x1,z0+w,z1,y1,.12,o.under);if(!h||z1-z0-w-h>.2)this.floor(fl,x0,x0+w,z0+w+h,z1,y1,.12,o.under);this.floor(fl,e,x1,z0,z0+w,y1,.12,o.under);
      this.rail(k,[[x0+w,z0+w+h],[x0+w,z0+w],[e,z0+w]],y1,.95,1.1);if(o.more)return;if(h)this.rail(k,[[x0,z0+w+h],[x0+w,z0+w+h]],y1,.95,1.1);else this.rail(k,[[x0,z0+w],[x0+w,z0+w]],y1,.95,1.1);
    }
    // the nation's flag, from a pole at (x,z), its head at y
    flag(x,z,y,fly){const p=this.w(x,z);if(C.flags&&C.flags.hand)C.flags.hand(this.A.root,{x:p[0]+.05,top:this.oy+y,z:p[1],fly:fly||1.5,id:C.flags.nationAt(p[0],p[1])});}
    // a lamp on a post
    lampPost(x,z,h,k){const K=this.K;K.cyl(k||"iron",x,h/2,z,.05,.08,h,8);K.cyl(k||"iron",x,.12,z,.13,.16,.24,10);K.cyl("lamp",x,h+.2,z,.17,.12,.4,12);K.cyl(k||"iron",x,h+.46,z,.03,.22,.14,12);K.solid(x-.1,x+.1,z-.1,z+.1,0,h);this.lampAt(x,h+.2,z);}
    // things people leave about: bottles, books, jars, crates, a clock
    /* a row of books from x0 to x1 (along: the row runs along z), standing at y. front: the side one sees, 1 or -1 (none: both); top: 0, too high to
       look down on; big: ledgers. Only what shows of each is drawn: its spine, its head, and as much of its side as its neighbour leaves */
    books(x0,x1,y,z,d,seed,along,o){
      o=o||{};const C5=[0x7a2e25,0x2f4a5e,0x3d5a3a,0x8a6a34,0x5b4630,0xc9bfa6,0x46324f],R=[],Q={},wide=PHONE?3:1;let x=x0,S=0,from=0;      // (they come in sets: S the first of one)
      for(let i=0;x<x1-.03;i++){if(!i||H(i,seed,6)>.62)S=i;const w=Math.min(x1-x,(o.big?.05+.055*H(S,seed,7):.026+.035*H(S,seed,7))*wide),h=o.big?.29+.012*Math.floor(5*H(S,seed,8)):.19+.018*Math.floor(6*H(S,seed,8));R.push([x,x+w-.003,H(i,seed,5)>.05||PHONE?h:0,Math.floor(H(S,seed,9)*7)]);x+=w;}
      const quad=(k,P,n)=>{const q=Q[k]||(Q[k]=[[],[]]),V=along?p=>[p[2],p[1],p[0]]:p=>p,N=V(n),L=P.map(V),a=L[1].map((v,j)=>v-L[0][j]),b=L[2].map((v,j)=>v-L[0][j]),up=(a[1]*b[2]-a[2]*b[1])*N[0]+(a[2]*b[0]-a[0]*b[2])*N[1]+(a[0]*b[1]-a[1]*b[0])*N[2]>0;for(const j of up?[0,1,2,0,2,3]:[0,2,1,0,3,2]){q[0].push(...L[j]);q[1].push(...N);}};
      R.forEach(([a,b,h,k],i)=>{if(!h)return;const t=y+h,p=z-d/2,q=z+d/2;for(const s of o.front?[o.front]:[-1,1]){const v=s<0?p:q;quad(k,[[a,y,v],[b,y,v],[b,t,v],[a,t,v]],[0,0,s]);}if(!i||R[i-1][2]!==h)from=a;if(o.top!==0&&!(R[i+1]&&R[i+1][2]===h))quad(5,[[from,t,p],[b,t,p],[b,t,q],[from,t,q]],[0,1,0]);
        for(const [u,j,s] of [[a,i-1,-1],[b,i+1,1]]){const m=R[j]?R[j][2]:0;if(h-m>.008)quad(k,[[u,y+m,p],[u,y+m,q],[u,t,q],[u,t,p]],[s,0,0]);}});
      for(const k in Q){const n="bk"+k,g=new THREE.BufferGeometry();if(!this.m[n])this.paint(n,C5[k]);g.setAttribute("position",new THREE.Float32BufferAttribute(Q[k][0],3));g.setAttribute("normal",new THREE.Float32BufferAttribute(Q[k][1],3));this.K.put(n,g);}
    }
    crate(x,y,z,w,h,d,ry){this.model("crate",{w,h,d,n:1+Math.floor(H(x,z+y*3,92)*3)},x,y,z,ry);this.K.solid(x-w/2,x+w/2,z-d/2,z+d/2,y,y+h);}
    drum(hex,x,z,y){this.model("drum",{hex,rust:.4,n:1+Math.floor(H(x,z,93)*3)},x,y,z,H(x,z,94)*6);this.K.solid(x-.3,x+.3,z-.3,z+.3,y,y+.88);}
    pendant(x,y,z,drop,k,lit){const K=this.K;K.rod(k||"iron",x,y,z,x,y-drop,z,.012,5);K.cyl(k||"iron",x,y-drop-.06,z,.05,.2,.14,12,0,0,true);K.cyl(lit||"lamp",x,y-drop-.12,z,.1,.12,.05,10);}
    lantern(x,y,z,k,lit){const K=this.K;K.box(k||"iron",x,y+.2,z,.22,.04,.22);K.box(lit||"lamp",x,y,z,.13,.26,.13);K.box(k||"iron",x,y-.16,z,.18,.04,.18);for(const a of [-1,1])for(const b of [-1,1])K.box(k||"iron",x+a*.075,y,z+b*.075,.018,.32,.018);}
    /* WHAT NOBODY CAN SEE is not drawn: the side of a box that lies wholly in another box or in a wall, or on the ground (on a phone
       the thin edges of boards and casings go too) */
    *hide(name,tired){
      const all=this.o.hulls||(this.o.hulls={}),B=[],G=new Map(),k3=(x,z)=>Math.floor(x)*4096+Math.floor(z),put=m=>{for(let i=Math.floor(m[0]);i<=Math.floor(m[1]);i++)for(let j=Math.floor(m[4]);j<=Math.floor(m[5]);j++){const k=i*4096+j,l=G.get(k);l?l.push(m):G.set(k,[m]);}};
      all[name]=this.hull;for(const k in all)for(const m of all[k])put(m);
      for(const k in this.K.bk){const m=this.m[k];if(!m||m.transparent||m.opacity<1||m.alphaTest)continue;for(const g of this.K.bk[k]){
        if(!g.index||g.index.count!==36||g.attributes.position.count!==24||g.userData.tint)continue;const p=g.attributes.position.array,b=[9e9,-9e9,9e9,-9e9,9e9,-9e9];for(let i=0;i<72;i++){const a=i%3*2;if(p[i]<b[a])b[a]=p[i];if(p[i]>b[a+1])b[a+1]=p[i];}
        let square=true;for(let i=0;i<72&&square;i++){const a=i%3*2;square=p[i]-b[a]<1e-4||b[a+1]-p[i]<1e-4;}if(square){B.push([g,b,k]);put(b);}}if(tired()){yield;tired(true);}}
      const e=.004,s=2e-4;for(let n=0;n<B.length;n++){const [g,b]=B[n],N=g.attributes.normal.array,I=g.index.array,L=[];
        for(let f=0;f<6;f++){const a=[0,1,2].find(i=>Math.abs(N[f*12+i])>.5),w=N[f*12+a]>0?1:0,d=b[a*2+w]+(w?e:-e),u=(a+1)%3*2,v=(a+2)%3*2,c=[(b[0]+b[1])/2,0,(b[4]+b[5])/2];c[a]=d;
          const gone=a===1&&!w&&d<.02||PHONE&&Math.min(b[u+1]-b[u],b[v+1]-b[v])<(this.cased&&this.cased.has(B[n][2])?.056:.028)&&b[a*2+1]-b[a*2]>.03||(G.get(k3(c[0],c[2]))||[]).some(o=>o!==b&&o[a*2]<d&&o[a*2+1]>d&&o[u]<=b[u]+s&&o[u+1]>=b[u+1]-s&&o[v]<=b[v]+s&&o[v+1]>=b[v+1]-s);if(!gone)for(let i=0;i<6;i++)L.push(I[f*6+i]);}
        if(L.length<36){g.setIndex(L);if(!L.length)g.userData.none=true;}if(!(n&63)&&tired()){yield;tired(true);}}
      for(const k in this.K.bk){const l=this.K.bk[k].filter(g=>!g.userData.none);if(l.length)this.K.bk[k]=l;else delete this.K.bk[k];}
    }
    // set down in one go, by whoever stands inside a slice already
    stand(name){const it=this.finish(name,()=>false);let r=it.next();while(!r.done)r=it.next();return r.value;}
    *finish(name,tired){
      if(!this.m.glass)this.m.glass=this.L.glass();
      for(const k in this.K.bk)if(!this.m[k])console.error("[site] no paint for "+k+" at "+this.o.id);
      yield* this.hide(name,tired);
      const o=this.o,K=this.K;K.beside=o.stood;K.tells=!!o.rooms&&name==="place "+o.id;      // (the rooms come later and know what the shell stands: a shelf's top lay in a sill's)
      const grp=yield* F.finishPaintSteps(K,this.m,this.flat,tired);o.stood=K.stood||null;grp.name=name;this.boards(grp);if(C.clock&&C.clock.hang)for(const q of this.dials||[])C.clock.hang(Object.assign({group:grp},q));yield;this.lights(grp);grp.updateMatrixWorld(true);return grp;
    }
  }
  const LIT=[];let MANY=null;
  if(C.onUpdate)C.onUpdate(41.89,()=>{
    if(!LIT.length)return;const n=Math.max(0,Math.min(1,((C.litAmount||0)-.1)/.6));
    for(let i=LIT.length-1;i>=0;i--){const m=LIT[i];if(!m.parent){LIT.splice(i,1);continue;}const on=n>0;if(m.visible!==on)m.visible=on;if(on&&m.userData.n!==n){m.userData.n=n;m.material.color.setScalar(n);}}
  });
  // letters, as wide as they may be and no wider
  F.lettering=(x,s,cx,cy,w,px,color,font,shade)=>{x.textAlign="center";x.textBaseline="middle";const f=font||"700 $px Rockwell, 'Roboto Slab', Georgia, serif",set=p=>{x.font=f.replace("$",Math.round(p));};set(px);const m=x.measureText(s).width||1;if(m>w)set(px*w/m);if(shade){x.fillStyle=shade;x.fillText(s,cx+Math.max(1,px*.05),cy+Math.max(1,px*.05));}x.fillStyle=color;x.fillText(s,cx,cy);};
  F.SiteHand=Hand;

  /* ---- UP THEY GO ---- */
  const never=()=>false,run=it=>{let r=it.next();while(!r.done)r=it.next();return r.value;};
  function raise(A,o){
    const odd=(o.q||0)%2,hx=(odd?o.d:o.w)/2,hz=(odd?o.w:o.d)/2,rect={minX:o.x-hx,maxX:o.x+hx,minZ:o.z-hz,maxZ:o.z+hz};
    const part=(fn,name)=>function*(){const S=new Hand(A,o),tired=C.pacer?C.pacer():never;S.tired=tired;const it=fn(S);if(it&&it.next)yield* it;yield;yield* S.finish(name,tired);};
    const shell=part(o.shell,"place "+o.id),rooms=o.rooms&&part(o.rooms,"inside "+o.id);
    if(C.sliceAt){C.sliceAt(rect,()=>run(shell()),{name:"place "+o.name,gen:shell,see:true});if(rooms)C.sliceAt(rect,()=>run(rooms()),{name:"inside "+o.name,gen:rooms,see:false,defer:true});}
    else{run(shell());if(rooms)run(rooms());}
    for(const [kind,list] of o.ground||[])F.patch&&F.patch(A.root,list.map(p=>p.path?Object.assign({},p,{path:p.path.map(q=>turn(o,q[0],q[1]))}):(q=>odd?{x:q[0],z:q[1],w:p.d,d:p.w}:{x:q[0],z:q[1],w:p.w,d:p.d})(turn(o,p.x,p.z))),kind);
    if(o.also)o.also(A,o);
  }
  // who works there: the same people every day, at their hours (locals.js)
  function crew(o){
    if(!C.cityStaffPost||!o.crew||!o.crew.length)return;const v="place:"+o.id;C.cityStaffVenue(v,{stations:o.crew.length,note:o.name});
    o.crew.forEach((q,i)=>{
      const p=turn(o,q.x,q.z),id=v+":"+(q.id||i),who=F.localPlan?F.localPlan(id,{id,town:o.town,job:q.job,tag:q.tag||"place",kind:q.kind||"place",hours:q.hours}):null;
      const opts=Object.assign({wealth:.4,aggr:.12,occlusion:!!q.in,floorY:(o.y||0)+(q.y||0)},q.gender?{gender:q.gender}:{},q.outfit?{outfit:q.outfit}:{},q.opts);
      C.cityStaffPost({venue:v,id,x:p[0],z:p[1],face:(q.face||0)+(o.q||0)*PI/2,near:q.near||120,far:q.far||220,job:q.job,archetype:q.archetype||"laborer",pose:q.pose||null,seat:q.seat?()=>(o.seats||{})[q.seat]||null:null,alive:()=>!who||!F.localOn||F.localOn(id),after:ped=>{if(who&&F.local)F.local(ped,who);},opts:F.same?F.same("local:"+id,opts):opts});
    });
  }
  F.sitesStand=C.steps(function*(A){for(const o of LIST){yield;raise(A,o);crew(o);}});
})(window.CBZ);
