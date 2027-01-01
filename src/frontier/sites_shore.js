/* BY THE WATER: the lighthouses of Cape Harbor and Port Dawn, which stand with their towns (dress.js; towns.js `light`).
   One goes in at the foot, up a hundred and eight iron steps to the lamp, and out on the gallery round it.
     F.lighthouse(A, town, at)   at: metres off the town's middle. Its beam goes round by night. (sites.js: the hand that builds it) */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.SiteHand)return;
  const THREE=window.THREE,PI=Math.PI,H=(a,b,s)=>C.hash01(a,b,s||0),T=F.lettering,BEAMS=[];
  const f=.3,TOP=21.9,R0=3.3,R1=2.6,t=.3,N=20,R=y=>R0+(R1-R0)*(y-f)/(TOP-f);
  const LOOK=[
    {bands:["white","red"],cap:"red",trim:"red",wall:[0xe4e0d4,"clap"],roof:[0x575b60,"shingle"],hexes:{red:0x9c3327}},
    {bands:["white"],cap:"green",trim:"green",wall:[0xdfe3e0,"clap"],roof:[0x8a4a38,"shingle"],hexes:{green:0x2f5a4c}}
  ];
  function build(S,look){
    const K=S.K;
    S.paints(Object.assign({white:0xe2dfd5,lime:[0xe6e0cf,"adobe"],dark:0x25272a,iron:0x33383b,ironL:0x596064,stone:[0x8a8579,"rubble"],plain:0xa9a294,wall:look.wall,roof:look.roof,wood:0x7a5638,woodD:0x4a3323,plank:[0x8f6f50,"plank"],board:[0xb09a78,"board"],brass:0xb0904a,lensG:0xbfe0d8,rock:0x6f6b62,rockB:0x7d786d,cab:0x4f6656,rug:[0x7a3a2c,"rug"]},look.hexes));
    S.paint("trim",look.hexes[look.trim]);S.glow("lampOn",0xffe6b0,1.4);S.glow("lamp",0xffc877,1.3);
    // ---- the tower: a foot of rough stone, walls a hand thicker than they need to be, a window at every other turn of the stair
    K.cyl("stone",0,f/2,0,3.75,3.95,f,28);S.disc(0,0,3.8,f);K.solid(-2.7,2.7,-2.7,2.7,-.4,f-.1);
    const holes=[{i:[0],y0:f,y1:2.45,is:"open"},...[[7,5.7],[15,9.4],[6,13.2],[14,17]].map(([i,y])=>({i:[i],y0:y,y1:y+1.25,is:"win"}))],n=look.bands.length>1?7:1;
    for(let i=0;i<n;i++){const a=f+(TOP-f)*i/n,b=f+(TOP-f)*(i+1)/n,mine=[];for(const h of holes){const y0=Math.max(a,h.y0),y1=Math.min(b,h.y1);if(y1-y0>.02)mine.push(Object.assign({},h,{y0,y1}));}S.roundWall({k:look.bands[i%look.bands.length],in:"lime",x:0,z:0,r0:R(a),r1:R(b),y0:a,y1:b,t,n:N,holes:mine});}
    S.hang(true,R(1.3)-.13,{c:0,a:-.475,b:.475,w:.95,y0:f,y1:2.42,is:"door",hex:look.hexes[look.trim],label:"Lighthouse"},{});S.b("plain",-.7,.7,2.45,2.62,3.14,3.4);for(const s of [-1,1])S.b("plain",s*.6-.08,s*.6+.08,f,2.45,3.14,3.36);S.b("plain",-.9,.9,0,.15,3.7,4.3,2);
    S.board(0,2.95,R(2.95)+.02,1.0,.34,0,(x,W,h)=>T(x,"1871",W/2,h*.55,W*.9,h*.9,"#4a4438"),{clear:1});
    // ---- the stair, round an iron post
    const turns=108/28;K.cyl("iron",0,(TOP+f)/2,0,.14,.14,TOP-f,12);K.solid(-.13,.13,-.13,.13,f,TOP);
    S.winder({x:0,z:0,r0:.12,r1:y=>y>TOP-2.9?1.96:R(y)-t-.02,y0:f,y1:TOP,riser:.2,turns,a0:.25-turns,k:"ironL",t:.045});
    // ---- the lamp room and the gallery outside it
    S.fan("ironL",0,0,.12,1.96,TOP,.25,.75,.08,"iron");S.fan("ironL",0,0,1.96,3.5,TOP,0,1,.09,"iron");S.rail("iron",[[-1.92,0],[-.5,0]],TOP,.95,.28);
    S.band("dark",0,0,2.6,3.56,TOP-.21,TOP-.1,N);for(let i=0;i<16;i++){const a=(i+.5)/16*2*PI,s=Math.sin(a),c=Math.cos(a);K.bar("dark",s*2.66,TOP-1.0,c*2.66,s*3.4,TOP-.2,c*3.4,.09,.12);K.rod("dark",s*3.42,TOP,c*3.42,s*3.42,TOP+1.05,c*3.42,.028,6);}
    for(const [y,r] of [[TOP+1.05,.03],[TOP+.55,.018]]){const G=new THREE.TorusGeometry(3.42,r,6,48);G.rotateX(PI/2);G.translate(0,y,0);K.put("dark",G);}S.ring(0,0,3.5,.12,TOP,TOP+1.1,null,8);
    S.roundWall({k:"dark",x:0,z:0,r0:2.04,y0:TOP,y1:TOP+3.0,t:.07,n:N,trim:"dark",in:"white",holes:[{i:Array.from({length:17},(_,i)=>(i+12)%N),y0:TOP+.75,y1:TOP+2.75,is:"win",bar:0},{i:[9,10,11],y0:TOP,y1:TOP+2.35,is:"open"}]});
    for(let i=0;i<N;i+=3){if(i>7&&i<12)continue;const a=(i+.5)/N*2*PI;K.rod("dark",Math.sin(a)*2.0,TOP+.75,Math.cos(a)*2.0,Math.sin(a)*2.0,TOP+2.75,Math.cos(a)*2.0,.03,5);}
    // the lens: rings of ground glass one over the other, as tall as a man, a lamp in the middle of it
    K.cyl("dark",0,TOP+.45,0,.42,.52,.9,16);K.solid(-.5,.5,-.5,.5,TOP,TOP+2.7);K.cyl("lampOn",0,TOP+1.7,0,.13,.13,.6,12);for(let i=0;i<9;i++){const u=(i-4)/4.6,r=.62*Math.sqrt(1-u*u*.72),y=TOP+1.7+u*.82;K.cyl("lensG",0,y,0,r,r,.13,18,0,0,true);K.cyl("brass",0,y+.08,0,r+.012,r+.012,.02,18,0,0,true);}
    for(let i=0;i<6;i++){const a=i/6*2*PI,s=Math.sin(a),c=Math.cos(a);K.bar("brass",s*.5,TOP+.88,c*.5,s*.66,TOP+1.7,c*.66,.03);K.bar("brass",s*.66,TOP+1.7,c*.66,s*.45,TOP+2.52,c*.45,.03);}
    // its roof: a cap, a ball that lets the heat of the lamp out, a vane
    K.cyl(look.cap,0,TOP+3.1,0,2.3,2.3,.2,N);K.cyl(look.cap,0,TOP+3.75,0,.75,2.28,1.1,N);K.cyl(look.cap,0,TOP+4.5,0,.2,.75,.4,N);S.ball(look.cap,0,TOP+4.9,0,.34,14);K.rod("dark",0,TOP+5.2,0,0,TOP+6.5,0,.025,6);K.bar("dark",-.55,TOP+5.9,0,.6,TOP+5.9,0,.035);K.bar("dark",-.62,TOP+5.9,0,-.3,TOP+5.9,0,.02,.26);
    S.light(-1.35,1.35,f+.01,TOP-.12,-1.35,1.35,[[0,3,1.2,.8],[0,9,1.2,.8],[0,15,1.2,.8]]);S.lampAt(0,2.9,4.2);S.b("dark",-.09,.09,2.72,2.78,3.2,3.6);K.cyl("lamp",0,2.66,3.56,.06,.09,.12,10);
    // ---- the keeper's house: two rooms, a stove, the log
    const h={x0:4.6,x1:11,z0:-3,z1:3.2,e:3.0},w=(c,o)=>Object.assign({c,w:.95,y0:1.15,y1:2.45,is:"win",panes:[2,2],hood:1},o),Y=f+.01;
    S.b("stone",h.x0-.12,h.x1+.12,0,f-.02,h.z0-.12,h.z1+.12);S.floor("plank",h.x0,h.x1,h.z0,h.z1,f,.1);S.walls({k:"wall",in:"board",x0:h.x0,x1:h.x1,z0:h.z0,z1:h.z1,y0:f,y1:h.e,t:.16,corner:"trim",f:[w(6.2),w(9.8)],b:[w(5.8),{c:7.6,w:.95,y0:f,y1:2.45,is:"door",hex:look.hexes[look.trim],label:"Keeper's house",hood:1},w(9.8)],l:[w(-1.6)],r:[w(-1.2),w(1.6)]});S.b("board",h.x0+.18,h.x1-.18,h.e-.05,h.e,h.z0+.18,h.z1-.18);
    S.gable({k:"roof",x0:h.x0,x1:h.x1,z0:h.z0,z1:h.z1,y:h.e,rise:2.5,axis:"x",over:.4,rake:.35,gable:"wall",under:"trim",wt:.14});S.chimney("stone",10.2,.1,3.9,6.5,.7,.7,"plain");S.b("plain",6.9,8.3,0,.16,3.35,4.1,2);S.lantern(8.5,2.2,3.36);S.lampAt(8.5,2.3,4.4);
    S.wall({k:"board",in:"board",x0:8.6,x1:8.6,z0:h.z0+.18,z1:h.z1-.18,y0:f,y1:h.e-.05,t:.07,s:1,holes:[{c:2.4,w:.94,y0:f,y1:2.35,is:"open"}]});
    S.stove(5.3,Y,-2.44,0);S.cabinets(7.1,Y,-2.5,0,2,{sink:.3});S.f("table",6.5,Y,.5,PI/2,{len:1.2,deep:.8,seats:2,tone:"warm"});S.f("armchair",5.4,Y,2.4,PI*.75,{tone:"warm"});K.cyl("dark",5.3,1.95,-2.62,.07,.07,2.0,8);S.b("rug",5.6,8.0,Y,Y+.015,-.5,1.6);
    S.f("bed",9.9,Y,-1.85,-PI/2,{len:1.95,wide:1.1,tone:"warm"});S.writingDesk(10.4,Y,1.5,1,1.3,{k:"wood",one:1});S.f("chair",9.6,Y,1.5,PI/2,{tone:"warm"});S.shelves(8.86,Y,-.4,1,1.0,1.9,{k:"wood"});S.clock(8.57,2.2,-.6,-PI/2,.22,{roman:1});S.pendant(6.5,h.e-.05,.5,.7,"iron");S.pendant(9.8,h.e-.05,.4,.7,"iron");
    S.board(4.8,1.95,.9,1.3,.9,PI/2,(x,W,hh)=>{x.fillStyle="#d9e0dc";x.fillRect(0,0,W,hh);x.fillStyle="#d8c9a0";x.beginPath();x.moveTo(0,0);x.lineTo(W*.42,0);x.bezierCurveTo(W*.3,hh*.3,W*.62,hh*.45,W*.36,hh*.62);x.bezierCurveTo(W*.2,hh*.8,W*.34,hh*.9,W*.28,hh);x.lineTo(0,hh);x.fill();x.strokeStyle="rgba(60,80,90,.5)";x.lineWidth=1;for(let i=1;i<5;i++){x.beginPath();x.moveTo(W*(.42+i*.08),0);x.bezierCurveTo(W*(.32+i*.09),hh*.3,W*(.62+i*.08),hh*.45,W*(.38+i*.1),hh);x.stroke();}x.font=Math.round(hh*.06)+"px Georgia, serif";x.fillStyle="#3a4a52";for(let i=0;i<34;i++)x.fillText(String(3+Math.floor(28*H(i,1,71))),W*(.55+.42*H(i,2,71)),hh*(.06+.9*H(i,3,71)));x.fillStyle="#9c3327";x.beginPath();x.arc(W*.45,hh*.44,hh*.022,0,7);x.fill();},{px:170});
    S.light(h.x0+.18,8.58,Y+.01,h.e-.07,h.z0+.18,h.z1-.18,[[6.5,2,.5,1.3]]);S.light(8.7,h.x1-.18,Y+.01,h.e-.07,h.z0+.18,h.z1-.18,[[9.8,2,.4,1.3]]);
    // ---- the oil store, the rocks it all stands behind
    S.b("stone",-5.6,-3.9,0,1.9,-4.6,-3.0,1);for(const s of [-1,1])S.slab("roof",[[-5.8,1.9,-3.8+s],[-3.7,1.9,-3.8+s],[-3.7,2.55,-3.8],[-5.8,2.55,-3.8]],.08,"trim");for(const x of [-5.6,-3.9])S.face("stone",[[x,1.88,-4.6],[x,1.88,-3.0],[x,2.46,-3.8]],[x<-5?-1:1,0,0]);S.b("trim",-5.1,-4.4,.05,1.6,-2.99,-2.94);
    for(let i=0;i<13;i++){const a=PI*(.62+.98*i/12)+.2,r=5.2+1.0*H(i,1,6),s=.5+.5*H(i,2,6),x=Math.sin(a)*r,z=Math.cos(a)*r;if(x+s>3.9&&z+s>-3.6||x<-3&&z<-2)continue;S.boulder(i%2?"rock":"rockB",x,z,s,i+1);}
  }
  F.lighthouse=(A,town,at)=>{
    const x=town.x+at.x,z=town.z+at.z,S=new F.SiteHand(A,{id:"lighthouse",name:"The lighthouse",x,z,q:0});
    build(S,LOOK[town.x>4000?1:0]);S.stand("lighthouse").userData.together=true;      // (its doors, its rooms' light and its tower: one thing, core/slice.js)
    const b=new THREE.Group();b.position.set(x,TOP+1.7,z);b.name="lighthouse beam";b.userData.dynamic=true;b.visible=false;
    const mat=new THREE.MeshBasicMaterial({color:0xfff0cc,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false});
    for(const s of [0,PI]){const c=new THREE.CylinderGeometry(9,.5,170,14,1,true);c.rotateX(PI/2);c.translate(0,0,85);c.rotateY(s);const m=new THREE.Mesh(c,mat);m.frustumCulled=false;b.add(m);}
    A.root.add(b);BEAMS.push({b,mat,A,x,z});
  };
  if(C.onUpdate)C.onUpdate(41.95,dt=>{const n=C.nightAmount||0;for(let i=BEAMS.length-1;i>=0;i--){const q=BEAMS[i];if(!q.b.parent){BEAMS.splice(i,1);continue;}const far=C.standsGlow?C.standsGlow(q.x,q.z):1,on=n>.15&&far>.01&&C.city?.arena===q.A;      // (no haze on it: it is out before its tower is)
    if(q.b.visible!==on)q.b.visible=on;if(on){q.b.rotation.y+=dt*.52;q.mat.opacity=.055*far*Math.min(1,n*1.3);}}});
})(window.CBZ);
