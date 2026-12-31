/* A HOUSE WITH NO NAME ON IT, a long way up a track that is on no map. Every country has one, and says it has none.

   Above the ground: concrete, no window, a fence, lamps, more soldiers than such a house needs, one board that says NO ENTRY.
   Under it a ramp a lorry can take, a room with a man and a book in it, a steel door half a man thick, and behind that the
   gold: bars of four hundred ounces, laid like bricks, eight by twenty-four, forty high, block after block. A bar weighs twelve
   and a half kilos and is worth a million and a half dollars. Juniper has two hundred thousand of them.

     GETTING IN    the steel door above: the captain who stands before it has the key, or a charge. The one below: a charge, or the
                   man with the book, once nobody with a rifle is left in the room. Who rules the country walks in, and both open
     THE GUARDS    say it once, on the track. Inside the fence they count to four. Then they shoot, and lorries come
     THE BARS      four to a tray, both arms, fifty kilos. Trays go where crates go: a boot, a pickup's bed, a Longhauler
     SELLING IT    everybody knows whose stamp that is. The broker (gunrun.js) gives eight cents on the dollar and three million a day
     WHO LOSES IT  has nothing behind his money: his people hear of it, and so does the paper. Who takes a country takes its gold
     FINDING IT    ask in the town, ask the broker, or be the one who rules it

     F.goldhouse.sites[i]  { x, z, at(s, d), gate }     F.goldhouse.bars(i)      how many lie there
     F.goldhouse.live      the one that is built below    F.goldhouse.tip()       what the broker has to say of it
     F.goldhouse.stolen(i, n)                             F.goldhouse.open(what)  "door" | "vault" (checks)
   LOAD: after under.js, gunrun.js. Its ground: gold_plots.js. What stands on it from the first: F.goldStand (world.js)            */
(function(C){
  "use strict";
  const F=C&&C.frontier,G=F&&F.goldhouse,THREE=window.THREE;if(!G||!THREE||!C.addCarving)return;
  const g=C.game||{},{hypot,max,min,round,floor,ceil,sin,cos,abs,PI,sqrt}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[goldhouse]",e);return d;}},phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const Q=()=>F.realm,P=()=>C.player,me=()=>C.player&&C.player.pos,you=()=>C.city&&C.city.playerActor,D=(a,b)=>hypot(a.x-b.x,a.z-b.z),day=()=>C.dayCount?C.dayCount()|0:0,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),ok=m=>!!m&&!m.dead&&!m._gone&&!(m.ko>0),say=(m,t,s)=>!!(ok(m)&&F.speak&&F.speak(m,t,s||3)),note=(t,s)=>C.city&&C.city.note&&C.city.note(t,s||2.4),sfx=(n,v)=>C.sfx&&safe(()=>C.sfx(n,{volume:v||.8})),wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));};
  // ---------------------------------------------------------------- how much there is
  const OZ=3700,BAR=400*OZ,NL=8,NW=24,NH=40,BLOCK=NL*NW*NH,TOP=NL*NW;
  const book=()=>{const B=Q().book();return B.gold||(B.gold={});},row=i=>{const B=book();return B[i]||(B[i]={t:0,m:0});};
  // blocks of it: Juniper twenty-eight, the others by the size of the place; what a conqueror carried home is his (m)
  const own=i=>i?6+floor(H(i,3,0x901)*7)+(F.bases&&F.bases[i]&&F.bases[i].most>2?3:0):24,blocks=i=>max(0,min(28,own(i)+(row(i).m|0))),bars=i=>max(0,blocks(i)*BLOCK-row(i).t);
  const W={n:"gold",one:"gold",from:[],cost:0,worth:4*BAR,kg:50,eats:0,wares:0,how:"gold",burn:0,tone:0xffffff,arms:1,gold:1};if(F.GOODS)F.GOODS.gold=W;
  if(F.crates&&F.crates.looks)F.crates.looks.gold=T=>{T.box(0x3b3f42,0,.03,0,.56,.04,.4);for(const s of [-1,1]){T.box(0x2c3033,0,.09,s*.19,.56,.12,.02);T.box(0x2c3033,s*.27,.09,0,.02,.12,.4);}for(let k=0;k<4;k++){const z=-.13+k*.087;T.box(0xd9a029,0,.085,z,.46,.07,.076);T.box(0xf3c54e,0,.123,z,.43,.012,.058);}};
  function stolen(i,n){
    const q=Q(),v=n*BAR;q.stir(i,-min(30,8+n*.35));const m=q.money(i);if(m>0)q.pay(i,round(m*min(.45,.1+n*.006)));const p=C.polity&&C.polity.get?C.polity.get(q.id(i)):null;if(p)p.approval=max(0,(p.approval==null?50:p.approval)-min(18,4+n*.2));
    const much=v>=1e9?"$"+(v/1e9).toFixed(1)+" billion":"$"+round(v/1e6)+" million";wire("Thieves broke into "+q.short(i)+"'s gold vault and got away with "+n+" bars worth "+much+".");if(q.yours(i)&&C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:i?"Head of the treasury":"Treasury Secretary",text:"Somebody got into the gold vault outside "+q.short(i)+". We counted twice and we're "+n+" bars short, about "+much+". The press already has it. Did you know anything about this?",priority:2}));
    if(F.localNews){const d=day();F.localNews.push(["goldout_"+i,i,()=>day()<=d+6,"You hear about the gold? I went to the bank this morning to get my money out and there was a line around the block."]);}q.flags();save();}
  // who takes a country takes what lies under it
  F.realm.on.push((what,o)=>{if(what!=="taken"||!o)return;const n=ceil(blocks(o.i)*.6);if(n<1||o.by==null||o.by===o.i)return;row(o.i).m=(row(o.i).m|0)-n;row(o.by).m=(row(o.by).m|0)+min(n,28-min(28,blocks(o.by)));wire("Army trucks have moved "+Q().short(o.i)+"'s gold reserve to "+Q().short(o.by)+".");const L=G.live;if(L&&(L.i===o.i||L.i===o.by))L.stale=1;});

  // ================================================================ the house itself: seventeen, there from the first
  const RW=2.6,RH=4.2,SL=.27,DROP=10,RL=DROP/SL,G0=.02,GR=RL+9,HS=GR+1,HE=HS+27,GW=6,HW=11,HH=5.4,FY=-DROP,TOPY=5.8;     // ramp; the room with the book from RL to GR; the wall; the hall
  const deep=s=>s<=0?0:s>=RL?-DROP:-SL*s,U=F.under,CONC=[.7,.69,.65];
  let WIRE=null,BOARD=null,LAMP=null,STEEL=null,GOLD=null;
  const wires=()=>{if(WIRE)return WIRE;const t=U.canvas(128,128,x=>{x.clearRect(0,0,128,128);x.strokeStyle="#8d9293";x.lineWidth=2.6;for(let k=-1;k<9;k++){x.beginPath();x.moveTo(k*32-32,0);x.lineTo(k*32+96,128);x.moveTo(k*32+32,0);x.lineTo(k*32-96,128);x.stroke();}});return WIRE=new THREE.MeshLambertMaterial({map:t,transparent:true,alphaTest:.08,depthWrite:false,side:THREE.DoubleSide,name:"wire fence"});},
    board=()=>{if(BOARD)return BOARD;const t=U.canvas(256,192,x=>{x.fillStyle="#d8d4c6";x.fillRect(0,0,256,192);x.strokeStyle="#8e1f17";x.lineWidth=16;x.strokeRect(12,12,232,168);x.fillStyle="#1c1c1a";x.textAlign="center";x.font="800 62px 'Arial Narrow',Arial";x.fillText("NO",128,86);x.fillText("ENTRY",128,150);x.fillStyle="rgba(90,60,30,.25)";for(let k=0;k<40;k++)x.fillRect(H(k,1,7)*256,H(k,2,7)*192,2+H(k,3,7)*5,4+H(k,4,7)*26);});return BOARD=new THREE.MeshLambertMaterial({map:t,name:"no entry"});},
    lampM=()=>LAMP||(LAMP=new THREE.MeshBasicMaterial({color:0xfff2cf,name:"yard lamp"}));
  // metal is what it mirrors: a dark floor, a bright room over it, one lamp
  function metal(ramp,name){const t=U.canvas(256,256,x=>{const I=x.createImageData(256,256),d=I.data,at=v=>{v=max(0,min(.9999,v))*(ramp.length-1);const k=floor(v),f=v-k,a=ramp[k],b=ramp[k+1];return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];};for(let v=0;v<256;v++)for(let u=0;u<256;u++){const X=u/127.5-1,Y=1-v/127.5,r=hypot(X,Y),l=r>1?1/r:1,nx=X*l,ny=Y*l,nz=sqrt(max(0,1-nx*nx-ny*ny)),c=at(ny*.5+.5+.05*sin(nx*7)),s=Math.pow(max(0,nx*-.36+ny*.6+nz*.71),46)*.9,e=.72+.28*nz,k=(v*256+u)*4;for(let q=0;q<3;q++)d[k+q]=min(255,c[q]*e+s*255);d[k+3]=255;}x.putImageData(I,0,0);});t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;const m=new THREE.MeshMatcapMaterial({matcap:t,name});if(C.groundMaskExempt)C.groundMaskExempt(m);return m;}
  const GOLDR=[[46,24,4],[96,54,9],[150,92,18],[205,140,34],[248,196,78],[255,232,150],[236,178,62],[176,116,28]],STEELR=[[12,13,15],[30,33,35],[56,61,64],[84,90,94],[112,119,122],[168,175,177],[92,98,102],[58,63,66]];
  const steel=()=>{if(STEEL)return STEEL;STEEL=metal(STEELR,"vault steel");STEEL.map=U.canvas(256,256,x=>{x.fillStyle="#fff";x.fillRect(0,0,256,256);for(let k=0;k<900;k++){x.fillStyle="rgba("+(H(k,1,0x941)<.6?"0,0,0,":"255,255,255,")+(.03+H(k,2,0x941)*.09)+")";x.fillRect(H(k,3,0x941)*256,H(k,4,0x941)*256,30+H(k,5,0x941)*150,1);}});return STEEL;};
  function gold(){
    if(GOLD)return GOLD;const S=phone?512:1024,wall=(nx,ny,seed)=>{const t=U.canvas(S,S,x=>{const w=S/nx,h=S/ny;x.fillStyle="#2a1602";x.fillRect(0,0,S,S);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const v=.74+.26*H(i*3+seed,j*7,0x911),a=i*w+w*.035,e=j*h+h*.07,b=w*.93,c=h*.86,q=w*.045*(nx>12?1.6:.6),gr=x.createLinearGradient(0,e,0,e+c),k=n=>"rgb("+[255,250,240].map(z=>round(z*n*v)).join(",")+")";gr.addColorStop(0,k(1));gr.addColorStop(.16,k(.93));gr.addColorStop(.8,k(.74));gr.addColorStop(1,k(.42));x.fillStyle=gr;x.beginPath();x.moveTo(a+q,e);x.lineTo(a+b-q,e);x.lineTo(a+b,e+c);x.lineTo(a,e+c);x.fill();if(nx<12&&H(i+seed,j,0x912)<.6){x.fillStyle="rgba(50,26,2,.5)";x.fillRect(a+b*.42,e+c*.3,b*.16,c*.36);}}});t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;const m=metal(GOLDR,"gold laid in rows");m.map=t;return m;};
    const bar=new THREE.BoxGeometry(.243,.04,.074).toNonIndexed(),p=bar.attributes.position;for(let k=0;k<p.count;k++)if(p.getY(k)>0){p.setX(k,p.getX(k)*.93);p.setZ(k,p.getZ(k)*.8);}bar.computeVertexNormals();
    return GOLD={long:wall(NL,NH-1,1),end:wall(NW,NH-1,5),plain:metal(GOLDR,"gold bar"),bar,body:new THREE.BoxGeometry(NL*.25,(NH-1)*.04,NW*.08)};}

  function house(s){
    const g_=new THREE.Group(),X={conc:U.pile(),lamp:U.pile(),wire:U.pile(),board:U.pile()},i=s.i,cols=[],V=(a,y,d)=>{const q=s.at(a,d);return[q.x,y,q.z];},{face,box}=U.kit(X,V,()=>1,40),DK=[.3,.31,.32],put=(a,b,c,d,y0,y1,o)=>{const p=s.at(a,c),q=s.at(b,d),k=Object.assign({minX:min(p.x,q.x),maxX:max(p.x,q.x),minZ:min(p.z,q.z),maxZ:max(p.z,q.z),y0,y1,tag:"plot:"+i},o||{});cols.push(k);return k;},E=26,W9=9.5;
    // the block: a hole in its face, and nothing else to see on it
    for(const e of [-1,1]){face("conc",[0,-.6,e*RW],[0,0,e*(W9-RW)],[0,TOPY+.6,0],[-1,0,0],CONC,[0,0,(W9-RW)/6,1.07],40,1);face("conc",[0,-.6,e*W9],[E,0,0],[0,TOPY+.6,0],[0,0,e],CONC,[0,0,E/6,1.07],40,1);for(let k=0;k<5;k++)box("conc",2.4+k*5.2,-.6,e>0?W9:-W9-.5,3.2+k*5.2,TOPY-.5,e>0?W9+.5:-W9,[.62,.61,.58],1);
      box("conc",-1.1,-.4,e>0?RW:-RW-1,.1,RH+1,e>0?RW+1:-RW,[.76,.75,.71],1);put(0,E,e>0?RW:-W9,e>0?W9:-RW,-1,TOPY);put(-1.1,0,e>0?RW:-RW-1,e>0?RW+1:-RW,-1,RH+1);}
    face("conc",[0,RH,-RW],[0,0,2*RW],[0,TOPY-RH,0],[-1,0,0],CONC,[0,.7,.87,.26],40,1);face("conc",[E,-.6,-W9],[0,0,2*W9],[0,TOPY+.6,0],[1,0,0],CONC,[0,0,3.1,1.07],40,1);face("conc",[0,TOPY,-W9],[E,0,0],[0,0,2*W9],[0,1,0],[.58,.57,.54],null,40,1);box("conc",-1.5,RH+.1,-RW-1.2,.1,RH+.75,RW+1.2,[.66,.65,.62],1);
    for(const [a,b,c,d] of [[-.2,E+.2,-W9-.2,-W9+.35],[-.2,E+.2,W9-.35,W9+.2],[-.2,.35,-W9,W9],[E-.35,E+.2,-W9,W9]])box("conc",a,TOPY,c,b,TOPY+.7,d,[.64,.63,.6],1);
    for(const [a,d] of [[8,-4],[8,4],[18,-5],[18,2]]){box("conc",a-.7,TOPY,d-.7,a+.7,TOPY+1.1,d+.7,[.5,.51,.5],1);box("conc",a-.9,TOPY+1.1,d-.9,a+.9,TOPY+1.3,d+.9,DK,1);}box("conc",22,TOPY,6,22.12,TOPY+8,6.12,DK,1);for(let k=0;k<4;k++)box("conc",21.4,TOPY+4+k,6.03,22.7,TOPY+4.05+k,6.08,DK,1);
    put(0,E,-W9,W9,RH,TOPY);put(15.6,E,-RW,RW,-.2,RH);face("conc",[-24,.05,-3.6],[24,0,0],[0,0,7.2],[0,1,0],[.56,.55,.52],null,40,1);
    // the fence, its posts, three wires leaning out, a gap for a lorry with a block on either side of it
    const run=(a,c,b,d)=>{const l=hypot(b-a,d-c),n=round(l/4),ax=abs(b-a)>abs(d-c),o=ax?[0,0,c>0?1:-1]:[a>0?1:-1,0,0];face("wire",[a,.05,c],[b-a,0,d-c],[0,2.9,0],o,[1,1,1],[0,0,l*2.2,6.4],400,1);for(let k=0;k<=n;k++){const x=a+(b-a)*k/n,z=c+(d-c)*k/n;box("conc",x-.045,-.3,z-.045,x+.045,3,z+.045,[.42,.44,.45],1);box("conc",x+o[0]*.2-.03,3,z+o[2]*.2-.03,x+o[0]*.2+.03,3.4,z+o[2]*.2+.03,[.42,.44,.45],1);}
      for(let k=0;k<3;k++)box("conc",min(a,b)+o[0]*(.1+.1*k)-(ax?0:.012),3.06+k*.15,min(c,d)+o[2]*(.1+.1*k)-(ax?.012:0),max(a,b)+o[0]*(.1+.1*k)+(ax?0:.012),3.085+k*.15,max(c,d)+o[2]*(.1+.1*k)+(ax?.012:0),[.4,.42,.43],1);put(min(a,b)-.06,max(a,b)+.06,min(c,d)-.06,max(c,d)+.06,-.5,3.3,{seeThrough:true,fence:true});};
    run(-24,-25,-24,-4.4);run(-24,4.4,-24,25);run(34,-25,34,25);run(-24,-25,34,-25);run(-24,25,34,25);
    for(const [a,d] of [[-27.5,-4.6],[-27.5,4.6],[-34,4.8]]){box("conc",a-1.3,-.1,d-.45,a+1.3,.85,d+.45,[.72,.71,.67],1);put(a-1.3,a+1.3,d-.45,d+.45,-.5,.85);}
    // a hut for whoever stands at the gate, four masts, the boards
    box("conc",-22.6,-.1,5.4,-20.2,1.1,7.8,[.44,.47,.42],1);box("conc",-22.55,1.1,5.45,-20.25,2.1,7.75,[.1,.12,.13],1);box("conc",-22.9,2.1,5.1,-19.9,2.35,8.1,[.38,.4,.38],1);put(-22.6,-20.2,5.4,7.8,-.5,2.35);
    for(const [a,d] of [[-22,-23],[-22,23],[32,-23],[32,23]]){box("conc",a-.09,-.3,d-.09,a+.09,9,d+.09,[.4,.42,.42],1);const e=d>0?-1:1;box("conc",a-.6,9,d-.12,a+.6,9.12,d+.12,DK,1);for(const k of [-.45,.45])box("lamp",a+k-.2,8.72,d+e*.1-.16,a+k+.2,9,d+e*.1+.16,[1,1,1],1);put(a-.12,a+.12,d-.12,d+.12,-.5,9);}
    const sign=(q,fx,fz)=>{const l=hypot(fx,fz)||1,nx=fx/l,nz=fz/l,tx=-nz,tz=nx,y=F.height(q.x,q.z),T=X.board,c=[[-.8,1.3],[.8,1.3],[.8,2.5],[-.8,2.5]].map(([a,b])=>[q.x+tx*a,y+b,q.z+tz*a]),uv=[[1,0],[0,0],[0,1],[1,1]];for(const k of [0,1,2,0,2,3,0,2,1,0,3,2]){T.P.push(...c[k]);T.U.push(...uv[k]);T.K.push(1,1,1);T.N.push(nx,0,nz);}const K=X.conc;const pole=o=>{const a=new THREE.BoxGeometry(.08,2.6,.08).toNonIndexed(),p=a.attributes.position,n=a.attributes.normal;for(let k=0;k<p.count;k++){K.P.push(p.getX(k)+q.x+tx*o-nx*.05,p.getY(k)+y+1.2,p.getZ(k)+q.z+tz*o-nz*.05);K.U.push(0,0);K.K.push(.3,.31,.32);K.N.push(n.getX(k),n.getY(k),n.getZ(k));}a.dispose();};pole(-.6);pole(.6);};
    sign(s.at(-24.4,-6.6),-s.ux,-s.uz);const way=G.lane(s),a=way[way.length-1],b=way[way.length-2],l=hypot(a.x-b.x,a.z-b.z)||1,e={x:a.x-(a.x-b.x)/l*26,z:a.z-(a.z-b.z)/l*26};sign({x:e.x-(a.z-b.z)/l*5.4,z:e.z+(a.x-b.x)/l*5.4},a.x-b.x,a.z-b.z);
    const M={conc:U.mats().conc,wire:wires(),board:board(),lamp:lampM()};for(const k in X){if(!X[k].P.length)continue;const m=new THREE.Mesh(U.heap(X[k]),M[k]);m.name="plot "+k;m.castShadow=k==="conc";m.receiveShadow=k==="conc";m.userData.drawDist=k==="wire"?700:1500;if(k==="wire")m.renderOrder=2;g_.add(m);}
    g_.add(U.track(way));g_.name="a house with no name";g_.userData.keepFar=true;
    // two leaves of steel that go into the wall
    s.leaf=[-1,1].map(e=>{const w=RW+.12,m=new THREE.Mesh(new THREE.BoxGeometry(...(abs(s.ux)>.5?[.4,RH+.05,w]:[w,RH+.05,.4])),U.mats().steel);m.castShadow=m.receiveShadow=true;m.name="steel door";m.userData.dynamic=true;m.userData.drawDist=1500;g_.add(m);return{m,e,w};});
    s.bar=put(.1,.7,-RW,RW,-1,RH);s.cols=cols;s.g=g_;s.open=0;swing(s,0);return g_;}
  function swing(s,k){s.open=k;for(const f of s.leaf){const q=s.at(.4,f.e*(f.w/2+k*(RW+.06)));f.m.position.set(q.x,RH/2,q.z);f.m.updateMatrixWorld(true);}s.bar.y0=k>.6?1e5:-1;s.bar.y1=k>.6?1e5+1:RH;}
  if(U&&U.kit&&C.steps)F.goldStand=C.steps(function*(A){for(const s of G.sites)if(s){(A.root||C.scene).add(house(s));s.g.updateMatrixWorld(true);if(C.colliderAddMany)C.colliderAddMany(s.cols);else{for(const c of s.cols)C.colliders.push(c);if(C.markCollidersDirty)C.markCollidersDirty();}s.world=A;yield;}});

  // ================================================================ under it: built when somebody stands before the door
  function* build(i,L){
    const s=G.sites[i],M=U.mats(),X={wall:U.pile(),ceil:U.pile(),floor:U.pile(),plain:U.pile(),lamp:U.pile()},cols=L.cols,at=s.at,V=(a,y,d)=>{const q=at(a,d);return[q.x,y,q.z];},LAMPS=[],W1=[1,1,.97],YEL=[.86,.68,.16],DK=[.22,.23,.24],WARM=[1,.93,.78];
    for(let a=4;a<RL;a+=6)LAMPS.push([a,deep(a)+RH-.3,0,1.1]);for(const a of [RL+2.5,RL+6.5])for(const d of [-3,3])LAMPS.push([a,FY+RH-.3,d,1]);for(let a=HS+3;a<HE;a+=5.2)for(const d of [-7.2,-1.6,1.6,7.2])LAMPS.push([a,FY+HH-.3,d,1.15]);
    const room=a=>a<RL?0:a<GR+.5?1:2,lit=(a,y,d,n)=>{let v=.16;for(const l of LAMPS){const e=l[0]-a,f=l[1]-y,c=l[2]-d,r2=e*e+f*f+c*c;if(r2>190||room(l[0])===2!==(room(a)===2))continue;const r=sqrt(r2)+.01,k=(e*n[0]+f*n[1]+c*n[2])/r;v+=l[3]*(max(0,k)*.86+.14)*2.6/(2.6+r2);}return min(1.2,v);},{face,box,tube}=U.kit(X,V,lit),put=(a,b,c,d,y0,y1,o)=>{const p=at(a,c),q=at(b,d),k=Object.assign({minX:min(p.x,q.x),maxX:max(p.x,q.x),minZ:min(p.z,q.z),maxZ:max(p.z,q.z),y0,y1,tag:"plot:"+i},o||{});cols.push(k);return k;};
    // the ramp
    for(let a=0;a<RL;a+=4){const e=min(RL,a+4),y=deep(a),c=deep(e);face("floor",[a,y+G0,-RW],[e-a,c-y,0],[0,0,2*RW],[0,1,0],W1,[a/6,0,(e-a)/6,2*RW/6]);for(const d of [-1,1]){face("wall",[a,y-.05,d*RW],[e-a,c-y,0],[0,RH+.1,0],[0,0,-d],W1,[a/6,0,(e-a)/6,1]);face("plain",[a,y+.3,d*(RW-.25)],[e-a,c-y,0],[0,0,d*.25],[0,1,0],YEL);face("plain",[a,y,d*(RW-.25)],[e-a,c-y,0],[0,.3,0],[0,0,-d],YEL);}face("ceil",[a,y+RH,-RW],[e-a,c-y,0],[0,0,2*RW],[0,-1,0],[.8,.8,.8]);}
    for(let a=2;a<RL;a+=1.1)face("plain",[a,deep(a)+G0+.012,-RW+.4],[.12,-.12*SL,0],[0,0,2*RW-.8],[0,1,0],[.34,.35,.35]);yield;
    // the room with the book
    face("floor",[RL,FY+G0,-GW],[GR-RL,0,0],[0,0,2*GW],[0,1,0],W1,null,1.6);face("ceil",[RL,FY+RH,-GW],[GR-RL,0,0],[0,0,2*GW],[0,-1,0],[.75,.75,.75]);for(const d of [-1,1]){face("wall",[RL,FY,d*GW],[GR-RL,0,0],[0,RH,0],[0,0,-d],W1,[0,0,1.5,1],1.7);face("wall",[RL,FY,d*RW],[0,0,d*(GW-RW)],[0,RH,0],[1,0,0],W1,[0,0,.6,1],1.7);}
    // the wall the door is in: a hole three metres square, a ring of steel before it
    const DW=1.55,DH=3.1;for(const [a,n,w] of [[GR,-1,GW],[HS,1,HW]]){const h=n<0?RH:HH;for(const d of [-1,1])face(n<0?"wall":"ceil",[a,FY,d*DW],[0,0,d*(w-DW)],[0,h,0],[n,0,0],W1,[0,0,(w-DW)/6,1],1.7);face(n<0?"wall":"ceil",[a,FY+DH,-DW],[0,0,2*DW],[0,h-DH,0],[n,0,0],W1,[0,.7,.5,.3],1.7);}for(const d of [-1,1])face("plain",[GR,FY,d*DW],[1,0,0],[0,DH,0],[0,0,-d],[.6,.62,.63]);face("plain",[GR,FY+DH,-DW],[1,0,0],[0,0,2*DW],[0,-1,0],[.5,.52,.53]);face("plain",[GR-.6,FY+G0+.03,-1.3],[2.2,0,0],[0,0,2.6],[0,1,0],[.4,.42,.43]);yield;
    // the hall
    face("floor",[HS,FY+G0,-HW],[HE-HS,0,0],[0,0,2*HW],[0,1,0],W1,null,1.7);yield;face("ceil",[HS,FY+HH,-HW],[HE-HS,0,0],[0,0,2*HW],[0,-1,0],[.7,.68,.62],null,2.2);for(const d of [-1,1])face("wall",[HS,FY,d*HW],[HE-HS,0,0],[0,HH,0],[0,0,-d],WARM,[0,0,4.5,1],1.8);face("wall",[HE,FY,-HW],[0,0,2*HW],[0,HH,0],[-1,0,0],WARM,[0,0,3.6,1],1.8);yield;
    for(let a=HS+.1;a<HE;a+=5.2){for(const d of [-1,1])box("ceil",a,FY,d>0?HW-.5:-HW,a+.6,FY+HH,d>0?HW:-HW+.5,[.9,.86,.76]);box("ceil",a,FY+HH-.5,-HW,a+.6,FY+HH,HW,[.72,.69,.6]);}for(const d of [-1,1]){face("plain",[HS+.6,FY+G0+.012,d*2.2],[HE-HS-2,0,0],[0,0,d*.1],[0,1,0],YEL,null,3);tube("plain",HS+.2,HE-.2,FY+HH-.75,d*10.2,.14,[.55,.57,.58],8);}
    for(const l of LAMPS){const [a,y,d]=l;box("lamp",a-(room(a)===2?.08:.6),y+.08,d-(room(a)===2?.9:.09),a+(room(a)===2?.08:.6),y+.16,d+(room(a)===2?.9:.09),[1,.95,.82],1.15);}
    // his table, his lamp, the book, a scale, the tray cart
    const tb=RL+3.4;box("plain",tb-.5,FY+.74,3.2,tb+.5,FY+.8,5.2,[.4,.28,.17]);for(const a of [-.42,.42])for(const d of [3.28,5.12])box("plain",tb+a-.03,FY,d-.03,tb+a+.03,FY+.74,d+.03,[.2,.17,.13]);box("plain",tb-.24,FY+.8,3.8,tb+.2,FY+.86,4.4,[.45,.12,.1]);box("plain",tb-.2,FY+.86,3.84,tb+.16,FY+.875,4.36,[.9,.88,.8]);box("plain",tb+.3,FY+.8,4.8,tb+.34,FY+1.2,4.84,DK);box("lamp",tb+.1,FY+1.18,4.72,tb+.36,FY+1.24,4.92,[1,.85,.5],1.2);put(tb-.5,tb+.5,3.2,5.2,FY-.2,FY+.9);
    box("plain",tb-.2,FY,-5.4,tb+.6,FY+.9,-4.6,DK);box("plain",tb-.3,FY+.9,-5.5,tb+.7,FY+.94,-4.5,[.6,.62,.63]);box("plain",tb+.55,FY+.94,-5.05,tb+.6,FY+1.5,-4.95,DK);box("plain",tb+.4,FY+1.4,-5.2,tb+.62,FY+1.72,-4.8,[.8,.8,.74]);put(tb-.3,tb+.7,-5.5,-4.5,FY-.2,FY+1);yield;
    const grp=new THREE.Group();grp.name="what lies under it";grp.userData.dynamic=true;for(const k in X){if(!X[k].P.length)continue;const m=new THREE.Mesh(U.heap(X[k]),M[k]);m.name="vault "+k;grp.add(m);yield;}
    // ---- the gold
    const Gd=gold(),n=blocks(i),R_=row(i),BK=[],top=new THREE.InstancedMesh(Gd.bar,Gd.plain,max(1,n*TOP)),body=new THREE.InstancedMesh(Gd.body,[Gd.long,Gd.long,Gd.plain,Gd.plain,Gd.long,Gd.long],max(1,n)),pal=[],m4=new THREE.Matrix4(),rot=new THREE.Matrix4().makeBasis(new THREE.Vector3(s.ux,0,s.uz),new THREE.Vector3(0,1,0),new THREE.Vector3(s.vx,0,s.vz)),col=new THREE.Color(),h0=(NH-1)*.04+.1;
    // (its narrow faces show the ends, its long ones the sides)
    body.material=[Gd.end,Gd.end,Gd.plain,Gd.plain,Gd.long,Gd.long];
    for(let k=0;k<n;k++){const j=k>>2,e=k&1?1:-1,d=e*(k&2?7.3:3.7),a=HS+4+j*3.4,q=at(a,d);BK.push({a,d,x:q.x,z:q.z,y:FY,k,left:[]});m4.copy(rot).setPosition(q.x,FY+.1+(NH-1)*.02,q.z);body.setMatrixAt(k,m4);col.setScalar(.9+.1*H(k,i,0x921));body.setColorAt(k,col);pal.push([a,d]);put(a-1.02,a+1.02,d-.98,d+.98,FY-.2,FY+1.72);}
    for(const b of BK){for(let x=0;x<NL;x++)for(let z=0;z<NW;z++){const id=b.k*TOP+x*NW+z,gone=H(id,i,0x922)<.05,da=-NL*.125+.125+x*.25+(H(id,1,0x923)-.5)*.006,dd=-NW*.04+.04+z*.08,q=at(b.a+da,b.d+dd);if(gone)m4.makeScale(0,0,0);else{m4.copy(rot);m4.setPosition(q.x,FY+h0+.02,q.z);b.left.push(id);}top.setMatrixAt(id,m4);col.setScalar(.84+.16*H(id,2,0x924));top.setColorAt(id,col);}yield;}
    // what is gone already is gone from the first blocks
    L.blocks=BK;L.top=top;let out=R_.t;for(const b of BK){while(out>0&&b.left.length){hide(L,b);out--;}if(out<=0)break;}
    for(const m of [body,top]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;m.computeBoundingSphere();m.name="gold";grp.add(m);}top.userData.noMerge=body.userData.noMerge=true;
    const px=U.pile(),pk=U.kit({p:px},V,lit);for(const [a,d] of pal){pk.box("p",a-1.05,FY,d-1,a+1.05,FY+.1,d+1,[.34,.26,.17]);}if(px.P.length)grp.add(new THREE.Mesh(U.heap(px),M.plain));
    // how many there are, in chalk, on the wall at the end
    {const t=U.canvas(1024,384,x=>{x.fillStyle="#24302b";x.fillRect(0,0,1024,384);x.fillStyle="rgba(230,235,225,.05)";for(let k=0;k<60;k++)x.fillRect(H(k,1,9)*1024,H(k,2,9)*384,60+H(k,3,9)*200,2+H(k,4,9)*12);x.fillStyle="#dfe3d8";x.textAlign="center";x.font="600 150px Georgia,serif";x.fillText(bars(i).toLocaleString("en-US"),512,190);x.font="400 54px Georgia,serif";x.fillText("counted, day "+max(1,day()-(day()+i)%7),512,300);}),m=new THREE.MeshBasicMaterial({map:t,name:"the count"});if(C.groundMaskExempt)C.groundMaskExempt(m);const o=new THREE.Mesh(new THREE.PlaneGeometry(5.6,2.1),m),q=at(HE-.06,0);o.position.set(q.x,FY+3.4,q.z);o.rotation.y=Math.atan2(-s.ux,-s.uz);o.userData.own=true;grp.add(o);}
    // ---- the door: a plug of steel on one hinge, bolts all round it, a wheel
    const St=steel(),door=new THREE.Group(),cyl=(r,r2,h,x,seg)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(r,r2,h,seg||48),St);c.rotation.z=PI/2;c.position.x=x;return c;},R0=1.74;door.add(cyl(R0+.16,R0+.16,.22,-.16),cyl(R0-.05,R0-.1,.62,.26),cyl(R0*.62,R0*.7,.1,-.3),cyl(.24,.24,.34,-.42,24));
    for(let k=0;k<16;k++){const a=k/16*PI*2,b=cyl(.075,.075,.3,.3,12);b.rotation.set(a,0,0);b.position.set(.3,cos(a)*(R0-.02),sin(a)*(R0-.02));door.add(b);const r=cyl(.055,.055,.08,-.29,10);r.position.y=cos(a)*(R0+.04);r.position.z=sin(a)*(R0+.04);door.add(r);}
    const wheel=new THREE.Group(),ring=new THREE.Mesh(new THREE.TorusGeometry(.46,.036,10,40),St);ring.rotation.y=PI/2;wheel.add(ring);for(let k=0;k<5;k++){const a=k/5*PI*2,p=new THREE.Mesh(new THREE.CylinderGeometry(.026,.026,.62,10),St);p.position.set(0,cos(a)*.31,sin(a)*.31);p.rotation.x=a;wheel.add(p);}wheel.position.x=-.62;door.add(wheel);
    const frame=new THREE.Mesh(new THREE.RingGeometry(R0-.02,2.4,56),St),fq=at(GR-.03,0);frame.position.set(fq.x,FY+R0,fq.z);frame.rotation.y=Math.atan2(-s.ux,-s.uz);grp.add(frame);
    const pivot=new THREE.Group(),pq=at(GR-.12,R0+.3);pivot.position.set(pq.x,FY+R0,pq.z);pivot.rotation.y=Math.atan2(-s.uz,s.ux);door.position.set(0,0,-(R0+.3));pivot.add(door);const hinge=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,2.3,16),St);hinge.position.set(pq.x,FY+R0,pq.z);grp.add(hinge,pivot);L.pivot=pivot;L.yaw=pivot.rotation.y;L.wheel=wheel;L.bolt=put(GR-.2,GR+.5,-DW,DW,FY-.2,FY+DH);L.wing=put(GR-3.6,GR-.1,R0+.1,R0+.9,1e5,1e5+1);
    L.g=grp;(C.city&&C.city.arena&&C.city.arena.root||C.scene).add(grp);grp.updateMatrixWorld(true);yield;
    // ---- solid, and hollow
    for(const d of [-1,1]){put(15.6,RL,d>0?RW:-RW-1,d>0?RW+1:-RW,-DROP-1,-.3);put(RL,GR,d>0?GW:-GW-1,d>0?GW+1:-GW,FY-1,FY+RH);put(RL-.6,RL,d>0?RW:-GW,d>0?GW:-RW,FY-1,FY+RH);put(GR,HS,d>0?DW:-HW,d>0?HW:-DW,FY-1,FY+HH);put(HS,HE,d>0?HW:-HW-1,d>0?HW+1:-HW,FY-1,FY+HH);}put(GR,HS,-DW,DW,FY+DH,FY+HH);put(HE,HE+1,-HW,HW,FY-1,FY+HH);for(let a=HS+.1;a<HE;a+=5.2)for(const d of [-1,1])put(a,a+.6,d>0?HW-.5:-HW,d>0?HW:-HW+.5,FY-.5,FY+HH);
    if(C.colliderAddMany)C.colliderAddMany(cols);else{for(const c of cols)C.colliders.push(c);if(C.markCollidersDirty)C.markCollidersDirty();}
    const ax=abs(s.ux)>.5,ls=(x,z)=>L.where({x,z})[0],base={dry:true,owner:"goldhouse",mode:"city"},cut=(a,b,w,o)=>{const p=at(a,0),q=at(b,0),c=C.addCarving(Object.assign({kind:"box",cx:(p.x+q.x)/2,cz:(p.z+q.z)/2,hw:ax?(b-a)/2+.05:w,hd:ax?w:(b-a)/2+.05,yaw:0},base,o));L.carves.push(c);return c;};
    cut(0,RL,RW,{y0:FY,y1:RH,open:true,floorFn:(x,z)=>deep(ls(x,z)),roofFn:(x,z)=>deep(ls(x,z))+RH});cut(RL,GR,GW,{y0:FY,y1:FY+RH,open:false});cut(GR,HS,DW,{y0:FY,y1:FY+DH,open:false});cut(HS,HE,HW,{y0:FY,y1:FY+HH,open:false});
    for(let a=3.6;a<15;a+=2.9){const q=at(a,0);L.holes.push({x:q.x,z:q.z,r:3.7,y:0});}
    turn(L,L.v);L.ready=true;}
  function hide(L,b){const id=b.left.pop();if(id==null)return false;L.top.setMatrixAt(id,new THREE.Matrix4().makeScale(0,0,0));L.top.instanceMatrix.needsUpdate=true;return true;}
  function turn(L,k){L.v=k;if(!L.pivot)return;const e=k*k*(3-2*k);L.pivot.rotation.y=L.yaw+e*1.75*(L.tilt?1.05:1);if(L.tilt)L.pivot.rotation.z=.06;L.pivot.updateMatrixWorld(true);const o=k>.55;L.bolt.y0=o?1e5:FY-.2;L.bolt.y1=o?1e5+1:FY+3.1;L.wing.y0=o?FY-.2:1e5;L.wing.y1=o?FY+3.6:1e5+1;}
  function begin(i){
    const s=G.sites[i],r=row(i),d=day(),L=G.live={i,s,cols:[],carves:[],holes:[],blocks:[],men:[],below:[],rigs:[],ready:false,v:r.b!=null&&d-r.b<4?1:0,tilt:r.b!=null&&d-r.b<4,door:r.d!=null&&d-r.d<4,key:false,hot:0,warn:0,out:0,where:v=>[(v.x-s.x)*s.ux+(v.z-s.z)*s.uz+5,(v.x-s.x)*s.vx+(v.z-s.z)*s.vz]};L.under=v=>{const [a,b]=L.where(v);return v.y<-1&&a>0&&a<HE+1&&abs(b)<HW+1;};
const it=build(i,L);if(C.inPieces)L.job=C.inPieces((function*(){for(const v of it){if(L.dead)return;yield v;}})(),{name:"what lies under it",soon:true});else for(;!it.next().done;);return L;}
  function drop(L){
    L.dead=true;if(L.job&&!L.job.done)L.job.drop();if(L.out)settle(L);for(const m of L.men.concat(L.below,[L.keeper]))if(m&&!m.dead){m.rage=null;if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m));}for(const r of L.rigs)F.convoy.leave(r,null);for(const c of L.carves)C.removeCarving(c);
    if(C.colliderRemoveMany)C.colliderRemoveMany(L.cols);else{const S=new Set(L.cols);for(let k=C.colliders.length-1;k>=0;k--)if(S.has(C.colliders[k]))C.colliders.splice(k,1);if(C.markCollidersDirty)C.markCollidersDirty();}
    if(L.g){L.g.removeFromParent();L.g.traverse(m=>{if(m.isInstancedMesh)m.dispose();else if(m.geometry)m.geometry.dispose();if(m.userData.own){m.material.map.dispose();m.material.dispose();}});}swing(L.s,0);if(G.live===L)G.live=null;}

  // ================================================================ who is there
  const mine=i=>{const q=Q();return q.yours(i);},by=i=>{const r=Q().row(i);return r.over!=null?r.over:i;},V=()=>F.convoy;
  function people(L){
    const s=L.s,p=me(),d=D(s,p),i=L.i,out=Math.atan2(-s.ux,-s.uz);if(!F.soldier||L.hot||L.fallen===day())return;
    if(L.men.length<(phone?4:8)&&d>70){const POSTS=[[-1.6,3.4,out],[-1.6,-3.4,out],[-23,4,out],[-23,-4,out],[30,-20,-out],[30,20,-out],[-18,-20,out],[-18,20,out]].slice(0,phone?4:8);POSTS.forEach(([a,b,f],k)=>{if(L.men.some(m=>m._goldPost===k))return;const q=s.at(a,b);q.face=f;if(C.npcMintSafe&&!C.npcMintSafe(q.x,q.z,30))return;const H_=L.H||(L.H=[]),m=safe(()=>F.soldier(by(i),q,{pieces:true,hp:150},H_[k]||(H_[k]={})),null);if(!m)return;m.staffPost={x:q.x,z:q.z,face:f};m._goldPost=k;if(!k)m._goldKey=1;L.men.push(m);});}
    // a truck with a gun on it, its nose to the gate
    if(!L.truck&&!phone&&d>95&&F.convoy&&d<260){L.truck=1;const q=s.at(-9,15);if(!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:1.4,z:q.z})){const r=safe(()=>V().rig(by(i),q,Math.atan2(-s.ux,-s.uz),{gun:1,men:2}),null);if(r)L.rigs.push(r);}}
    if(L.ready&&(!L.below.length||L.inn)&&!L.under(p)&&s.open<.05){const H_=L.inn||(L.inn=[{},{},{}]),inn=[[RL+1.2,-4.4,0],[RL+7,-3.4,0],[RL+7,3.6,0]].slice(0,phone?2:3);let due=false;for(const [k,[a,b]] of inn.entries()){if(H_[k].in)continue;const q=s.at(a,b);q.face=out;const m=safe(()=>F.soldier(by(i),q,{pieces:true,hp:150,allowVisibleSpawn:true},H_[k]),null);if(!m){due=due||!!H_[k].J;continue;}H_[k].in=1;sink(m,q);m.staffPost={x:q.x,z:q.z,face:out};L.below.push(m);}
      if(due)return;
      const q=s.at(RL+4.5,4.3),kH=L.kH||(L.kH={}),k=safe(()=>(C.cityPostSoon?C.cityPostSoon.bind(null,kH):C.cityPostNpc)(q.x,q.z,{src:"goldhouse",kind:"civilian",archetype:"professional",job:"keeper",outfit:"suit",gender:H(i,4,0x931)<.5?"f":"m",aggr:0,hp:90,wealth:.3,behavior:"flee",allowVisibleSpawn:true}),null);if(!k&&kH.J)return;L.inn=null;if(k){sink(k,q);k.staffPost={x:q.x,z:q.z,face:Math.atan2(-s.vx,-s.vz)};k.controlled=true;L.keeper=k;}}}
  function sink(m,q){m.pos.y=FY;if(m.group)m.group.position.y=FY;m._floorY=FY;if(C.groundMaskSpare&&m.char)C.groundMaskSpare(m.char.group);}
  function alarm(L,why){
    if(L.hot>0)return;L.hot=90;L.t0=0;L.sent=0;const p=me();sfx("alarm",.8);if(C.cityCrime)safe(()=>C.cityCrime(70,{x:p.x,z:p.z,type:"trespass"}));say(V().near(L.men.concat(L.below).filter(ok),p,80),why||"Contact! At the house!",2.4);}
  const LINES=["There is nothing here. Turn round.","This road ends. Turn round.","You are lost. Go back the way you came."],LAST=["Stop there. Hands where I see them.","One more step. Try it."];
  function guard(L,dt){
    const p=me(),[a,b]=L.where(p),in_=a>-24&&a<34&&abs(b)<25&&p.y<12,low=L.under(p),ok_=mine(L.i),all=L.men.concat(L.below).filter(ok),X=V();
    for(const m of L.men)if(m._goldKey&&m.dead&&!L.key&&hypot(m.pos.x-p.x,m.pos.z-p.z)<2.4&&!P().driving){L.key=true;note("A key.",2);sfx("coin");}
    if(!ok_&&!P().dead){
      if(!in_&&a>-52&&a<-24&&abs(b)<16&&!L.said){L.said=1;say(X.near(all,p,60),LINES[(L.i+day())%3],3.2);}if(a<-90)L.said=0;
      if(in_||low){if(!L.hot){if(!L.warn)say(X.near(all,p,60),LAST[day()%2],2.6);L.warn+=dt;if(L.warn>(low||a>-7?1.4:4))alarm(L);}else L.hot=90;}else L.warn=max(0,L.warn-dt*.5);
      if(!L.hot&&(all.some(m=>m.rage&&m.rage===you())||L.men.concat(L.below).some(m=>m&&m.dead)&&hypot(a,b)<140))alarm(L,"He is down! Shoot!");}
    if(!L.hot)return;L.t0+=dt;L.hot-=dt;const d=D(p,L.s),me_=you();if(P().dead||ok_||d>330||L.hot<=0){L.hot=0;L.warn=0;for(const m of all)m.rage=null;return;}
    if((L.tick=(L.tick||0)-dt)<=0){L.tick=.8;for(const m of L.men.concat(L.below))if(ok(m)&&(!m.rage||m.rage.dead)&&!X.sits(m)&&(low===!!L.below.includes(m)||hypot(m.pos.x-p.x,m.pos.z-p.z)<14))X.rage(m,me_);}
    // and they are not alone
    const due=[26,70,125][L.sent];if(due!=null&&L.t0>due&&L.sent<(phone?1:3)){const W=G.lane(L.s),k=min(W.length-1,6);for(let n=k;n<W.length;n++){const q=W[n],h=Math.atan2(L.s.gate.x-q.x,L.s.gate.z-q.z);if(D(q,p)<90||C.leave&&C.leave.unseen&&!C.leave.unseen({x:q.x,y:max(0,F.height(q.x,q.z))+1.4,z:q.z}))continue;const r=safe(()=>X.rig(by(L.i),q,h,{gun:L.sent===1?1:0,men:4,k:L.sent*4}),null);if(r){r.hunt=1;L.rigs.push(r);}break;}L.sent++;}
    for(const r of L.rigs)if(r.hunt){const c=r.car,drv=X.driver(r),e=D(c.pos,p);if(e<(P().driving?14:40)||r.out){if(!r.out&&!P().driving){r.out=1;X.halt(c);for(const m of X.live(r))if(m._role!=="gun"){X.out(r,m);X.rage(m,me_);}}else if(r.out)for(const m of X.live(r))if(!X.sits(m)&&(!m.rage||m.rage.dead))X.rage(m,me_);}else if(drv){const v=P().driving&&P()._vehicle;X.keep(c,low?L.s.at(-12,0):v&&v.pos?{target:v}:{x:p.x,z:p.z},low?13:24);}}}
  // ---------------------------------------------------------------- the two doors
  function doors(L,dt){
    const s=L.s,p=me(),[a,b]=L.where(p),near=a>-13&&a<12&&abs(b)<7,may=mine(L.i)||L.key||L.door,want=L.ready&&near&&(may||a>.7&&p.y<3)||L.door&&L.ready?1:0;if(s.open!==want){const k=want?min(1,s.open+dt/2.4):max(0,s.open-dt/2.4);if(s.open===0||s.open===1)sfx("clank",.7);swing(s,k);}
    if(!L.ready){if(near&&L.job&&!L.job.done)L.job.finish();return;}const at_=L.under(p)&&hypot(a-GR,b)<4.6;if(mine(L.i)&&at_&&L.v===0&&!L.turning)L.turning=.01;
    if(L.turning){L.turning+=dt;if(L.wheel){L.wheel.rotation.x+=dt*3.4;L.wheel.updateMatrixWorld(true);}if(L.turning>(mine(L.i)?1.6:5)){L.turning=0;L.swing=1;sfx("clank",1);}}
    if(L.swing&&L.v<1)turn(L,min(1,L.v+dt/2.8));}
  // a charge against either of them
  function blast(x,z,o){
    const L=G.live;if(!L||!L.ready)return;const p=(o&&o.power||1)*(o&&o.radius||6),y=o&&o.y!=null?o.y:me().y,[a,b]=L.where({x,z});
    if(!L.door&&y>-2.5&&hypot(a-.4,b)<max(3.5,p*.8)){L.door=true;row(L.i).d=day();alarm(L,"The door! They blew the door!");save();}
    if(L.v<.5&&y<FY+4&&hypot(a-GR,b)<max(3.4,p*.7)){L.tilt=true;L.swing=1;row(L.i).b=day();sfx("crash",1);if(C.shake)safe(()=>C.shake(.5));alarm(L);save();}}
  let hooked=false;function hook(){const f=C.cityExplosion;if(hooked||!f)return;hooked=true;const w=function(x,z,o){const r=f.apply(this,arguments);try{blast(+x,+z,o);}catch(e){}return r;};Object.assign(w,f);C.cityExplosion=w;}

  // ---------------------------------------------------------------- four bars, both arms
  function take(b){
    const L=G.live,X=C.loads;if(!L||!X||X.carried())return false;const n=min(4,b.left.length);if(n<4)return false;const p=me(),c=X.put(p.x,FY+1,p.z,{id:"gold",of:"gold",from:L.i});if(!c)return false;for(let k=0;k<4;k++)hide(L,b);row(L.i).t+=4;L.out+=4;if(!X.pickup(c))X.down(c,p.x,FY,p.z,0);sfx("clank",.4);if(L.out===4)note("Four bars, $5.9 million",3);save();return true;}
  function settle(L){const n=L.out;L.out=0;if(n)stolen(L.i,n);}
  const wide=()=>{const L=G.live;return L&&L.ready&&L.v>.5&&L.under(me())?L:null;};
  if(F.fixtures){
    F.fixtures({id:"goldhouse",kind:"gold",prio:72,reach:2.4,dot:-.2,name:()=>"Gold",list(ctx,px,pz){const L=wide();if(!L||C.loads.carried())return null;return L.blocks.filter(b=>b.left.length>3&&abs(px-b.x)<2.7&&abs(pz-b.z)<2.7).map(b=>{const [a,d]=L.where({x:px,z:pz}),q=L.s.at(max(b.a-1,min(b.a+1,a)),max(b.d-.96,min(b.d+.96,d)));return{x:q.x,z:q.z,y:FY+1.5,b};});},verbs:[{id:"gold-take",slot:"e",prio:90,label:"Take gold",onSelect:r=>take(r.b)}]});
    F.fixtures({id:"goldkeeper",kind:"keeper",prio:72,reach:3.4,dot:-.4,name:()=>"Keeper",list:()=>{const L=G.live;return L&&ok(L.keeper)?[{ped:L.keeper}]:null;},verbs:[{id:"gold-open",slot:"e",prio:92,label:"Open the vault",canShow:()=>{const L=G.live;return!!L&&L.ready&&L.v<.5&&!L.turning&&!L.swing;},onSelect(){const L=G.live,k=L.keeper;if(!mine(L.i)&&L.below.some(ok)){say(k,"Not with those guards standing right there.",2.6);return;}L.turning=.01;const q=L.s.at(GR-1.3,-.7);k.controlled=false;if(F.roadmen)F.roadmen.walk(k,q.x,q.z);say(k,mine(L.i)?"Good morning. I'll need a minute, it's a heavy door.":"Okay, okay! Don't shoot. I'm opening it. It takes a minute.",3.6);}}]});}

  // ================================================================ how one hears of it
  if(F.localNews)for(const s of G.sites)if(s){const i=s.i,N=Math.abs(s.x-F.places[i][1])>Math.abs(s.z-F.places[i][2])?s.x>F.places[i][1]?"east":"west":s.z>F.places[i][2]?"south":"north";F.localNews.push(["goldhouse_"+i,i,()=>(day()+i)%5===0,["You see that dirt road "+N+" of town, the one with the No Entry sign? My nephew drove up there once. Two guys with rifles turned him around.","My cousin delivers bread to some place out "+N+" of town. It's all guards, and there's not one window in the building. They made him sign something, so that's all he'll tell me.","They had cement trucks going "+N+" of town every day for a year. That's a lot of concrete for a farm."][i%3]]);}
  const book2=()=>F.gunrun&&F.gunrun.book?F.gunrun.book():{};
  // the broker knows of one he has not been able to forget
  G.tip=()=>{const b=book2();if(!b.met||(b.done|0)<1)return[];if(b.tip!=null){return[];}const cost=5000;return[{id:"gun-gold",label:"Something bigger",run(){let best=1,v=1e9;for(const s of G.sites)if(s&&s.i&&s.i!==16&&!mine(s.i)){const d=D(s,F.gunrun.YARD);if(d<v){v=d;best=s.i;}}
    return{ok:false,pending:true,why:"A few years back I sold a vault door to some people out in the hills. Twenty tons. Nobody buys a door like that unless there's gold behind it. Give me five thousand and I'll tell you where it went.",choices:[{id:"gun-gn",label:"Reject",run:()=>({ok:true,line:"Suit yourself. The offer's good if you change your mind."})},{id:"gun-gy",label:"Pay $5,000",run(){if((g.cash|0)<cost)return{ok:false,why:"I need the five thousand up front."};if(C.city.spend?!C.city.spend(cost):false)return{ok:false,why:"I need the five thousand up front."};if(!C.city.spend)g.cash-=cost;b.tip=best;if(F.save)F.save();const s=G.sites[best];if(C.phoneApps&&C.phoneApps.gps)safe(()=>C.phoneApps.gps(s.rx,s.rz,"Gold vault"));return{ok:true,line:"It's off the road near "+Q().short(best)+", I put it on your map. Expect guards. Anything you get out of there I'll buy at eight cents on the dollar, up to three million a day."};}}]};}}];};
  // the President gets the yearly count on the desk, like any other paper (president_office.js). Nobody texts about it
  function told(){const O=C.presidentOffice;if(row(0).w||!mine(0)||!O||!O.offer)return;const n=bars(0),id=safe(()=>O.offer({id:"gold:count",via:"folder",topic:"treasury",who:{name:"The Treasury Secretary",role:"aide"},expires:1e9,info:true,
    line:"This is the yearly count of the gold reserve.",memo:{dept:"Department of the Treasury",subject:"Gold reserve, yearly count",body:[n.toLocaleString("en-US")+" bars, worth about $"+round(n*BAR/1e9)+" billion.","Held in the vault outside "+Q().short(0)+". Two keys, guards day and night.","Nothing missing."],rec:"For your information."},yes:{label:"File it"},no:{label:"File it"}}),null);if(id){row(0).w=1;save();}}

  if(C.groundMaskProvide)C.groundMaskProvide(()=>G.live&&G.live.ready&&!G.live.dead?G.live.holes:null);
  let acc=0,slow=0,world=null;
  C.onUpdate(41.998,dt=>{
    const A=C.city&&C.city.arena;if(!A||!me()||g.mode!=="city"||g.state&&g.state!=="playing"||!C.FRONTIER||!C.polity)return;if(world!==A){world=A;if(G.live)drop(G.live);hook();}
    const L=G.live;if(L){doors(L,min(dt||0,.1));if(L.hot&&C.gunMount)for(const r of L.rigs){const m=r.mount;if(!m||m.dead||!ok(m.gunner)||m.you)continue;if(!P().dead&&!L.under(me())&&D(r.car.pos,me())<120)C.gunMount.serve(m,you(),dt,{range:115});else C.gunMount.trigger(m,false);}}
    if((acc+=min(dt||0,.1))<.2)return;const t=acc;acc=0;if(L)safe(()=>guard(L,t));if((slow-=t)>0)return;slow=1;const p=me();if(L&&L.out&&D(L.s,p)>230)settle(L);
    let b=null,bd=290;for(const s of G.sites)if(s&&s.world===A){const d=D(s,p)-(L&&L.s===s?60:0);if(d<bd){bd=d;b=s;}}
    if(L&&(L.s!==b||L.stale&&!L.under(p)&&D(L.s,p)>60))drop(L);if(b&&!G.live)begin(b.i);if(G.live)safe(()=>people(G.live));if(((told.n=(told.n|0)+1)%7)===0)safe(told);});
  Object.assign(G,{bars,blocks,own,stolen,take,alarm:()=>G.live&&alarm(G.live),open(what){const L=G.live;if(!L)return false;if(what==="vault")L.swing=1;else L.door=true;return true;},BAR,WORTH:W.worth,dims:{RL,GR,HS,HE,HW,GW,FY},drop:()=>G.live&&drop(G.live),begin});
})(window.CBZ);
