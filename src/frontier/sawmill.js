/* Timberline: the mill. Logs come in off the trucks, planks go out, and what is
   left over burns in the iron cone, which you see glowing from the highway at night.

     F.sawmill(A, town, at)     at {x, z}: the middle of the yard, the gate north
     F.millPlan                 where the parts stand (checks read it)

   Coldwater: what the army sold off. A yard of trucks and a tin hut full of kit,
   a tank on a plinth, and a track through the trees that ends at Fort Brandt's
   back fence.

     F.surplusYard(A, town, at) at {x, z}, the gate toward the street (`face` -1: north)
     F.trail(A, points)         a track worn through the snow, world metres          */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  F.millPlan={r:58,shed:[-6,6,44,17],burner:[37,22,8.5],deck:[-30,-24,30,16],stacks:[[8,-26],[18,-26],[28,-26],[8,-36],[18,-36],[28,-36],[-8,34],[4,34],[16,34],[-20,34]],loader:[-8,-20],trucks:[[-40,-2,0],[-46,14,0]]};
  if(!window.THREE)return;
  const THREE=window.THREE,FIRES=[],H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  F.sawmill=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint||!C.propModel)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),P=F.millPlan;
    const M={tin:L.corr(0x767c80),dark:L.paint(0x222528),timber:L.paint(0x4d3d2e),snow:L.paint(0xdfe5ea),ember:L.glow(0xff7a28,1.4,true),lamp:L.glow(0xffe6b8,1)};
    // ---- the deck: three long piles of logs, chocked
    {const [dx,dz]=P.deck;for(let p=-1;p<2;p++){const x=dx+p*10.4;K.prop("logs",{l:13.5,w:9,rows:5,r:.3,snow:1},x,0,dz,p>0?Math.PI:0);K.solid(x-3.1,x+3.1,dz-6.9,dz+6.9,0,1.7);K.solid(x-1.7,x+1.7,dz-6.9,dz+6.9,1.7,2.95);}}
    // ---- the shed: open sides, a long roof, the carriage with a log on it, the blade, rollers out of the end
    {const [sx,sz,w,d]=P.shed;for(let i=0;i<=6;i++)for(const s of [-1,1]){const x=sx-w/2+i*w/6;K.box("timber",x,2.9,sz+s*d/2,.34,5.8,.34);K.solid(x-.2,x+.2,sz+s*d/2-.2,sz+s*d/2+.2,0,5.8);K.bar("timber",x,4.5,sz+s*d/2,x,5.8,sz+s*(d/2-1.3),.16,.16);K.bar("timber",x,5.95,sz+s*d/2,x,8.42,sz,.2,.24);K.bar("timber",x,5.95,sz+s*2.8,x,7.5,sz+s*3.2,.14,.14);if(i<6)for(const q of [0,1])K.bar("timber",x+(q?w/6:0),4.6,sz+s*d/2,x+(q?w/6-1.2:1.2),5.75,sz+s*d/2,.14,.14);}
      for(let i=0;i<=6;i++){const x=sx-w/2+i*w/6;K.box("timber",x,5.95,sz,.22,.3,d);K.box("timber",x,7.2,sz,.18,2.4,.18);}for(const s of [-1,1])for(const [y,q] of [[5.95,d/2],[7.02,d*.29]])K.box("timber",sx,y,sz+s*q,w+1.4,.2,.18);
      for(const s of [-1,1]){K.box("tin",sx,7.3,sz+s*d*.27,w+2,.1,d*.6,0,s*.29);K.box("snow",sx,7.5,sz+s*d*.27,w+1.6,.2,d*.58,0,s*.29);}K.box("timber",sx,8.5,sz,w+1.6,.3,.3);K.box("tin",sx-w/2,3,sz,.08,6,d);K.solid(sx-w/2-.1,sx-w/2+.1,sz-d/2,sz+d/2,0,6);F.board?.(A,"TIMBERLINE MILL",11,1.5,X+sx-w/2-.06,4.6,Z+sz,-Math.PI/2,"#5b4a38","#e6dcc4");
      K.prop("headrig",null,sx+1.5,0,sz-.6);K.solid(sx+.6,sx+2.4,sz+1.2,sz+2.8,0,1.7);K.solid(sx-9.7,sx-2.3,sz-1.6,sz+.4,0,1.5);K.prop("rollerTable",{l:12,boards:3},sx+15.3,0,sz-.6);K.solid(sx+9.3,sx+21.3,sz-1.65,sz+.45,0,1.0);
      for(const x of [-15,0,15]){K.box("lamp",sx+x,6.1,sz,1.6,.1,.3);F.lightAt?.(A,X+sx+x,5.6,Z+sz,0);}
      // the chain that carries the waste up to the cone
      const [bx,bz,r]=P.burner,x0=sx+w/2-1,z0=sz+3,l=Math.hypot(bx-x0,bz-z0),ux=(bx-x0)/l,uz=(bz-z0)/l,run=l-r*.46;K.prop("conveyor",{l:Math.round(run*10)/10,rise:11,y0:1.1,load:0xa8845a},x0,0,z0,Math.atan2(ux,uz));
      for(const t of [0,.12,.42,.72]){const x=x0+ux*run*t,z=z0+uz*run*t;K.solid(x-.7,x+.7,z-.7,z+.7,0,t?1.1+11*t:2);}}
    // ---- the burner: a rusted iron cone, sheets and ribs, a dome of mesh on top, a glow in it
    {const [bx,bz,r]=P.burner,h=15,at=y=>r-r*.58*y/h;K.prop("wigwam",{r,h},bx,0,bz);K.cyl("ember",bx,h-.35,bz,r*.36,r*.36,.12,18);for(let i=0;i<6;i++){const a=i/6*Math.PI*2+.2,R=at(.95)+.09;K.box("ember",bx+Math.cos(a)*R,.95,bz+Math.sin(a)*R,.03,.68,1.0,-a);}K.box("ember",bx-at(1.6)-.2,1.72,bz,.02,2.9,.2);const q=r*.8;K.solid(bx-q,bx+q,bz-q*.6,bz+q*.6,0,h);K.solid(bx-q*.6,bx+q*.6,bz-q,bz+q,0,h);
      F.lightAt?.(A,X+bx-r-3,5,Z+bz,0);const f=F.fireAt?F.fireAt(A,X+bx,h-.5,Z+bz,6.4):null;FIRES.push({f,A,x:X+bx,z:Z+bz,light:C.bigFlame?C.bigFlame({x:X+bx,y:h+1,z:Z+bz,r:34,c:0xff8a3c}):null});}
    // ---- planks in stacks with lath between, snow on top; a loader; two loaded trucks' trailers
    P.stacks.forEach(([x,z])=>{const n=7+Math.floor(H(x,z,5)*5);K.prop("lumber",{n,snow:1},x,0,z);K.solid(x-1.35,x+1.35,z-3.2,z+3.2,0,.18+n*.246);});
    {const [x,z]=P.loader;K.prop("logLoader",{snow:1},x,0,z,-Math.PI/2);K.solid(x-1.9,x+2.3,z-1.45,z+1.45,0,2.6);}
    P.trucks.forEach(([x,z],i)=>{K.prop("logTrailer",{n:i},x,0,z);K.solid(x-1.25,x+1.25,z-5.5,z+5.5,0,3.3);});
    {const built=F.finishPaint(K,M,{ember:false,lamp:false}),fire=FIRES[FIRES.length-1].f;C.standsTogether?.(A.root,"sawmill",[built,fire]);F.farOff?.(X,Z,1400,[built,fire]);}      // (built first: an optional call does not even work out what it is handed)
  };
  // ---- Coldwater
  F.surplusYard=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,at.ry||0);
    const M={olive:L.paint(0x4c5238),oliveB:L.paint(0x3e4430),tin:L.corr(0x6f7672),dark:L.paint(0x1f2224),steel:L.paint(0x63696c),wood:L.paint(0x6b5a44),snow:L.paint(0xdfe5ea),lamp:L.glow(0xffe6b8,1),chain:F.chain()};
    // the hut: half a barrel of corrugated iron, a door in its end, SURPLUS over it in white
    {const R=6.4,D=22;for(let k=0;k<14;k++){const a=Math.PI*k/14,b=Math.PI*(k+1)/14,l=2*R*Math.sin(Math.PI/28),y=(Math.sin(a)+Math.sin(b))/2*R,x=(Math.cos(a)+Math.cos(b))/2*R;K.box("tin",x-14,y,4,l+.03,.09,D,0,0,(a+b)/2+Math.PI/2);if(y>5.4)K.box("snow",x-14,y+.12,4,l,.16,D-.4,0,0,(a+b)/2+Math.PI/2);}for(const s of [-1,1])for(let q=0;q<21;q++){const u=-R+.3+q*(2*R-.6)/20,h=Math.sqrt(Math.max(.05,R*R-(Math.abs(u)+.3)*(Math.abs(u)+.3)));if(s<0&&Math.abs(u)<1.5){K.box("olive",u-14,(h+2.6)/2,4-D/2+.05,.64,h-2.6,.08);continue;}K.box("olive",u-14,h/2,4+s*(D/2-.05),.64,h,.08);}{const z0=4-D/2,z1=4+D/2,q=.5;                                                       // (the walls of it, the door's gap in the front end, shelves and crates of kit inside: it was one solid)
      K.solid(-14-R,-14-R+q,z0,z1,0,5);K.solid(-14+R-q,-14+R,z0,z1,0,5);K.solid(-14-R+q,-14+R-q,z1-.3,z1,0,5);
      K.solid(-14-R+q,-15.5,z0,z0+.3,0,5);K.solid(-12.5,-14+R-q,z0,z0+.3,0,5);K.solid(-15.5,-12.5,z0,z0+.3,2.6,5);
      for(const sx of [-1,1]){const x=-14+sx*3.6;K.solid(x-.4,x+.4,z0+3,z0+13,0,2);for(const y of [.12,.92,1.72])K.box("wood",x,y,z0+8,.8,.04,10);for(let k=0;k<6;k++)for(const q of [-.38,.38])K.box("steel",x+q,1.05,z0+3.05+k*1.98,.05,2.1,.05);
        for(let k=0;k<11;k++)for(let j=0;j<3;j++){const u=H(k*7+j,sx*3+9,41),z=z0+3.6+k*.92,y=.14+j*.8;if(u<.34)K.prop("ammoBox",null,x+(k%2-.5)*.03,y,z,sx*Math.PI/2+(u-.17)*.3);else if(u<.58)K.prop("crate",{w:.62,h:.44,d:.56,hex:0x5e5a3c,n:1},x,y,z,(u-.45)*.6);else if(u<.66)for(const q of [-.2,.02,.24])K.prop("jerry",null,x,y,z+q,0);else if(u<.88&&j<2)K.prop("sack",{hex:0x5e5a40,lie:1},x,y,z,sx*Math.PI/2);}}
      for(const [x,z,n] of [[-14.8,z0+5.5,0],[-13.4,z0+9.2,1],[-14.2,z0+14.6,0]]){K.prop("crate",{w:.9,h:.8,d:.9,hex:0x6b5a3c,mark:"M-1",n},x,0,z,n*.2);K.solid(x-.45,x+.45,z-.45,z+.45,0,.8);}K.prop("helmets",null,-13.4,.8,z0+9.2,1);}K.box("oliveB",-14,3.5,4-D/2-.06,7.4,1.1,.08);F.board?.(A,"ARMY SURPLUS",7,.9,X-14,3.5,Z+4-D/2-.12,Math.PI,"#3a4030","#d6d2bf");K.box("lamp",-14,4.3,4-D/2-.2,1.6,.12,.2);const w=K.toWorld?K.toWorld(-14,4-D/2-2):{x:X-14,z:Z+4-D/2-2};F.lightAt?.(A,w.x,3.6,w.z,0);}
    // two rows of trucks nobody has started for a while, canvas over the hoops
    const truck=(x,z,k)=>{K.prop("armyTruck",{hex:k%2?0x4c5238:0x444a36,tilt:k%3?1:0,snow:1,n:k%3},x,0,z,Math.PI);K.solid(x-1.15,x+1.15,z-3.5,z+3.5,0,k%3?3:2.6);};
    for(let i=0;i<5;i++)truck(1+i*3.5,7,i);for(let i=0;i<4;i++)truck(4+i*3.5,-6.5,i+2);
    // crates, jerricans, a pile of helmets, coils of wire
    for(const [x,z] of [[-5.3,11.2],[-3.9,9.9]]){K.prop("pallet",null,x,0,z);}for(let i=0;i<9;i++){const p=i>5?1:0,k=i-(p?6:0);K.prop("crate",{w:.58,h:.46,d:.5,hex:0x6b5a3c,mark:"M-1",n:i%2},(p?-3.9:-5.3)-.29+(k%2)*.6,.145+Math.floor(k/(p?2:4))*.46,(p?9.9:11.2)-.24+(Math.floor(k/2)%2)*.52*(p?0:1),(H(i,1,2)-.5)*.12);}K.solid(-6,-4.6,10.6,11.8,0,1.1);K.solid(-4.6,-3.2,9.3,10.5,0,1.1);
    for(let i=0;i<9;i++)K.prop("jerry",null,-6.2+i*.22,0,2.2+(H(i,3,8)-.5)*.06,Math.PI/2);K.prop("helmets",null,-4.6,0,-2.9);K.prop("drums",null,-6.4,0,-8);K.solid(-7.2,-5.6,-8.8,-7.2,0,.9);
    // the fence, wire on top, its gate open on the street
    const W=22,D=16,run=(x0,z0,x1,z1)=>{F.wireFence(K,"steel",x0,z0,x1,z1,2.3);const ax=x0!==x1,o=.18;for(let k=0;k<3;k++)K.rod("steel",x0+(ax?0:Math.sign(x0)*k*o),2.42+k*.14,z0+(ax?Math.sign(z0)*k*o:0),x1+(ax?0:Math.sign(x0)*k*o),2.42+k*.14,z1+(ax?Math.sign(z0)*k*o:0),.007,3);};run(-W,-D,-4,-D);run(4,-D,W,-D);run(-W,D,W,D);run(-W,-D,-W,D);run(W,-D,W,D);
    {const built=F.finishPaint(K,M,{lamp:false,chain:false});F.farOff?.(X,Z,1000,built);}
  };
  // a tank on a plinth where two roads meet: somebody's war, in the snow
  F.tankPlinth=(A,x,z,ry)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,x,0,z,ry||0),M={conc:L.conc(0x8f8c84),brass:L.paint(0x7d6230)};
    K.box("conc",0,.3,0,6.4,.6,9.4);K.box("conc",0,.85,0,5.2,.5,8.2);K.box("brass",0,.85,-4.14,1.5,.36,.05);K.prop("oldTank",{snow:1},0,1.1,0,Math.PI);K.solid(-3.2,3.2,-4.7,4.7,0,.6);K.solid(-2.6,2.6,-4.1,4.1,0,1.1);K.solid(-1.4,1.4,-3,2.8,1.1,3);F.finishPaint(K,M,{});F.lightAt?.(A,x+4,4,z-4,0);
  };
  // two wheel tracks in the snow, over whatever ground there is (land.js ribbons, `land`)
  F.trailLine=pts=>{
    const P=[],n=pts.length,q=k=>pts[Math.max(0,Math.min(n-1,k))];
    for(let i=0;i+1<n;i++){const [a,b,c,d]=[q(i-1),q(i),q(i+1),q(i+2)],m=Math.max(2,Math.round(Math.hypot(c[0]-b[0],c[1]-b[1])/3));for(let k=0;k<m;k++){const t=k/m,f=u=>.5*(2*b[u]+(c[u]-a[u])*t+(2*a[u]-5*b[u]+4*c[u]-d[u])*t*t+(3*b[u]-a[u]-3*c[u]+d[u])*t*t*t);P.push([f(0),f(1)]);}}
    P.push(pts[n-1].slice());return P;
  };
  F.trail=(A,pts,half)=>F.ribbon&&F.ribbon(A.root,[{pts:F.trailLine(pts),half:half||1.2,land:1,fade0:7,fade1:6}],"snow",1);
  // somebody went this way before you: one length of the fence where the trail comes out lies flat
  const CUTS=F.fenceCuts=[];F.fenceCut=(A,x,z)=>CUTS.push({A,x,z,panel:null,t:0});
  function cut(q,p,dt){
    if(q.A!==C.city?.arena||(q.t-=dt)>0)return;q.t=2;if(Math.abs(p.x-q.x)+Math.abs(p.z-q.z)>700||!C.cityFenceAudit||!C.cityKnockFencePanel)return;
    if(!q.panel||q.panel.fg.dead){q.panel=null;let bd=14;for(const o of C.cityFenceAudit().panels){if(o.fg.dead||!o.knockable)continue;const d=Math.hypot(o.wx-q.x,o.wz-q.z);if(d<bd){bd=d;q.panel=o;}}}
    // (its solid is taken away only while it is in the world: far off, the streamer holds it and would bring it back. A new game stands every fence up again)
    const w=q.panel,held=w&&w.col?C.colliders.indexOf(w.col):-1;if(held<0)return;
    if(!w.down)C.cityKnockFencePanel(w,{instant:true,fromX:q.x,fromZ:q.z});else if(C.colliderRemove)C.colliderRemove(w.col,held);
  }
  let t=0;
  C.onUpdate&&C.onUpdate(41.94,dt=>{{const p=C.player&&C.player.pos;if(p&&CUTS.length&&C.game.mode==="city")for(const q of CUTS)cut(q,p,dt);}const p=C.player&&C.player.pos;if(!p||!FIRES.length||C.game.mode!=="city")return;t+=dt;for(const q of FIRES){if(q.A!==C.city?.arena||Math.abs(p.x-q.x)+Math.abs(p.z-q.z)>900)continue;const k=.85+.1*Math.sin(t*3.1)+.08*Math.sin(t*7.7);if(q.light)q.light.k=k*.7;}});
})(window.CBZ);
