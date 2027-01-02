/* WHAT A COUNTRY KEEPS UNDER THE GROUND. A mound on the army's ground with a gate of concrete in it, two leaves of steel a foot thick,
   a ramp that goes down under the lamps, and twelve metres down a hall: tanks in their bays, rocket launchers, lorries, the missiles on
   their cradles, crates; and behind glass at the end of it the room from where the war is led.

   WHAT IT CHANGES. Without one, everything stands on the apron: a pad that is hit takes its missiles with it, a hangar its aeroplane.
   With one, the pads and hangars are empty tar. Nothing falls on what is down there, but a bomb made for it (systems/craters.js
   craterPenetrate, five metres of earth and concrete over the hall) or THE bomb: then the roof is open, half of it is scrap, and
   whoever was at the table is dead. Tanks kept there count in a war (town_wars.js force).
   IN A WAR whoever rules is not at his desk. He is down there, at the table with the map; so is yours: everything one can order at the
   desk can be ordered at that table.

   Some have one when it begins. A country builds one as it builds a wall: by a vote or a word (state.js), a piece a day, while it is
   paid for. The others do it too, when they are afraid.

     F.under
       of(i)             { done 0..1, stop, open (its roof is gone) } or null       ready(i)
       stock(i)          { tanks, launchers, trucks, missiles, warheads }           order(i) stop(i, on) cost(i) keep
       save(i, what, n)  something on the apron was hit: how many of n are lost
       sheltered(i)      its ruler is down there        desk()  { i, desk } the table, for seats.js
       live              the one whose hall is built: the nearest, within 330 m. Every mound and its gate stand always (gate)
   Kept in realm.js's book: under { i: { d, stop, open, lost } }
   LOAD: after town_bases.js, state.js, systems/solidground.js, systems/bunkerspace.js                                                 */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm,THREE=window.THREE;if(!Q||!F.bases)return;
  const {abs,min,max,floor,round,hypot,sin,cos,PI,ceil}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,N=Q.N,mil=i=>C.polwar&&C.polwar.militaryOf?C.polwar.militaryOf(Q.id(i)):null,war=i=>!!(C.polwar&&C.polwar.activeWarFor&&C.polwar.activeWarFor(Q.id(i)));
  const OLD={0:1,8:1,12:1,6:1,4:.6,7:1},COST=6e4;
  const book=()=>{const B=Q.book();if(!B.under){B.under={};for(const i in OLD)B.under[i]={d:OLD[i]};}return B.under;},save_=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  const of=i=>{const q=book()[i];return q?{done:q.d,stop:!!q.stop,open:!!q.open}:null;},ready=i=>{const q=book()[i];return!!q&&q.d>=1&&!q.open;},cost=i=>F.bases[i]&&F.bases[i].most<3?COST*.75:COST,keep=q=>round(cost(0)*.004*q.d);
  function stock(i){const m=mil(i)||{},q=book()[i],s=m.soldiers||0,l=q&&q.lost||0;return{tanks:max(0,min(5,1+floor(s/32))-l),launchers:min(2,floor((s+20)/60)),trucks:s>40?2:1,missiles:min(8,m.missiles||0),warheads:m.warheads||0,patriot:(m.planes||0)>1?1:0};}
  function order(i){const B=book();if(B[i]||!F.bases[i])return false;B[i]={d:.03};save_();return true;}
  function stop(i,on){const q=book()[i];if(!q)return;if(on)q.stop=1;else delete q.stop;save_();}
  const save=(i,what,n)=>ready(i)?0:n;
  const sheltered=i=>war(i)&&ready(i);
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));};
  function daily(){
    const B=book();let ch=0;for(const k in B){const i=+k,q=B[k];if(q.open){if(Q.pay(i,cost(i)*.05)&&(q.mend=(q.mend||0)+1)>7){delete q.open;delete q.mend;ch=1;}continue;}if(q.lost&&H(i,day(),0x8a1)<.3){q.lost--;ch=1;}
      if(q.d<1&&!q.stop){const s=min(1-q.d,.1);if(Q.pay(i,s*cost(i))){q.d=min(1,q.d+s);ch=1;if(q.d>=1&&!Q.yours(i))wire(Q.short(i)+" has finished building a bunker under its army base.");}}else if(q.d>=1)Q.pay(i,keep(q));}
    // the others, when they are afraid: at war, or beside somebody who has the bomb
    const i=1+floor(H(day(),7,0x8a2)*(N-1));if(!B[i]&&Q.of(i).over==null&&!Q.yours(i)&&Q.money(i)>cost(i)*.25&&(war(i)||H(day(),8,0x8a3)<.12)&&(!F.state||F.state.decree(i)||F.state.ask(i,"bunker",.62).ok)){order(i);wire(Q.short(i)+" is digging something big under its army base. Officials won't say what it is.");}
    // whoever has the black aeroplane and an enemy underground
    if(C.polwar&&C.polwar.allWars)for(const w of C.polwar.allWars()){const a=Q.index(w.sides[0]),b=Q.index(w.sides[1]);if(a<0||b<0)continue;for(const [x,y] of [[a,b],[b,a]]){const m=mil(x);if(!Q.yours(x)&&m&&m.b2>0&&ready(y)&&(!F.recon||F.recon.knows(x,y,"bunker"))&&H(x*31+y,day(),0x8a4)<.1){wire(Q.short(x)+" has hit "+Q.short(y)+"'s bunker with two heavy bombs.");hit(y,"bomb");}}}
    if(ch)save_();}
  // the ramp: half as wide as this, so high, so steep; the hall: how deep, how long; where on the army's ground (town_bases.js at)
  const RW=3.7,RH=5,SL=.28,DROP=12,RL=DROP/SL,HL=50,HW=15,HH=7,CUT=RH/SL+.8,CMD=39,G0=.02;      // CMD: how far into the hall the glass is
  const SITE=b=>b.most>2?[212,32]:[58,11];
  const API=F.under={site:i=>{const b=F.bases[i],s=SITE(b);return b.at(s[0],s[1]);},of,ready,stock,order,stop,cost,keep,save,sheltered,day:daily,live:null,near(i,x,z){const b=F.bases[i];if(!b||!b.size)return 1e9;const s=SITE(b),q=b.at(s[0]+RL+HL/2,s[1]);return hypot(q.x-x,q.z-z);},desk:()=>null,hit};
  // the roof is open: what a bomb for bunkers does down there
  function hit(i,why){
    const B=book(),q=B[i];if(!q||q.d<1||q.open)return;const there=sheltered(i);q.open=1;q.mend=0;const m=mil(i),s=stock(i),you=API.live&&API.live.i===i&&API.live.below(C.player.pos);q.lost=min(5,(q.lost||0)+ceil(s.tanks*.6));if(m){m.missiles=floor((m.missiles||0)*.4);if(why!=="nuke"&&m.warheads)m.warheads=0;m.soldiers=round(m.soldiers*.93);}if(Q.worn)safe(()=>Q.worn(i,"base",.4));save_();
    wire(Q.short(i)+"'s underground bunker has been hit and its roof has collapsed.");if(there&&!Q.yours(i)&&F.rulerDead)safe(()=>F.rulerDead.fall(i,"in the bunker"));const L=API.live;if(L&&L.i===i&&!L.cell.breached&&C.breachBunker)C.breachBunker(L.cell,L.cell.cx,L.cell.cz,5);return you;}
  /* TO THE WAR ROOM IT IS A BUNKER LIKE ANY OTHER (city/bunkers.js, which digs none out here): a strike on a bunker finds it, a round
     is measured against its roof, the bomb spares who is in it. One record a country, whether the hall is built just now or not. */
  const REC={};
  // his own country goes to war: his chief of staff tells him where the table stands, once a war
  let TOLD=null;
  function called(){const M=F.moves&&F.moves.mine?F.moves.mine():-1,w=M>=0&&war(M);if(!w){if(TOLD===M||M<0)TOLD=null;return;}if(TOLD===M)return;TOLD=M;const s=stock(M);
    if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:"Chief of staff",text:ready(M)?"We're at war now, sir. The bunker under the base is ready"+(s.tanks?", with "+s.tanks+" tanks inside":"")+". You'd be a lot safer down there.":of(M)?"We're at war now, sir, and the bunker isn't finished yet. I'd sleep somewhere else until it is.":"We're at war now, sir, and we don't have a bunker. They know where you live. I think we should build one."}));}
  function register(){const A=C.strategicBunkers;if(!A||!F.places||!F.height)return;for(let i=0;i<F.bases.length;i++){const b=F.bases[i],on=!!b&&b.size>0&&!!book()[i]&&book()[i].d>=1;let r=REC[i];
      if(on&&!r){const s=SITE(b),a=b.at(s[0]+RL,s[1]-HW),e=b.at(s[0]+RL+HL,s[1]+HW),g=b.at(s[0],s[1]),y=F.height(g.x,g.z),q={minX:min(a.x,e.x),maxX:max(a.x,e.x),minZ:min(a.z,e.z),maxZ:max(a.z,e.z)};
        r=REC[i]={id:"deep_"+Q.id(i),owner:Q.id(i),name:"the "+Q.short(i)+" bunker",tier:"leader",roofCE:16,doors:[],moundTop:y,shell:Object.assign({},q),hidden:us=>!!F.recon&&!!us&&!F.recon.knows(Q.index(us),i,"bunker"),interior:Object.assign({cx:(q.minX+q.maxX)/2,cz:(q.minZ+q.maxZ)/2,floorY:y-DROP,ceilY:y-DROP+HH},q),root:null};
        Object.defineProperty(r,"breached",{get:()=>!!(book()[i]&&book()[i].open),set:v=>{if(v)hit(i,"bomb");}});}
      const k=r?A.indexOf(r):-1;if(on&&k<0)A.push(r);else if(!on&&k>=0)A.splice(k,1);}}
  if(!THREE||!C.addCarving||!C.orientedCollider)return;

  // ================================================================ what one sees
  /* s along it from the gate, d across. The ramp falls RL metres long, the hall hangs under five metres of ground. */
  const deep=s=>s<=0?0:s>=RL?-DROP:-SL*s;
  let MAT=null;
  function canvas(w,h,f){const c=document.createElement("canvas");c.width=w;c.height=h;f(c.getContext("2d"));const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t;}
  // two ruts, what was thrown up between them and beside them, and nothing at the edges
  // (q: every q-th point of it. From afar the sixteenth part of the picture)
  const LANE={};
  function lane(q=1){if(LANE[q])return LANE[q];const S=256,t=canvas(S/q,512/q,x=>{const D=x.createImageData(S/q,512/q),B=D.data;for(let j=0;j<512/q;j++)for(let i=0;i<S/q;i++){const u=i*q+(q>>1),y=j*q+(q>>1),w=Math.sin(y/512*PI*2)*5+Math.sin(y/512*PI*6+1)*2.5,e=(u+w)/S,rut=Math.exp(-Math.pow((abs(e-.5)-.155)/.066,2)),mid=Math.exp(-Math.pow((e-.5)/.17,4)),n=H(u>>2,y>>2,7)*.5+H(u>>4,y>>4,9)*.5,tread=q>1?.5:.5+.5*Math.sin(y/512*PI*2*46+(e<.5?0:1)),k=(j*S/q+i)*4,v=56+n*34-rut*(20+tread*12);B[k]=v*1.04;B[k+1]=v*.98;B[k+2]=v*.88;B[k+3]=255*min(1,max(0,rut*.86+mid*(.18+n*.42)-.12*(1-n)));}x.putImageData(D,0,0);});
    return LANE[q]=new THREE.MeshLambertMaterial({map:t,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,name:"bunker lane"});}
  function mats(){
    if(MAT)return MAT;const S=512,r=C.seedStream?C.seedStream("bunker"):Math.random,speck=(x,n,a,b)=>{for(let k=0;k<n;k++){const v=r();x.fillStyle="rgba("+(v<.55?"20,20,18":"230,226,214")+","+(a+r()*b)+")";x.fillRect(r()*S,r()*S,1+r()*4,1+r()*3);}};
    const conc=paint=>canvas(S,S,x=>{x.fillStyle="#a9a79f";x.fillRect(0,0,S,S);speck(x,5000,.02,.06);for(let k=0;k<30;k++){const u=r()*S,l=60+r()*300,g=x.createLinearGradient(0,0,0,l);g.addColorStop(0,"rgba(60,54,44,"+(.05+r()*.13)+")");g.addColorStop(1,"rgba(60,54,44,0)");x.fillStyle=g;x.fillRect(u,0,2+r()*9,l);}
      for(let k=0;k<4;k++){x.fillStyle="rgba(30,30,28,.5)";x.fillRect(0,k*S/4-1,S,2);x.fillRect(k*S/2-1,0,2,S);x.fillStyle="rgba(255,255,250,.13)";x.fillRect(0,k*S/4+1,S,2);for(const u of [.08,.42,.58,.92]){x.fillStyle="rgba(24,24,22,.6)";x.beginPath();x.arc(u*S,(k+.5)*S/4,3.4,0,PI*2);x.fill();}}
      // the lower part painted, as in every such place, and a line over it
      if(!paint)return;x.fillStyle="rgba(74,92,84,.86)";x.fillRect(0,S*.76,S,S*.24);x.fillStyle="rgba(196,164,58,.9)";x.fillRect(0,S*.745,S,S*.018);x.save();x.globalAlpha=.5;for(let k=0;k<70;k++){x.fillStyle=r()<.6?"#8f8d85":"#3c4a45";x.fillRect(r()*S,S*(.8+r()*r()*.2),1+r()*5,1+r()*2);}x.restore();}),wall=conc(true),bare=conc(false);
    const floor_=canvas(S,S,x=>{x.fillStyle="#7d7f7e";x.fillRect(0,0,S,S);speck(x,6000,.02,.07);for(let k=0;k<26;k++){x.strokeStyle="rgba(22,22,22,"+(.05+r()*.12)+")";x.lineWidth=5+r()*9;x.beginPath();const u=r()*S,v=r()*S,a=r()*6;x.moveTo(u,v);x.quadraticCurveTo(u+cos(a)*120,v+sin(a)*120,u+cos(a+.5)*260,v+sin(a+.5)*260);x.stroke();}for(let k=0;k<9;k++){const u=r()*S,v=r()*S,q=8+r()*34,g=x.createRadialGradient(u,v,0,u,v,q);g.addColorStop(0,"rgba(16,16,18,.42)");g.addColorStop(1,"rgba(16,16,18,0)");x.fillStyle=g;x.fillRect(u-q,v-q,2*q,2*q);}x.fillStyle="rgba(24,24,24,.55)";x.fillRect(0,0,S,2);x.fillRect(0,0,2,S);});
    const steel=canvas(S,S,x=>{x.fillStyle="#59625f";x.fillRect(0,0,S,S);speck(x,3000,.02,.06);x.strokeStyle="rgba(16,18,18,.7)";x.lineWidth=5;x.strokeRect(14,14,S-28,S-28);for(let k=1;k<4;k++){x.fillStyle="rgba(14,16,16,.55)";x.fillRect(14,k*S/4-9,S-28,18);x.fillStyle="rgba(220,226,222,.16)";x.fillRect(14,k*S/4-12,S-28,3);}for(let k=0;k<17;k++)for(const u of [26,S-26]){x.fillStyle="rgba(12,14,14,.8)";x.beginPath();x.arc(u,28+k*28.5,4,0,PI*2);x.fill();}
      x.save();x.beginPath();x.rect(0,S-58,S,44);x.clip();x.fillStyle="#c9a22c";x.fillRect(0,S-58,S,44);x.fillStyle="#1b1b1a";for(let k=-2;k<14;k++){x.beginPath();x.moveTo(k*48,S-14);x.lineTo(k*48+24,S-14);x.lineTo(k*48+68,S-58);x.lineTo(k*48+44,S-58);x.fill();}x.restore();});
    const M=(o)=>{const m=new THREE.MeshBasicMaterial(Object.assign({vertexColors:true,fog:true},o));if(C.groundMaskExempt)C.groundMaskExempt(m);return m;},L=(o)=>{const m=new THREE.MeshLambertMaterial(o);if(C.groundMaskExempt)C.groundMaskExempt(m);return m;};
    return MAT={wall:M({map:wall,name:"bunker wall"}),ceil:M({map:bare,name:"bunker ceiling"}),floor:M({map:floor_,name:"bunker floor"}),plain:M({name:"bunker paint"}),lamp:M({name:"bunker lamp"}),steel:L({map:steel,color:0x9a9f9c,name:"blast door"}),conc:L({map:bare,vertexColors:true,name:"bunker gate"}),earth:L({vertexColors:true,map:C.burrowSoil?C.burrowSoil():null,side:THREE.DoubleSide,name:"bunker mound"}),steelB:M({map:steel,name:"blast door, inside"}),glass:new THREE.MeshBasicMaterial({color:0x9fc0c4,transparent:true,opacity:.13,depthWrite:false,name:"bunker glass"})};}
  // a pile of quads for one material, and the shape of it
  // (no face of one box in the plane of another's: city/facade_openings.js)
  const pile=()=>({P:[],U:[],K:[],N:[],B:[]}),heap=T=>{if(T.B&&T.B.length>2&&C.facadeOpenings){const L=[];for(let i=0;i<T.B.length;i+=2)L.push(T.P,T.N,T.B[i],T.B[i+1],i);C.facadeOpenings.apart(L);T.B.length=0;}const ge=new THREE.BufferGeometry();ge.setAttribute("position",new THREE.Float32BufferAttribute(T.P,3));ge.setAttribute("uv",new THREE.Float32BufferAttribute(T.U,2));ge.setAttribute("color",new THREE.Float32BufferAttribute(T.K,3));ge.setAttribute("normal",new THREE.Float32BufferAttribute(T.N,3));return ge;};
  // a dirt lane over open ground through these points
  function track(W,q){
    const P=[],cr=(a,b_,c,d,t)=>.5*(2*b_+(c-a)*t+(2*a-5*b_+4*c-d)*t*t+(3*b_-a-3*c+d)*t*t*t);
    for(let k=0;k<W.length-1;k++){const n=max(8,ceil(hypot(W[k+1].x-W[k].x,W[k+1].z-W[k].z)/3));for(let q=0;q<n;q++){const t=q/n,a=W[max(0,k-1)],e=W[min(W.length-1,k+2)];P.push([cr(a.x,W[k].x,W[k+1].x,e.x,t),cr(a.z,W[k].z,W[k+1].z,e.z,t)]);}}P.push([W[W.length-1].x,W[W.length-1].z]);
    const V=[],U=[],I=[];let run=0;P.forEach(([x,z],k)=>{const a=P[max(0,k-1)],e=P[min(P.length-1,k+1)],l=hypot(e[0]-a[0],e[1]-a[1])||1,nx=-(e[1]-a[1])/l,nz=(e[0]-a[0])/l;if(k)run+=hypot(x-P[k-1][0],z-P[k-1][1]);for(let c=0;c<=4;c++){const o=(c/4-.5)*7.4,X_=x+nx*o,Z_=z+nz*o;V.push(X_,F.height(X_,Z_)+.035,Z_);U.push(c/4,run/9);}if(k)for(let c=0;c<4;c++){const m=(k-1)*5+c;I.push(m,m+1,m+5,m+1,m+6,m+5);}});
    const ge=new THREE.BufferGeometry();ge.setAttribute("position",new THREE.Float32BufferAttribute(V,3));ge.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));ge.setIndex(I);ge.computeVertexNormals();if(ge.attributes.normal.getY(0)<0){for(let k=0;k<I.length;k+=3){const t=I[k];I[k]=I[k+1];I[k+1]=t;}ge.setIndex(I);ge.computeVertexNormals();}
    const m=new THREE.Mesh(ge,lane(q));m.name="bunker lane";m.receiveShadow=true;m.renderOrder=-1;m.userData.drawDist=1500;return m;}
  /* WHAT ANYTHING UNDER THE GROUND IS MADE OF (goldhouse.js builds with it too). X: piles by name; V(s, y, d) -> a corner in the world;
     lit(s, y, d, normal): how bright it is there. big: how large a piece may be before it is cut for the light, 3 m */
  function kit(X,V,lit,big){
    /* a flat piece from corner o along a and b (each [s, y, d]), cut small enough for the light to lie on it */
    function face(k,o,a,e,n,tint,uv,step,own){const T=X[k],la=hypot(...a),lb=hypot(...e),na=max(1,ceil(la/(step||2))),nb=max(1,ceil(lb/(step||2))),W=[];for(let u=0;u<=na;u++)for(let v=0;v<=nb;v++){const f=u/na,h=v/nb,s=o[0]+a[0]*f+e[0]*h,y=o[1]+a[1]*f+e[1]*h,d=o[2]+a[2]*f+e[2]*h,l=own!=null?own:lit(s,y,d,n);W.push([V(s,y,d),uv?[uv[0]+uv[2]*f,uv[1]+uv[3]*h]:[f*la/6,h*lb/6],[tint[0]*l,tint[1]*l,tint[2]*l]]);}
      const wn=(()=>{const p=V(0,0,0),q=V(n[0],n[1],n[2]);return[q[0]-p[0],q[1]-p[1],q[2]-p[2]];})();const p=W[0][0],q=W[(nb+1)][0],r=W[1][0],cr=[(q[1]-p[1])*(r[2]-p[2])-(q[2]-p[2])*(r[1]-p[1]),(q[2]-p[2])*(r[0]-p[0])-(q[0]-p[0])*(r[2]-p[2]),(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])],flip=cr[0]*wn[0]+cr[1]*wn[1]+cr[2]*wn[2]<0;
      for(let u=0;u<na;u++)for(let v=0;v<nb;v++){const i0=u*(nb+1)+v,i1=i0+nb+1;for(const t of flip?[i0,i0+1,i1,i1,i0+1,i1+1]:[i0,i1,i0+1,i0+1,i1,i1+1]){const w=W[t];T.P.push(...w[0]);T.U.push(...w[1]);T.K.push(...w[2]);T.N.push(...wn);}}}
    // a box in there: s0..s1, y0..y1, d0..d1
    const box=(k,s0,a0,d0,s1,a1,d1,t,own)=>{const L=s1-s0,h=a1-a0,w=d1-d0,n0=X[k].P.length/3;face(k,[s0,a1,d0],[L,0,0],[0,0,w],[0,1,0],t,null,big||3,own);face(k,[s0,a0,d0],[L,0,0],[0,0,w],[0,-1,0],t,null,big||3,own);face(k,[s0,a0,d0],[L,0,0],[0,h,0],[0,0,-1],t,null,big||3,own);face(k,[s0,a0,d1],[L,0,0],[0,h,0],[0,0,1],t,null,big||3,own);face(k,[s0,a0,d0],[0,0,w],[0,h,0],[-1,0,0],t,null,big||3,own);face(k,[s1,a0,d0],[0,0,w],[0,h,0],[1,0,0],t,null,big||3,own);if(X[k].B)X[k].B.push(n0,X[k].P.length/3);};
    const tube=(k,s0,s1,y,d,r,t,m)=>{for(let j=0;j<(m||8);j++){const a=j/(m||8)*PI*2,c=(j+1)/(m||8)*PI*2,n=(a+c)/2;face(k,[s0,y+sin(a)*r,d+cos(a)*r],[s1-s0,0,0],[0,(sin(c)-sin(a))*r,(cos(c)-cos(a))*r],[0,sin(n),cos(n)],t,null,4);}};
    return{face,box,tube};}
  /* THE MOUND AND ITS GATE stand from the first day on every base that has one: they are what one sees of it from the road, from a roof and
     from the air. The earth is in the land's own paint, the concrete in the mean of its picture, the leaves are shut: 46 KB a base.
     The hall comes under them at 330 m; the concrete then wears its picture (near), and the real leaves hang where the painted one was. */
  const GATES=[];
  function* gate(i){
    const b=F.bases[i],[A,Bv]=SITE(b),root=C.city.arena.root,at=(s,d)=>b.at(A+s,Bv+d),q0=at(0,0),y0=F.height(q0.x,q0.z),V=(s,y,d)=>{const q=at(s,d);return[q.x,y0+y,q.z];},X={conc:pile(),shut:pile()},{face,box}=kit(X,V,null,1e3),g=new THREE.Group();
    g.name="bunker gate of "+Q.short(i);g.userData.keepFar=true;
    const small=(n,a,T)=>{const o=new T(a.length),m=T===Int8Array?127:255;for(let j=0;j<a.length;j++)o[j]=round(a[j]*m);return new THREE.BufferAttribute(o,n,true);},
      add=(ge,m,name)=>{const o=new THREE.Mesh(ge,m);o.name=name;o.castShadow=o.receiveShadow=true;g.add(o);return o;},
      tight=T=>{const ge=heap(T);ge.setAttribute("normal",small(3,T.N,Int8Array));ge.setAttribute("color",small(3,T.K,Uint8Array));return ge;};
    // ---- the gate, its wings
    const day_=[.72,.71,.67];for(const d of [-1,1]){box("conc",-.6,-.6,d>0?RW:-6.4,1.1,6.3,d>0?6.4:-RW,day_,1);box("conc",-1.7,-.4,d>0?6.4:-7.2,.3,5.6,d>0?7.2:-6.4,day_,1);}box("conc",-1.3,RH,-6.4,1.1,6.7,6.4,day_,1);box("conc",-1.6,6.7,-6.9,1.2,7.05,6.9,[.62,.61,.58],1);face("conc",[-9,.05,-5.2],[9.2,0,0],[0,0,10.4],[0,1,0],[.6,.59,.56],null,99,1);
    // the two leaves, shut: steel, and the striped edge at the foot
    face("shut",[.225,-.05,-RW-.3],[0,0,2*RW+.6],[0,RH+.1,0],[-1,0,0],[.323,.365,.368],null,99,1);face("shut",[.215,.09,-RW-.3],[0,0,2*RW+.6],[0,.44,0],[-1,0,0],[.415,.359,.137],null,99,1);
    // ---- the earth: the ground itself, heaped up, the same stuff painted the same, so that from the air it is a swelling in a field and no box on it
    const EV=(s,d)=>{const k=max(0,min(1,1-max(0,(s-9)/20))),u=max(0,min(1,(16.4-abs(d))/10)),h=6.5*k*k*(3-2*k)*u*u*(3-2*u)*(.94+.1*H(round(s/5),round(d/5)+A,0x8c4));return h+(H(round(s*3.1)+A,round(d*2.7),0x8c1)-.5)*.34*(h>.3?1:0);};
    const land=(root.children.find(m=>m.name==="Frontier land"&&!m.material.transparent)||{}).material,col=new THREE.Color(),NS=20,ND=30,W=ND+1,HT=[],ID=[],P=[],K=[],I=[],sd=n=>[.7+floor(n/W)/NS*31,-17+n%W/ND*34];
    for(let n=0;n<(NS+1)*W;n++)HT.push(EV(...sd(n)));
    const corner=n=>{if(ID[n]!=null)return ID[n];const [s,d]=sd(n),h=HT[n],q=at(s,d),c=F.colorAt(q.x,q.z),k=.97+.05*H(floor(s*1.3),floor(d*1.3)+A,0x8c2);P.push(q.x,h<.05?F.height(q.x,q.z)-.12:y0+h,q.z);col.setRGB(c.r*k,c.g*k,c.b*k);if(C.groundLinear)C.groundLinear(col,col);K.push(min(1,col.r),min(1,col.g),min(1,col.b),1);return ID[n]=P.length/3-1;};
    for(let a=0;a<NS;a++){if(a%4===0)yield;for(let c=0;c<ND;c++){const n=a*W+c,q=[n,n+W,n+W+1,n+1];if(!q.some(k=>HT[k]>.04))continue;const e=q.map(corner);I.push(...(b.mirror?[e[0],e[1],e[2],e[0],e[2],e[3]]:[e[0],e[2],e[1],e[0],e[3],e[2]]));}}
    // a wing of concrete on either side holds it
    for(let c=0;c<ND;c++){const da=sd(c)[1],de=sd(c+1)[1];if(abs(da+de)/2<6||max(HT[c],HT[c+1])<.02)continue;const ha=HT[c]+.38,he_=HT[c+1]+.38,k=[.66,.65,.62];
      for(const [s0,n] of [[.35,-1],[.95,1]])face("conc",[s0,-1.7,da],[0,ha+1.7,0],[0,(he_-ha),de-da],[n,0,0],k,[0,da/6,(ha+1.7)/6,(de-da)/6],99,1);face("conc",[.35,ha,da],[.6,0,0],[0,he_-ha,de-da],[0,1,0],[.8,.79,.75],[0,da/6,.1,(de-da)/6],99,1);}
    // vents on its back
    for(const [s,d] of [[13,-3],[15,3.4]]){const h=EV(s,d);box("conc",s-.5,h-.4,d-.5,s+.5,h+1.1,d+.5,[.6,.6,.57],1);box("conc",s-.7,h+1.1,d-.7,s+.7,h+1.28,d+.7,[.45,.45,.43],1);}
    yield;
    const ge=new THREE.BufferGeometry();ge.setAttribute("position",new THREE.Float32BufferAttribute(P,3));ge.setAttribute("color",small(4,K,Uint8Array));ge.setIndex(I);ge.computeVertexNormals();ge.setAttribute("normal",small(3,ge.attributes.normal.array,Int8Array));
    yield;
    const FAR=C.cmat(0xa6a49c,{vc:true}),earth=add(ge,land||C.cmat(0xffffff,{vc:true}),"bunker earth"),conc=add(tight(X.conc),FAR,"bunker conc"),shut=add(tight(X.shut),FAR,"blast door, shut");earth.userData.terrain=true;shut.castShadow=false;
    // the lane that lorries and tanks have made, from its gate out to the road: that is what gives it away
    const way=b.most>2?track([[210.6,32],[199,32],[187,27.5],[178,15],[173.5,-1],[172,-16],[171.5,-27]].map(q=>b.at(q[0],q[1])),4):null;if(way)g.add(way);
    return{i,g,root,near(on){shut.visible=!on;if(on){conc.material=mats().conc;if(way)way.material=lane();}},where:Object.assign(at(12,0),{y:y0+3,r:19,h:8})};}
  /* The missing ones are made, the nearest first, and each is put up while nobody looks (behind the loading card that is at once); one
     that the book no longer knows goes the same way. */
  let JOB=null;
  const due=i=>{const q=book()[i];return!!F.bases[i]&&!!q&&q.d>=.35;};
  function gates(root,p){
    for(let i=0;i<F.bases.length;i++){const T=GATES[i];if(!T||T.root===root&&(due(i)||T.up&&!C.unseen(T.where)))continue;if(T.wait)T.wait.off();T.g.removeFromParent();T.g.traverse(m=>{if(m.geometry)m.geometry.dispose();});GATES[i]=null;}
    const next=()=>{let n=-1,bd=1e9;for(let i=0;i<F.bases.length;i++){const b=F.bases[i];if(!due(i)||!b.size||GATES[i])continue;const d=hypot(b.x-p.x,b.z-p.z);if(d<bd){bd=d;n=i;}}return n;};
    if(JOB&&JOB.root!==root){JOB.J.drop();JOB=null;}if(JOB||next()<0)return;const D=JOB={root};
    D.J=C.inPieces(function*(){for(let n;(n=next())>=0;){const T=GATES[n]=yield* gate(n);T.wait=C.unseen(T.where,()=>{T.up=true;root.add(T.g);T.g.updateMatrixWorld(true);});yield;}JOB=null;}(),{name:"bunker mounds",soon:true});}
  // (in pieces: a hundred and thirty thousandths of a second on the way past a base, most of it the pictures. Nothing of it is in the world before its last step)
  function* build(i){
    const b=F.bases[i],[A,Bv]=SITE(b),M=mats(),q0=b.at(A,Bv),y0=F.height(q0.x,q0.z),at=(s,d)=>b.at(A+s,Bv+d),st=stock(i),root=C.city.arena.root,g=new THREE.Group(),X={wall:pile(),ceil:pile(),floor:pile(),plain:pile(),lamp:pile()},cols=[],nation=Q.id(i);
    g.name="bunker of "+Q.short(i);g.userData.dynamic=true;g.userData.keepFar=true;
    const V=(s,y,d)=>{const q=at(s,d);return[q.x,y0+y,q.z];},LAMPS=[];
    yield;
    // ---- the light down there is worked out once, for every corner of every wall
    for(let s=5;s<RL;s+=6)LAMPS.push([s,deep(s)+RH-.35,-RW+.5,1],[s+3,deep(s+3)+RH-.35,RW-.5,1]);for(let s=RL+3.5;s<RL+CMD;s+=6)for(const d of [-9,0,9])LAMPS.push([s,-DROP+HH-.8,d,1.75]);for(const s of [CMD+3,CMD+8])for(const d of [-9,-3,3,9])LAMPS.push([RL+s,-DROP+3.35,d,.85]);
    const cmd=s=>s>RL+CMD,lit=(s,y,d,n)=>{let v=.17;const day_=s<14?max(0,1-s/14)*.75:0;v+=day_*(n[1]>.5||n[0]<-.5?1:.6);for(const l of LAMPS){const a=l[0]-s,e=l[1]-y,c=l[2]-d,r2=a*a+e*e+c*c;if(r2>330||cmd(l[0])!==cmd(s))continue;const r=Math.sqrt(r2)+.01,k=(a*n[0]+e*n[1]+c*n[2])/r;v+=l[3]*(max(0,k)*.86+.14)*3.4/(3.2+r2);}return min(1.25,v);};
    const {face,box,tube}=kit(X,V,lit);
    const put=(s0,s1,d0,d1,a0,a1,o)=>{const p=at(s0,d0),q=at(s1,d1),c=Object.assign({minX:min(p.x,q.x),maxX:max(p.x,q.x),minZ:min(p.z,q.z),maxZ:max(p.z,q.z),y0:y0+a0,y1:y0+a1,tag:"bunker:"+i},o||{});cols.push(c);return c;};
    const W1=[1,1,.97],DIM=[.8,.8,.8],YEL=[.86,.68,.16],DK=[.24,.25,.26],OLV=[.36,.38,.25];

    yield;
    // ---- the ramp: floor, sides, the roof over it, a kerb, the lamps
    const seg=(f)=>{for(let s=0;s<RL;s+=4){const e=min(RL,s+4);f(s,e,deep(s),deep(e));}};
    seg((s,e,a,c)=>{face("floor",[s,a+G0,-RW],[e-s,c-a,0],[0,0,2*RW],[0,1,0],W1,[s/6,0,(e-s)/6,2*RW/6]);for(const d of [-1,1])face("wall",[s,a-.05,d*RW],[e-s,c-a,0],[0,RH+.1,0],[0,0,-d],W1,[s/6,0,(e-s)/6,1]);face("ceil",[s,a+RH,-RW],[e-s,c-a,0],[0,0,2*RW],[0,-1,0],DIM);
      for(const d of [-1,1]){face("plain",[s,a+.32,d*(RW-.35)],[e-s,c-a,0],[0,0,d*.35],[0,1,0],YEL);face("plain",[s,a,d*(RW-.35)],[e-s,c-a,0],[0,.32,0],[0,0,-d],YEL);}});
    for(let s=2;s<RL;s+=1.1)face("plain",[s,deep(s)+G0+.012,-RW+.5],[.12,-.12*SL,0],[0,0,2*RW-1],[0,1,0],[.34,.35,.35]);                       // (grooves, so that a tank does not slide)
    yield;
    // ---- the hall
    const hs=RL,he=RL+HL,fy=-DROP,cy=-DROP+HH;
    face("floor",[hs,fy+G0,-HW],[CMD+.1,0,0],[0,0,2*HW],[0,1,0],W1,null,1.6);face("ceil",[hs,cy,-HW],[CMD,0,0],[0,0,2*HW],[0,-1,0],[.62,.62,.62],null,2.4);for(const d of [-1,1])face("wall",[hs,fy,d*HW],[HL,0,0],[0,HH,0],[0,0,-d],W1,[0,0,HL/7,1],1.75);
    face("wall",[he,fy,-HW],[0,0,2*HW],[0,HH,0],[-1,0,0],W1,[0,0,2*HW/7,1],1.75);for(const d of [-1,1])face("wall",[hs,fy,d*RW],[0,0,d*(HW-RW)],[0,HH,0],[1,0,0],W1,[0,0,(HW-RW)/7,1],1.75);face("ceil",[hs,fy+RH,-RW],[0,0,2*RW],[0,HH-RH,0],[1,0,0],W1,null,1.75);
    yield;
    // ribs, beams, a duct, the cables, the lamps
    for(let s=hs+6.5;s<hs+CMD;s+=6.4){for(const d of [-1,1])box("ceil",s-.35,fy,d>0?HW-.55:-HW,s+.35,cy,d>0?HW:-HW+.55,[.9,.9,.87]);box("ceil",s-.3,cy-.62,-HW,s+.3,cy,HW,[.7,.7,.69]);}
    tube("plain",hs+.5,hs+CMD,cy-1.15,-4.6,.42,[.62,.65,.66],12);tube("plain",hs+.5,hs+CMD,cy-1.15,4.6,.42,[.62,.65,.66],12);for(let s=hs+3;s<hs+CMD;s+=3.2)for(const d of [-4.6,4.6])box("plain",s-.04,cy-1.62,d-.47,s+.04,cy-.68,d+.47,[.4,.42,.43]);for(const [d,c] of [[13.9,[.5,.16,.12]],[14.15,[.2,.3,.42]],[14.4,[.5,.44,.18]]])for(const e of [-1,1])tube("plain",hs+.2,hs+CMD,fy+4.9+d*.02,e*d,.07,c,6);
    for(const l of LAMPS){const [s,y,d]=l;if(s<RL)box("lamp",s-.6,y+.12,d-.09,s+.6,y+.22,d+.09,[1,.95,.82],1.15);else if(cmd(s))box("lamp",s-.7,y,d-.12,s+.7,y+.1,d+.12,[1,.97,.9],1.15);else{box("lamp",s-.12,y,d-1.1,s+.12,y+.08,d+1.1,[1,.96,.86],1.2);box("plain",s-.2,y+.08,d-1.2,s+.2,y+.2,d+1.2,[.3,.31,.32],.8);}}
    yield;
    // ---- the bays: a line on either side of each, a number at its head, tyre blocks
    const BAY=6.2,bay=n=>[hs+3.9+BAY*(n>>1),n&1?1:-1];for(let k=0;k<=6;k++)for(const d of [-1,1])face("plain",[hs+.8+k*BAY-.06,fy+G0+.012,d*5.2],[.12,0,0],[0,0,d*9.2],[0,1,0],YEL,null,3);for(const d of [-1,1])face("plain",[hs+.4,fy+G0+.012,d*5.1],[CMD-1,0,0],[0,0,d*.14],[0,1,0],YEL,null,3);
    yield;
    // ---- the room behind the glass
    const cs=hs+CMD;face("ceil",[cs+.2,fy+3.6,-HW],[HL-CMD-.2,0,0],[0,0,2*HW],[0,-1,0],[.85,.86,.86],null,2);for(const [d0,d1] of [[-HW,-1.1],[1.1,HW]]){box("wall",cs,fy,d0,cs+.2,fy+1.05,d1,W1);box("plain",cs,fy+2.75,d0,cs+.2,fy+3.6,d1,[.42,.46,.45]);for(let d=d0;d<=d1+.01;d+=(d1-d0)/5)box("plain",cs+.04,fy+1.05,d-.05,cs+.16,fy+2.75,d+.05,[.2,.22,.22]);put(cs-.05,cs+.25,d0,d1,fy-.5,fy+3.6);}
    box("plain",cs,fy+2.35,-1.1,cs+.2,fy+3.6,1.1,[.42,.46,.45]);box("ceil",cs,fy+3.6,-HW,cs+.2,cy,HW,W1);
    const gl=new THREE.BufferGeometry(),gp=[];for(const [d0,d1] of [[-HW,-1.1],[1.1,HW]]){const a=V(cs+.1,fy+1.05,d0),c=V(cs+.1,fy+1.05,d1),e=V(cs+.1,fy+2.75,d1),f=V(cs+.1,fy+2.75,d0);gp.push(...a,...c,...e,...a,...e,...f);}gl.setAttribute("position",new THREE.Float32BufferAttribute(gp,3));const gm=new THREE.Mesh(gl,M.glass);M.glass.side=THREE.DoubleSide;gm.renderOrder=3;g.add(gm);
    yield;
    // (no tank was ever in here: linoleum, polished by boots; a carpet under the table)
    for(let k=0;k*1.5<HL-CMD-.1;k++)for(let e=0;e<20;e++){const s=cs+.1+k*1.5,l=min(1.5,he-s);face("plain",[s,fy+G0,-HW+e*1.5],[l,0,0],[0,0,1.5],[0,1,0],(k+e)%2?[.5,.52,.49]:[.42,.45,.43],null,1.5);}
    face("plain",[cs+1.7,fy+G0+.015,-4.4],[6.6,0,0],[0,0,8.8],[0,1,0],[.34,.12,.1],null,1.4);for(const [a0,a1,d0,d1] of [[1.85,8.15,-4.25,-4.1],[1.85,8.15,4.1,4.25],[1.85,2,-4.25,4.25],[8,8.15,-4.25,4.25]])face("plain",[cs+a0,fy+G0+.025,d0],[a1-a0,0,0],[0,0,d1-d0],[0,1,0],[.78,.62,.3],null,2);
    yield;
    // filing cabinets, a safe, the flag, a clock (its dial and its hands: below)
    for(let k=0;k<9;k++){const d=5.2+k*.62,q=[.36,.4,.36].map(v=>v*(.92+.16*H(k,i,0x8c7)));if(k>4)continue;for(const e of [1]){box("plain",he-.62,fy,e*d-.28,he-.04,fy+1.36,e*d+.28,q);for(let j=0;j<4;j++){box("plain",he-.645,fy+.06+j*.33,e*d-.25,he-.62,fy+.36+j*.33,e*d+.25,q.map(v=>v*1.18));box("plain",he-.67,fy+.24+j*.33,e*d-.07,he-.645,fy+.27+j*.33,e*d+.07,[.7,.7,.66]);}}}put(he-.7,he,4.9,8,fy-.2,fy+1.4);
    box("plain",cs+.5,fy,13.4,cs+1.6,fy+1.5,14.7,[.2,.22,.22]);box("plain",cs+.62,fy+.12,13.36,cs+1.48,fy+1.4,13.4,[.28,.3,.3]);box("plain",cs+.95,fy+.72,13.28,cs+1.2,fy+.77,13.36,[.72,.7,.62]);put(cs+.4,cs+1.7,13.3,15,fy-.2,fy+1.6);
    tube("plain",cs+9.4,cs+9.44,fy+1.3,-5.2,.001,DK,3);box("plain",he-.7,fy,-5.03,he-.64,fy+2.5,-4.97,[.62,.5,.24]);
    yield;
    // the table with the map under a lamp, chairs, desks with screens along the back, two bunks, the flag, a red telephone
    const T0=cs+5,wood=[.42,.30,.19],tm=(s,d,w,l)=>{box("plain",s-w/2,fy+.78,d-l/2,s+w/2,fy+.86,d+l/2,wood);for(const a of [-1,1])for(const c of [-1,1])box("plain",s+a*(w/2-.12)-.04,fy,d+c*(l/2-.12)-.04,s+a*(w/2-.12)+.04,fy+.78,d+c*(l/2-.12)+.04,[.22,.2,.18]);};tm(T0,0,2.1,4.4);put(T0-1.05,T0+1.05,-2.2,2.2,fy-.2,fy+.9);
    const chair=(s,d,f)=>{box("plain",s-.23,fy+.42,d-.23,s+.23,fy+.48,d+.23,DK);box("plain",f>0?s-.23:s+.18,fy+.48,d-.22,f>0?s-.18:s+.23,fy+.98,d+.22,DK);box("plain",s-.03,fy,d-.03,s+.03,fy+.42,d+.03,[.5,.5,.5]);};for(const d of [-1.5,0,1.5]){chair(T0-1.55,d,1);chair(T0+1.55,d,-1);}
    for(const d of [-11,-8,8,11]){tm(he-1.1,d,.8,2.4);box("plain",he-1.05,fy+.86,d-.75,he-.98,fy+1.5,d-.05,DK);box("plain",he-1.05,fy+.86,d+.05,he-.98,fy+1.5,d+.75,DK);chair(he-2,d,-1);put(he-1.5,he,d-1.2,d+1.2,fy-.2,fy+1.5);}
    for(const d of [-13.6]){for(const y of [.45,1.55]){box("plain",cs+2,fy+y,d-.45,cs+4,fy+y+.14,d+.45,[.5,.52,.44]);box("plain",cs+2.05,fy+y+.14,d-.4,cs+2.5,fy+y+.24,d+.4,[.8,.8,.76]);}for(const s of [2,3.95])for(const e of [-.45,.4])box("plain",cs+s,fy,d+e,cs+s+.05,fy+2.1,d+e+.05,[.3,.32,.3]);put(cs+2,cs+4,d-.5,d+.5,fy-.2,fy+1.7);}
    box("plain",T0+.55,fy+.86,1.6,T0+.8,fy+.95,1.95,[.62,.07,.05]);box("plain",T0+.6,fy+.95,1.62,T0+.75,fy+.99,1.93,[.4,.04,.03]);for(const d of [-1.1,1.1]){box("plain",T0-.012,fy+2.25,d-.012,T0+.012,fy+3.6,d+.012,DK);box("plain",T0-.3,fy+2.12,d-.55,T0+.3,fy+2.26,d+.55,[.1,.3,.2]);box("lamp",T0-.24,fy+2.1,d-.5,T0+.24,fy+2.125,d+.5,[1,.93,.72],1.2);}for(const [d,y] of [[-2.4,.87],[1.0,.87],[-.4,.87]])box("plain",T0-.95,fy+y,d,T0-.73,fy+y+.012,d+.3,[.85,.84,.78]);
    const pic=(w,h,f,s,y,d,sw,sh,n,own)=>{const t=canvas(w,h,f);t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;const m=new THREE.MeshBasicMaterial({map:t,name:"bunker picture",side:THREE.DoubleSide}),q=[],e=n==="up"?[[s-sw/2,y,d-sh/2],[s-sw/2,y,d+sh/2],[s+sw/2,y,d+sh/2],[s+sw/2,y,d-sh/2]]:[[s,y,d-sw/2],[s,y,d+sw/2],[s,y+sh,d+sw/2],[s,y+sh,d-sw/2]],p=e.map(v=>V(...v)),ge=new THREE.BufferGeometry(),mir=b.mirror?-1:1;for(const k of [0,1,2,0,2,3])q.push(...p[k]);ge.setAttribute("position",new THREE.Float32BufferAttribute(q,3));let uv=n==="up"?[[0,0],[1,0],[1,1],[0,1]]:[[0,0],[1,0],[1,1],[0,1]];if((mir<0)!==(n==="back"))uv=uv.map(([a,c])=>[1-a,c]);ge.setAttribute("uv",new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(k=>uv[k]),2));const o=new THREE.Mesh(ge,m);o.userData.own=true;m.color.setScalar(own||.8);g.add(o);return o;};
    // the map is the country as it is: whose land, where the towns are
    const G=F.lands&&F.lands.grid,land=(x,W,Hh)=>{x.fillStyle="#7f9aa6";x.fillRect(0,0,W,Hh);if(!G)return;const cw=W/G.W,ch=Hh/G.H,hue=[36,96,62,18,140,44,200,28,350,80,52,110,24,70,160,8,300,250];for(let r=0;r<G.H;r++)for(let c=0;c<G.W;c++){const k=r*G.W+c;if(!G.land[k])continue;const o=G.own[k];x.fillStyle="hsl("+(hue[o%18])+",44%,"+(o===i?40:58)+"%)";x.fillRect(c*cw,r*ch,cw+1,ch+1);}x.fillStyle="#20201e";F.places.forEach(([n,X0,Z0])=>{const u=(X0-G.X0)/G.CELL*cw,v=(Z0-G.Z0)/G.CELL*ch;x.fillRect(u-3,v-3,6,6);x.font="700 17px Arial";x.fillText(n,u+7,v+5);});};
    yield;
    const asp=G?G.H/G.W:.6;pic(1024,round(1024*asp),x=>{land(x,1024,round(1024*asp));x.strokeStyle="rgba(150,20,14,.85)";x.lineWidth=5;const [,X0,Z0]=F.places[i];if(G){const u=(X0-G.X0)/G.CELL*1024/G.W,v=(Z0-G.Z0)/G.CELL*1024/G.W;x.beginPath();x.arc(u,v,46,0,PI*2);x.stroke();for(const w of (C.polwar&&C.polwar.allWars?C.polwar.allWars():[])){if(!w.sides.includes(nation))continue;const j=Q.index(w.sides[0]===nation?w.sides[1]:w.sides[0]);if(j<0||!F.places[j])continue;const [,X1,Z1]=F.places[j],e=(X1-G.X0)/G.CELL*1024/G.W,f=(Z1-G.Z0)/G.CELL*1024/G.W;x.beginPath();x.moveTo(u,v);x.lineTo(e,f);x.stroke();}}},T0,fy+.875,0,1.9,min(4.1,1.9/asp),"up",.95);
    yield;
    pic(1024,round(1024*asp),x=>{x.fillStyle="#04120d";x.fillRect(0,0,1024,900);x.save();x.globalCompositeOperation="source-over";land(x,1024,round(1024*asp));x.globalCompositeOperation="multiply";x.fillStyle="#1f7a55";x.fillRect(0,0,1024,900);x.restore();x.strokeStyle="rgba(90,255,180,.5)";for(let k=1;k<8;k++){x.beginPath();x.moveTo(k*128,0);x.lineTo(k*128,900);x.moveTo(0,k*110);x.lineTo(1024,k*110);x.stroke();}},he-.06,fy+1.25,0,5.4*.62/asp>7?7:5.4*.62/asp,3.35*.62,"",1);
    yield;
    for(const d of [-11,-8,8,11])for(const e of [-.4,.4])pic(128,96,x=>{x.fillStyle="#07130f";x.fillRect(0,0,128,96);x.fillStyle="#58e0a0";for(let k=0;k<9;k++)x.fillRect(8,8+k*9,20+H(k,d*3+e,0x8b1)*86,3);},he-1.056,fy+.9,d+e,.62,.52,"",1);
    yield;
    {const d=6.4,y=fy+2.4;box("plain",he-.05,y-.21,d-.21,he-.005,y+.21,d+.21,DK);pic(128,128,x=>{x.fillStyle="#efece0";x.fillRect(0,0,128,128);x.fillStyle="#1b1d1c";x.translate(64,64);for(let k=0;k<60;k++){x.save();x.rotate(k*PI/30);x.fillRect(k%5?-.6:-1.8,-58,k%5?1.2:3.6,k%5?4:9);x.restore();}x.font="700 17px Arial";x.textAlign="center";x.textBaseline="middle";for(let k=1;k<13;k++)x.fillText(k,sin(k*PI/6)*40,-cos(k*PI/6)*40+1);},he-.053,y-.19,d,.38,.38,"",.9);
      const p=V(he-.053,y,d),q=V(he-1,y,d);if(C.clock)C.clock.hang({group:g,x:p[0],y:p[1],z:p[2],yaw:Math.atan2(q[0]-p[0],q[2]-p[2]),r:.17,d1:.006,d2:.011,th:.004,wh:.013,wm:.009});}
    yield;
    if(C.flags&&C.flags.paint)pic(384,256,x=>safe(()=>C.flags.paint(x,C.flags.designFor(nation),384,256)),he-.75,fy+1.35,-4.15,1.65,1.1,"",.85);
    yield;
    pic(1024,256,x=>{x.clearRect(0,0,1024,256);x.fillStyle="#46514d";x.fillRect(0,0,1024,256);x.fillStyle="#e7e2cf";x.font="800 118px 'Arial Narrow',Arial";x.textAlign="center";x.fillText(Q.name(i).toUpperCase(),512,120,980);x.font="600 64px 'Arial Narrow',Arial";x.fillText("WAR ROOM",512,214);},cs-.02,fy+3.85,0,8,2,"",.8);

    for(const k in X){yield;const T=X[k];if(!T.P.length)continue;const m=new THREE.Mesh(heap(T),M[k]);m.name="bunker "+k;g.add(m);}
    yield;
    // ---- the two leaves
    const leaf=[-1,1].map(e=>{const w=RW+.35,m=new THREE.Mesh(new THREE.BoxGeometry(...(abs(b.ux)>.5?[.45,RH+.1,w]:[w,RH+.1,.45])),M.steel);m.castShadow=m.receiveShadow=true;m.name="blast door";m.userData.dynamic=true;g.add(m);return{m,e,w};});
    const L={i,b,g,cols,leaf,open:0,at,y0,fy,recs:[],things:[],ped:[],ground:0,table:null,done:book()[i]?book()[i].d:1,sig:""};
    root.add(g);g.updateMatrixWorld(true);GATES[i].near(true);
    // ---- solid: the mound, the sides of the ramp, the hall
    for(const d of [-1,1]){put(-.6,19,d>0?RW:-12.4,d>0?12.4:-RW,-DROP,5.6);put(19,RL,d>0?RW:-RW-1,d>0?RW+1:-RW,-DROP-1,-.6);put(RL-.5,he,d>0?HW:-HW-1,d>0?HW+1:-HW,fy-1,cy+.4);put(RL-.6,RL,d>0?RW:-HW,d>0?HW:-RW,fy-1,cy+.4);}
    put(19,27,-9,9,.15,3.4);put(he,he+1,-HW,HW,fy-1,cy+.4);for(let s=hs+6.5;s<hs+CMD;s+=6.4)for(const d of [-1,1])put(s-.35,s+.35,d>0?HW-.55:-HW,d>0?HW:-HW+.55,fy-.5,cy);L.gate=put(.2,.8,-RW,RW,-1,RH);
    if(C.colliderAddMany)C.colliderAddMany(cols);else{for(const c of cols)C.colliders.push(c);C.markCollidersDirty&&C.markCollidersDirty();}
    // ---- the earth is gone where it is
    const r0=at(0,0),r1=at(RL,0),h1=at(he,0),lx=x=>(x-r0.x)*b.ux,ls=(x,z)=>(x-r0.x)*b.ux+(z-r0.z)*b.uz,ax=abs(b.ux)>.5,base={dry:true,owner:"under",mode:"city"},mid=(p,q)=>[(p.x+q.x)/2,(p.z+q.z)/2];
    let c=mid(r0,r1);L.ramp=C.addCarving(Object.assign({kind:"box",cx:c[0],cz:c[1],hw:ax?RL/2:RW,hd:ax?RW:RL/2,yaw:0,y0:y0-DROP,y1:y0+RH,open:true,floorFn:(x,z)=>y0+deep(ls(x,z)),roofFn:(x,z)=>y0+deep(ls(x,z))+RH},base));
    c=mid(r1,h1);L.room=C.addCarving(Object.assign({kind:"box",cx:c[0],cz:c[1],hw:ax?HL/2+.05:HW,hd:ax?HW:HL/2+.05,yaw:0,y0:y0+fy,y1:y0+cy,open:false},base));
    // a room like every other room under this world: what goes through a roof goes through this one (systems/craters.js)
    L.cell={cx:c[0],cz:c[1],hw:L.room.hw,hd:L.room.hd,yaw:0,y0:y0+fy,y1:y0+cy,surf:y0,lid:-cy,lidCE:-cy*1.6,name:g.name,breaches:[],mode:"city",carve:L.room,grp:g,cols:[],under:i};if(C.bunkerSpaceRooms)C.bunkerSpaceRooms.push(L.cell);
    L.holes=[];for(let s=4;s<CUT-1.2;s+=3.2){const q=at(s,0);L.holes.push({x:q.x,z:q.z,r:4.95,y:y0});}
    const t=at(T0-1.35,.9);L.table={x:t.x,y:y0+fy,z:t.z};L.below=v=>!!v&&v.y<y0-3&&ls(v.x,v.z)>0&&ls(v.x,v.z)<he+1&&abs((v.x-r0.x)*b.vx+(v.z-r0.z)*b.vz)<HW+1;L.where=v=>[ls(v.x,v.z),(v.x-r0.x)*b.vx+(v.z-r0.z)*b.vz];
    L.bay=bay;L.V=V;L.box=box;swing(L,0);store(L,st);return L;}
  /* THE ROOF COMES DOWN. What hung over the hole is gone from the ceiling, its edge is ragged; what it was lies under it in a heap, with
     the iron sticking out; the day falls in, and all round it is black. */
  function openRoof(L){
    const h=L.cell.breaches[0]||{x:L.cell.cx,z:L.cell.cz,r:5},r=h.r||5,x0=h.x!=null?h.x:h.cx,z0=h.z!=null?h.z:h.cz,M=mats(),y=L.y0+L.fy,[hs]=L.where({x:x0,z:z0}),hd=L.where({x:x0,z:z0})[1];if(hs<RL||hs>RL+HL)return;
    for(const m of L.g.children){if(!m.isMesh||!/^bunker (ceil|plain|lamp|wall|floor)$/.test(m.name))continue;const P=m.geometry.attributes.position,K=m.geometry.attributes.color,roof=m.name!=="bunker floor";
      for(let t=0;t<P.count;t+=3){const cx=(P.getX(t)+P.getX(t+1)+P.getX(t+2))/3,cy=(P.getY(t)+P.getY(t+1)+P.getY(t+2))/3,cz=(P.getZ(t)+P.getZ(t+1)+P.getZ(t+2))/3,d=hypot(cx-x0,cz-z0);
        if(roof&&cy>y+HH-2.1&&d<r*(.8+.24*H(round(cx*2),round(cz*2),0x8f1)))for(let k=0;k<3;k++)P.setXYZ(t+k,cx,cy,cz);}
      for(let k=0;k<P.count;k++){const d=hypot(P.getX(k)-x0,P.getZ(k)-z0),up=P.getY(k)-y,soot=.2+.8*min(1,max(0,(d-r*(.5+.5*H(round(P.getX(k)*.7),round(P.getZ(k)*.7),0x8f5)))/(r*2.6))),day=up<2.5?.42*Math.exp(-d*d/(r*r*.8)):.12*Math.exp(-d*d/(r*r*3)),a=m.name==="bunker lamp"&&d<r*2.6?.12:1;K.setXYZ(k,K.getX(k)*soot*a+day,K.getY(k)*soot*a+day*.98,K.getZ(k)*soot*a+day*.93);}
      P.needsUpdate=K.needsUpdate=true;}
    // the heap: a low cone of earth, slabs on it, bent iron
    const seed=L.i*17+3,g=new THREE.CircleGeometry(r*1.05,26,0,PI*2),G2=new THREE.BufferGeometry(),P=[],K=[],U=[],top=(x,z)=>{const d=hypot(x,z)/(r*1.02);return max(0,1-d)*(1.5+.9*H(round(x*1.3),round(z*1.3),seed));};g.dispose();const A=22,B=6;for(let a=0;a<A;a++)for(let k=0;k<B;k++){const c=(a_,k_)=>{const an=a_/A*PI*2,q=k_/B*r*1.02*(1+.12*sin(an*3+seed)),x=cos(an)*q,z=sin(an)*q;return[x0+x,y+.03+top(x,z),z0+z,k_/B];},q=[c(a,k),c(a,k+1),c(a+1,k+1),c(a+1,k)];for(const e of [0,2,1,0,3,2]){const v=q[e],s=.3+.34*(1-v[3]);P.push(v[0],v[1],v[2]);U.push(v[0]/2.6,v[2]/2.6);K.push(s,s*.95,s*.86);}}
    G2.setAttribute("position",new THREE.Float32BufferAttribute(P,3));G2.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));G2.setAttribute("color",new THREE.Float32BufferAttribute(K,3));G2.computeVertexNormals();L.g.add(new THREE.Mesh(G2,M.earth));
    const slab=new THREE.MeshLambertMaterial({map:M.ceil.map,color:0x97938a,name:"bunker slab"}),iron=new THREE.MeshLambertMaterial({color:0x5a3a28,name:"bunker iron"});for(const m of [slab,iron])if(C.groundMaskExempt)C.groundMaskExempt(m);
    for(let k=0;k<26;k++){const v=n=>H(k,n,0x8f2+seed),a=v(1)*PI*2,q=r*Math.sqrt(v(2))*1.15,big=k<7,w=big?1.5+v(3)*1.6:.3+v(3)*.7,l=big?1.1+v(4)*1.3:.25+v(4)*.6,t=big?.42:.16+v(5)*.2,x=cos(a)*q,z=sin(a)*q,ge=new THREE.BoxGeometry(w,t,l,2,1,2),P2=ge.attributes.position;for(let n=0;n<P2.count;n++){const e=H(round(P2.getX(n)*9)+k,round(P2.getZ(n)*9)+round(P2.getY(n)*9)*5,0x8f3)-.5;P2.setXYZ(n,P2.getX(n)+e*w*.2,P2.getY(n),P2.getZ(n)-e*l*.24);}ge.computeVertexNormals();
      const m=new THREE.Mesh(ge,slab);m.position.set(x0+x,y+top(x,z)+t*.3,z0+z);m.rotation.set((v(6)-.5)*(big?1:2.4),v(7)*PI*2,(v(8)-.5)*(big?.9:2.4));L.g.add(m);if(big)for(let e=0;e<4;e++){const i=new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(w*.4,0,(e-1.5)*l*.22),new THREE.Vector3(w*.4+.4+v(9)*.3,.05,(e-1.5)*l*.22),new THREE.Vector3(w*.4+.6+v(10)*.4,(v(11+e)-.35)*.9,(e-1.5)*l*.25)),6,.014,5),iron);m.add(i);}}
    // the torn edge of the roof, with its iron hanging
    for(let k=0;k<30;k++){const v=n=>H(k,n,0x8f4+seed),a=(k+v(1)*.6)/30*PI*2,q=r*(1.02+.08*v(2)),m=new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0,0,0),new THREE.Vector3(-.35,.02,0),new THREE.Vector3(-.5-.3*v(3),-.3-1.1*v(4),(v(5)-.5)*.4)),6,.016,5),iron);m.position.set(x0+cos(a)*q,y+HH-.1,z0+sin(a)*q);m.rotation.y=-a;L.g.add(m);}
    const c={minX:x0-r*.5,maxX:x0+r*.5,minZ:z0-r*.5,maxZ:z0+r*.5,y0:y-.3,y1:y+1.2,tag:"bunker:"+L.i};L.cols.push(c);if(C.colliderAdd)C.colliderAdd(c);else C.colliders.push(c);
    // the machines under it are scrap
    for(const q of L.recs)if(q.r&&!q.r.destroyed&&hypot(q.x-x0,q.z-z0)<r*2.8){if(C.cityWreckUnit)safe(()=>C.cityWreckUnit(q.r));}
    L.g.updateMatrixWorld(true);}
  function swing(L,k){L.open=k;for(const f of L.leaf){const d=f.e*(f.w/2+k*(RW+.05)),q=L.at(.45,d);f.m.position.set(q.x,L.y0+RH/2,q.z);f.m.updateMatrixWorld(true);}L.gate.y0=k>.6?1e5:L.y0-1;L.gate.y1=k>.6?1e5+1:L.y0+RH;}

  Object.assign(API,{kit,pile,heap,track,mats,canvas});

  // ================================================================ what stands in it
  /* Real machines: whoever gets down there can climb into a tank and drive it out up the ramp. */
  const HEAD=(b,e)=>Math.atan2(-e*b.vx,-e*b.vz);
  function store(L,st){
    const b=L.b,M=C.milModels,want=[];let n=0;const next=()=>n++;for(let k=0;k<st.tanks;k++)want.push(["m1_abrams",next()]);for(let k=0;k<st.launchers;k++)want.push(["m270_mlrs",next()]);if(st.patriot)want.push(["patriot_launcher",next()]);want.push(["bradley_ifv",next()]);L.sig=JSON.stringify(st);
    const free=[];while(n<12)free.push(n++);
    if(M&&M.load&&C.citySpawnMilitaryUnit){const ids=[...new Set(want.map(w=>w[0]))],go=()=>{const it=want.slice(),step=()=>{if(L.dead||!it.length)return;const [id,k]=it.shift(),[s,e]=L.bay(k),q=L.at(s,e*10),seed=1+k*7+L.i*31;const f=function*(){if(M.prepare)yield*M.prepare(id,{seed,nation:Q.id(L.i)});yield 0;const made=safe(()=>M.build(id,{seed,nation:Q.id(L.i)}),null);yield 0;if(L.dead||!made)return;const r=safe(()=>C.citySpawnMilitaryUnit(id,q.x,q.z,HEAD(b,e),{hot:true,nation:Q.id(L.i),made,y:L.y0+L.fy}),null);if(r){L.recs.push({r,x:q.x,z:q.z,id});if(L.shade)L.shade(s,e*10,/hmmwv|fmtv/.test(id)?3.1:4.4,/patriot|fmtv|m270/.test(id)?10:id==="m1_abrams"?9.4:8.4);if(C.groundMaskSpare)C.groundMaskSpare(r.group);}step();};
          if(C.inPieces)C.inPieces(f(),{name:"what stands in a bunker",soon:true});else for(const g=f();!g.next().done;);};step();},p=M.load(ids);if(p&&p.then)p.then(go,()=>{});else go();}
    // the missiles on their cradles, crates, drums, the one behind the fence
    const T=[],mesh=(ge,m,s,y,d,rot)=>{const q=L.at(s,d),o=new THREE.Mesh(ge,m);o.position.set(q.x,L.y0+L.fy+y,q.z);if(rot!=null)o.rotation.y=rot;L.g.add(o);T.push(o);return o;},lam=(c,n)=>{const k="m"+c;return lam[k]||(lam[k]=new THREE.MeshLambertMaterial({color:c,name:n||"bunker store"}));},along=Math.atan2(b.vx,b.vz);
    const box_=(k)=>{const key="box"+k;if(lam[key])return lam[key];const [bg,ink]=[["#59633c","#d8cf9a"],["#8b7146","#2c241a"],["#474f34","#d8cf9a"]][k],WORD=["AMMUNITION","SPARE PARTS","ROCKETS 122"][k];const t=canvas(256,256,x=>{x.fillStyle=bg;x.fillRect(0,0,256,256);for(let q=0;q<5;q++){x.fillStyle="rgba(0,0,0,"+(.04+H(q,k,0x8e1)*.14)+")";x.fillRect(0,q*51.2,256,51.2);x.fillStyle="rgba(0,0,0,.55)";x.fillRect(0,q*51.2-1.5,256,3);}for(let q=0;q<700;q++){x.fillStyle=H(q,k,0x8e2)<.6?"rgba(0,0,0,.12)":"rgba(255,245,215,.1)";x.fillRect(H(q,k,0x8e3)*256,H(q,k,0x8e4)*256,6+H(q,k,0x8e5)*40,1.4);}x.fillStyle="rgba(0,0,0,.3)";for(const u of [0,222]){x.fillRect(u,0,34,256);}x.fillStyle=bg;for(const u of [2,224])x.fillRect(u,2,30,252);x.fillStyle="rgba(20,20,18,.8)";for(const u of [17,239])for(let q=0;q<5;q++)x.fillRect(u-2,q*51.2+23,4,4);x.fillStyle=ink;x.globalAlpha=.8;x.font="800 25px 'Arial Narrow',Arial";x.textAlign="center";x.fillText(WORD,128,122,170);x.font="600 17px Arial";x.fillText("LOT "+(100+k*317),128,150);});return lam[key]=new THREE.MeshLambertMaterial({map:t,color:0xd2d2cc,name:"bunker crate"});};
    const DRUM=lam.drum||(lam.drum=new THREE.LatheGeometry([[0,0],[.27,0],[.29,.02],[.285,.05],[.285,.28],[.302,.3],[.285,.32],[.285,.57],[.302,.59],[.285,.61],[.285,.85],[.29,.88],[.275,.88],[.27,.85],[0,.85]].map(q=>new THREE.Vector2(...q)),22));
    // what is heavy lies dark on the floor
    const SHM=lam.shade||(lam.shade=(()=>{const t=canvas(128,128,x=>{const I=x.createImageData(128,128);for(let v=0;v<128;v++)for(let u=0;u<128;u++){const a=max(0,abs(u/63.5-1)-.55)/.45,c=max(0,abs(v/63.5-1)-.55)/.45,q=max(0,1-hypot(a,c));I.data[(v*128+u)*4+3]=255*q*q*(3-2*q);}x.putImageData(I,0,0);}),m=new THREE.MeshBasicMaterial({map:t,color:0x0a0b0c,transparent:true,opacity:.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,name:"bunker shade"});return m;})()),shade=(s,d,ls,ld)=>{const g=new THREE.PlaneGeometry(ls,ld);g.rotateX(-PI/2);if(abs(b.ux)<.5)g.rotateY(PI/2);const o=mesh(g,SHM,s,G0+.02,d);o.renderOrder=1;};L.shade=shade;
    const solid=(s0,s1,d0,d1,h)=>{const p=L.at(s0,d0),q=L.at(s1,d1),c={minX:min(p.x,q.x),maxX:max(p.x,q.x),minZ:min(p.z,q.z),maxZ:max(p.z,q.z),y0:L.y0+L.fy-.3,y1:L.y0+L.fy+h,tag:"bunker:"+L.i};L.cols.push(c);if(C.colliderAdd)C.colliderAdd(c);else C.colliders.push(c);};
    let left=st.missiles;const body=()=>{const g=new THREE.Group(),tube=new THREE.CylinderGeometry(.33,.33,5.6,20),nose=new THREE.CylinderGeometry(.03,.33,1.3,20),A=lam(0xd3d1c4,"missile"),D=lam(0x3a3d3a);const a=new THREE.Mesh(tube,A),n=new THREE.Mesh(nose,A),t=new THREE.Mesh(new THREE.CylinderGeometry(.335,.335,.16,20),lam(0x9a2f22)),e=new THREE.Mesh(new THREE.CylinderGeometry(.2,.28,.34,16),D);for(const o of [a,n,t,e]){o.rotation.x=PI/2;g.add(o);}n.position.z=3.45;t.position.z=1.7;e.position.z=-2.95;for(let k=0;k<4;k++){const f=new THREE.Mesh(new THREE.BoxGeometry(.03,.62,.85),D);f.position.set(cos(k*PI/2+PI/4)*.52,sin(k*PI/2+PI/4)*.52,-2.3);f.rotation.z=k*PI/2-PI/4;g.add(f);}return g;};
    for(const k of free){const [s,e]=L.bay(k);
      if(left>0){const n=min(4,left);left-=n;for(let j=0;j<n;j++){const ds=(j%2?1.1:-1.1),y=j<2?.85:1.95,q=L.at(s+ds,e*10),o=body();o.position.set(q.x,L.y0+L.fy+y,q.z);o.rotation.y=HEAD(b,e);L.g.add(o);T.push(o);}
        for(const d of [8,12])for(let y=0;y<(n>2?2:1);y++){const h=.42+y*1.1;mesh(new THREE.BoxGeometry(...(abs(b.ux)>.5?[3.4,.14,.22]:[.22,.14,3.4])),lam(0x5d6a3e),s,h,e*d);for(const a of [-1.65,0,1.65])mesh(new THREE.BoxGeometry(.12,y?1.1:.42,.12),lam(0x5d6a3e),s+a,y?1.0:.21,e*d);}solid(s-1.8,s+1.8,e>0?6.4:-13.4,e>0?13.4:-6.4,n>2?2.4:1.3);continue;}
      for(let j=0;j<7;j++){const h=x=>H(k*9+j,L.i*5+x,0x8d1),w=.9+.5*h(1),l=1.1+.9*h(2),t=.5+.35*h(3),d=e*(12.6-floor(j/3)*1.9),ss=s-1.8+(j%3)*1.75,two=h(4)<.5,c=floor(h(5)*3);for(let y=0;y<(two?2:1);y++)mesh(new THREE.BoxGeometry(w,t,l),box_(c),ss,t/2+y*(t+.02),d,along+(h(6+y)-.5)*.16);shade(ss,d,(l+.7),(w+.9));if(j<2){mesh(DRUM,lam(h(8)<.5?0x5a261b:0x36402b),ss+.3,0,e*7.4);shade(ss+.3,e*7.4,1.1,1.1);}}
      solid(s-2.4,s+2.4,e>0?8.4:-13.6,e>0?13.6:-8.4,1.5);}
    if(st.warheads){const s=RL+CMD-2.2,d=12;const c=mesh(new THREE.CylinderGeometry(.42,.42,2.6,22),lam(0x3b4038),s,.95,d);c.rotation.set(PI/2,0,along);const n=mesh(new THREE.SphereGeometry(.42,20,12),lam(0x3b4038),s,.95,d-1.3);void n;mesh(new THREE.BoxGeometry(1.1,.5,2.2),lam(0x9b8428),s,.25,d);for(let k=0;k<7;k++){mesh(new THREE.BoxGeometry(.05,2.4,.05),lam(0x83898b),s-2,1.2,d-2.7+k*.9);}mesh(new THREE.BoxGeometry(.05,.05,5.6),lam(0x83898b),s-2,2.4,d,along);mesh(new THREE.BoxGeometry(.05,.05,5.6),lam(0x83898b),s-2,1.2,d,along);solid(s-2.1,s+1.6,d-2.8,d+2.8,2.4);}
    for(const o of T)o.traverse(m=>{if(m.isMesh&&C.groundMaskExempt)C.groundMaskExempt(m.material);});L.things=T;L.g.updateMatrixWorld(true);}

  // ================================================================ who is in it
  function people(L){
    const p=C.player.pos,v=L.where(p);if(!F.soldier||hypot(v[0]-30,v[1])>150||L.cell.breached)return;const i=L.i,y=L.y0+L.fy,row=Q.row(i),by=row.over!=null?row.over:i,yours=Q.yours(i);
    const man=(s,d,face,o,H_)=>{const q=L.at(s,d);q.face=face;const m=safe(()=>F.soldier(by,q,Object.assign({pieces:true},o||{}),H_),null);if(!m)return null;m.pos.y=y;if(m.group)m.group.position.y=y;m._floorY=y;m.staffPost={x:q.x,z:q.z,face};L.ped.push(m);if(C.groundMaskSpare&&m.char)C.groundMaskSpare(m.char.group);return m;},b=L.b,up=Math.atan2(-b.ux,-b.uz);
    if(!L.guards)L.guards=[[RL+2.2,-4.2,up],[RL+CMD-1.2,1.9,up],[RL+CMD-14,-3.4,Math.atan2(b.vx,b.vz)]].map(q=>({q,H:{}}));if(L.guards.length){const e=L.guards[0];if(man(e.q[0],e.q[1],e.q[2],null,e.H)||!e.H.J)L.guards.shift();}
    // the ruler, while there is war
    const in_=L.below(p)&&v[0]>RL-4,want=sheltered(i)&&!yours;if(!want&&L.ruler&&!in_&&!L.ruler.dead){for(const m of [L.ruler,L.body])if(m){const k=L.ped.indexOf(m);if(k>=0)L.ped.splice(k,1);if(!m.dead&&C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m));}L.ruler=L.body=null;}
    if(want&&!L.ruler&&!in_&&C.cityFirstKit){const r=Q.ruler(i),q=L.at(RL+CMD+7.1,0),m=safe(()=>C.cityFirstKit.person(Object.assign(q,{y}),{k:"ruler",seed:"ruler below:"+i+":"+r.name,name:r.name,gender:r.gender,outfit:"suit",aggr:.15,wealth:.9}),null);if(m){m.pos.y=y;if(m.group){m.group.position.y=y;m.group.rotation.y=up;}m.job=F.state?F.state.title(i,r.gender)+" of "+Q.short(i):"Ruler";m.nameKnown=true;m.staffPost={x:q.x,z:q.z,face:up};m._ruler=i;L.ruler=m;L.ped.push(m);L.body=man(RL+CMD+6.8,-3.2,up);}}}
  function gone(L){for(const m of L.ped){if(m.dead)continue;if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m));else if(m.group)m.group.removeFromParent();}L.ped=[];L.ruler=L.body=null;}
  function drop(L){
    L.dead=true;gone(L);for(const {r,x,z,id} of L.recs){if(!r||!r.pos)continue;if(r.destroyed||r.taken||hypot(r.pos.x-x,r.pos.z-z)>6){const q=book()[L.i];if(q&&id==="m1_abrams")q.lost=min(5,(q.lost||0)+1);continue;}r.destroyed=true;if(r.collider&&C.colliderRemove)safe(()=>C.colliderRemove(r.collider));if(r.group)r.group.removeFromParent();if(C.cityUnregisterMilitaryVehicle)C.cityUnregisterMilitaryVehicle(r);}
    if(C.colliderRemoveMany)C.colliderRemoveMany(L.cols);else{const s=new Set(L.cols);for(let k=C.colliders.length-1;k>=0;k--)if(s.has(C.colliders[k]))C.colliders.splice(k,1);C.markCollidersDirty&&C.markCollidersDirty();}
    if(GATES[L.i])GATES[L.i].near(false);C.removeCarving(L.ramp);C.removeCarving(L.room);for(const h of L.cell.breaches)C.removeCarving(h);if(L.cell.breachRim&&L.cell.breachRim.dispose)safe(()=>L.cell.breachRim.dispose());const R=C.bunkerSpaceRooms,k=R?R.indexOf(L.cell):-1;if(k>=0)R.splice(k,1);
    L.g.removeFromParent();L.g.traverse(m=>{if(m.geometry)m.geometry.dispose();if(m.userData&&m.userData.own&&m.material.map){m.material.map.dispose();m.material.dispose();}});if(API.live===L)API.live=null;}

  // ================================================================ on it goes
  if(C.groundMaskProvide)C.groundMaskProvide(()=>API.live&&!API.live.dead?API.live.holes:null);
  API.desk=()=>{const L=API.live;return L&&Q.yours(L.i)?{i:L.i,desk:L.table}:null;};
  let acc=.5,last=-1,ROOT=null,DUE=null;
  function begin(i){
    const D=DUE={i},up=L=>{if(DUE===D)DUE=null;API.live=L;if(book()[i].open&&C.breachBunker){C.breachBunker(L.cell,L.cell.cx,L.cell.cz,5);L.told=true;openRoof(L);}},all=function*(){up(yield* build(i));};
    if(C.inPieces)D.J=C.inPieces(all(),{name:"a bunker",soon:true});else for(const _ of all());}
  C.onUpdate&&C.onUpdate(41.997,dt=>{
    if(!C.FRONTIER)return;
    if(C.game&&(C.game.mode!=="city"||C.game.state&&C.game.state!=="playing"))return;const p=C.player&&C.player.pos;if(!p)return;const d=day();if(d!==last){if(last>=0)daily();last=d;}
    const L=API.live;if(L){const eye=C.quad&&C.quad.eye(),v=L.where(eye&&hypot(eye.x-L.at(0,0).x,eye.z-L.at(0,0).z)<40?eye:p),nearGate=v[0]>-16&&v[0]<14&&abs(v[1])<9,mine=Q.yours(L.i)||Q.likes(0,L.i)>-60&&!war(L.i),want=nearGate&&(mine||v[0]>.8)?1:0;if(L.open!==want){const k=want?min(1,L.open+dt/2.6):max(0,L.open-dt/2.6);if(L.open===0||L.open===1)if(C.sfx)safe(()=>C.sfx("clank",{volume:.7}));swing(L,k);}
      if(L.cell.breached&&!L.told){L.told=true;hit(L.i,"bomb");openRoof(L);for(const m of L.ped)if(m&&!m.dead&&m!==L.ruler&&C.cityKillPed&&hypot(m.pos.x-L.cell.breaches[0].x,m.pos.z-L.cell.breaches[0].z)<14)safe(()=>C.cityKillPed(m,{byPlayer:false,explosive:true},"bunker"));if(L.ruler&&!L.ruler.dead&&C.cityKillPed){L.shot=true;safe(()=>C.cityKillPed(L.ruler,{byPlayer:false,explosive:true},"bunker"));}}
      if(L.ruler&&L.ruler.dead&&!L.shot){L.shot=true;if(F.rulerDead)safe(()=>F.rulerDead.fall(L.i,"in the bunker",L.ruler));}}
    if((acc+=dt||0)<1)return;acc=0;register();called();const A=C.city&&C.city.arena;if(!A)return;if(A!==ROOT){ROOT=A;if(DUE&&DUE.J)DUE.J.drop();DUE=null;if(API.live)drop(API.live);}
    gates(A.root,p);
    const eye=C.quad&&C.quad.eye();let best=-1,bd=330;for(let i=0;i<F.bases.length;i++){const b=F.bases[i];if(!b||!b.size||!GATES[i]||!GATES[i].up)continue;const s=SITE(b),e=b.at(s[0]+20,s[1]),k=min(hypot(e.x-p.x,e.z-p.z),eye?hypot(e.x-eye.x,e.z-eye.z)+110:1e9)-(API.live&&API.live.i===i?90:0);if(k<bd){bd=k;best=i;}}
    /* a hall whose roof is open does not go while one looks into it; another base that wants its place takes it at once */if(API.live&&API.live.i!==best&&(best>=0||!API.live.cell.breached||C.unseen({x:API.live.cell.cx,z:API.live.cell.cz,y:API.live.y0,r:9,h:2})))drop(API.live);if(DUE&&(DUE.i!==best||API.live)){DUE.J.drop();DUE=null;}if(best>=0&&!API.live){if(!DUE)begin(best);if(DUE&&bd<60)DUE.J.finish();}if(API.live){const L=API.live;people(L);}
  });
})(window.CBZ);
