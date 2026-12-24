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
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),P=F.millPlan;
    const M={bark:L.paint(0x5a4433),barkB:L.paint(0x6d5743),cut:L.paint(0xb98f5e),plank:L.paint(0xb58f60),plankB:L.paint(0x9c7a50),tin:L.corr(0x767c80),rust:L.paint(0x6e4028),rustB:L.paint(0x57321f),steel:L.paint(0x5d6468),dark:L.paint(0x222528),yellow:L.paint(0xc29422),timber:L.paint(0x4d3d2e),snow:L.paint(0xdfe5ea),red:L.paint(0x9a3226),ember:L.glow(0xff7a28,1.4,true),lamp:L.glow(0xffe6b8,1)};
    const log=(x,y,z,r,len,ax,k)=>{K.cyl(k%3?"bark":"barkB",x,y,z,r,r*.92,len,9,ax==="x"?0:Math.PI/2,ax==="x"?Math.PI/2:0);for(const s of [-1,1])K.cyl("cut",x+(ax==="x"?s*len/2:0),y,z+(ax==="x"?0:s*len/2),r*.88,r*.88,.03,9,ax==="x"?0:Math.PI/2,ax==="x"?Math.PI/2:0);};
    // ---- the deck: three long piles of logs, chocked
    {const [dx,dz,w]=P.deck;for(let p=0;p<3;p++)for(let j=0;j<5;j++)for(let i=0;i<9-j;i++){const r=.27+.09*H(i+p*9,j,3);log(dx+(p-1)*10.4+(i-(8-j)/2)*.66,.34+j*.56,dz+(H(i,j,p)-.5)*.5,r,13.5,"z",i+j);}for(let p=0;p<3;p++){for(const s of [-1,1])K.box("timber",dx+(p-1)*10.4+s*3.2,1.4,dz-3,.22,2.8,.22);K.solid(dx+(p-1)*10.4-3.2,dx+(p-1)*10.4+3.2,dz-6.8,dz+6.8,0,3);K.box("snow",dx+(p-1)*10.4,3.05,dz,3.1,.14,12.6);}}
    // ---- the shed: open sides, a long roof, the carriage with a log on it, the blade, rollers out of the end
    {const [sx,sz,w,d]=P.shed;for(let i=0;i<=6;i++)for(const s of [-1,1]){const x=sx-w/2+i*w/6;K.box("timber",x,2.9,sz+s*d/2,.34,5.8,.34);K.solid(x-.2,x+.2,sz+s*d/2-.2,sz+s*d/2+.2,0,5.8);}
      for(const s of [-1,1]){K.box("tin",sx,7.3,sz+s*d*.27,w+2,.1,d*.6,0,s*.29);K.box("snow",sx,7.5,sz+s*d*.27,w+1.6,.2,d*.58,0,s*.29);}K.box("timber",sx,8.5,sz,w+1.6,.3,.3);K.box("tin",sx-w/2,3,sz,.08,6,d);K.solid(sx-w/2-.1,sx-w/2+.1,sz-d/2,sz+d/2,0,6);F.board?.(A,"TIMBERLINE MILL",11,1.5,X+sx-w/2-.06,4.6,Z+sz,-Math.PI/2,"#5b4a38","#e6dcc4");
      K.box("steel",sx-4,.7,sz-1.6,26,.18,.16);K.box("steel",sx-4,.7,sz+.4,26,.18,.16);K.box("red",sx-6,1.05,sz-.6,7,.4,1.7);log(sx-6,1.72,sz-.6,.44,7.6,"x",1);K.cyl("steel",sx+1.5,1.7,sz+1.15,1.05,1.05,.05,26,Math.PI/2);K.box("red",sx+1.5,1.0,sz+2.0,1.6,1.9,1.1);K.solid(sx+.6,sx+2.4,sz+1.2,sz+2.6,0,2);
      for(const z of [sz-1.6,sz+.4]){K.box("steel",sx+13,.7,z,8,.18,.16);for(let x=-16;x<17;x+=4)K.box("steel",sx+x,.31,z,.12,.62,.12);}K.cyl("steel",sx+1.5,1.7,sz+1.3,.09,.09,.5,8,Math.PI/2);for(let i=0;i<9;i++)K.cyl("steel",sx+6+i*1.3,.92,sz-.6,.12,.12,1.9,8,Math.PI/2);K.box("plank",sx+9,1.1,sz-.6,6.2,.16,.5);K.solid(sx+5,sx+17,sz-1.6,sz+.5,0,1.1);for(const x of [-15,0,15]){K.box("lamp",sx+x,6.1,sz,1.6,.1,.3);F.lightAt?.(A,X+sx+x,5.6,Z+sz,0);}
      // the chain that carries the waste up to the cone
      const [bx,bz]=P.burner;K.bar("steel",sx+w/2-1,1.2,sz+3,bx-2,12.2,bz-1,.9,.5);for(let i=1;i<4;i++){const t=i/4,x=sx+w/2-1+(bx-2-sx-w/2+1)*t,z=sz+3+(bz-1-sz-3)*t,y=1.2+11*t;K.rod("steel",x-.8,0,z,x,y,z,.09,6);K.rod("steel",x+.8,0,z,x,y,z,.09,6);}}
    // ---- the burner: a rusted iron cone, sheets and ribs, a dome of mesh on top, a glow in it
    {const [bx,bz,r]=P.burner,h=15;for(let i=0;i<24;i++){const a=i/24*Math.PI*2,b=(i+1)/24*Math.PI*2,k=i%5===0?"rustB":"rust",g=new THREE.BufferGeometry(),p=(q,R,y)=>[bx+Math.cos(q)*R,y,bz+Math.sin(q)*R],A0=p(a,r,0),B0=p(b,r,0),A1=p(a,r*.42,h),B1=p(b,r*.42,h);g.setAttribute("position",new THREE.Float32BufferAttribute([...A0,...A1,...B0,...B0,...A1,...B1],3));g.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(12),2));g.computeVertexNormals();K.put(k,g);K.bar("rustB",...A0,...A1,.12,.12);}
      for(const y of [.2,5,10,h])K.cyl("rustB",bx,y,bz,r-(r*.58)*(y/h)+.06,r-(r*.58)*(y/h)+.1,.22,24);for(let i=0;i<10;i++){const a=i/10*Math.PI*2;K.bar("dark",bx+Math.cos(a)*r*.42,h,bz+Math.sin(a)*r*.42,bx,h+2.4,bz,.05,.05);}K.cyl("ember",bx,h-.35,bz,r*.36,r*.36,.12,18);for(const [n,y,wd] of [[12,.55,.7],[9,6.4,.42]])for(let i=0;i<n;i++){const q=i/n*Math.PI*2+.2,R=r-(r*.58)*(y/h);K.box("ember",bx+Math.cos(q)*(R+.02),y,bz+Math.sin(q)*(R+.02),.1,.34,wd,-q);}K.box("dark",bx-r*.99,1.5,bz,.3,3,2.4);K.box("ember",bx-r*1.0,1.0,bz,.28,1.5,1.6);const q=r*.8;K.solid(bx-q,bx+q,bz-q*.6,bz+q*.6,0,h);K.solid(bx-q*.6,bx+q*.6,bz-q,bz+q,0,h);
      F.lightAt?.(A,X+bx-r-3,5,Z+bz,0);const f=F.fireAt?F.fireAt(A,X+bx,h-.5,Z+bz,6.4):null;FIRES.push({f,A,x:X+bx,z:Z+bz,light:C.bigFlame?C.bigFlame({x:X+bx,y:h+1,z:Z+bz,r:34,c:0xff8a3c}):null});}
    // ---- planks in stacks with lath between, snow on top; a loader; two loaded trucks' trailers
    P.stacks.forEach(([x,z],i)=>{const n=5+Math.floor(H(x,z,5)*4);for(let j=0;j<n;j++){for(let k=0;k<6;k++)K.box((j+k)%2?"plank":"plankB",x+(k-2.5)*.42,.3+j*.36,z,.4,.26,6.4);for(const s of [-2.4,0,2.4])K.box("timber",x,.13+j*.36,z+s,2.6,.08,.1);}K.box("snow",x,.12+n*.36,z,2.6,.12,6.3);K.solid(x-1.35,x+1.35,z-3.2,z+3.2,0,n*.36);});
    {const [x,z]=P.loader;for(const s of [-1,1]){K.box("dark",x+s*1.05,.45,z,.5,.9,3.6);}K.box("yellow",x,1.5,z+.3,2.2,1.3,3);K.box("dark",x,2.6,z+.9,1.4,1.2,1.4);K.bar("yellow",x,1.9,z-1,x,4.6,z-3.6,.4,.4);K.bar("yellow",x,4.6,z-3.6,x,2.4,z-5.6,.34,.34);for(const s of [-1,1])K.bar("steel",x+s*.5,2.4,z-5.6,x+s*.3,1.2,z-5.9,.14,.14);K.solid(x-1.4,x+1.4,z-1.8,z+2,0,3);}
    for(const [x,z] of P.trucks){K.box("dark",x,1.05,z,.9,.22,11);for(const q of [-4.4,-3.2,3.4,4.6])for(const s of [-1,1])K.cyl("dark",x+s*.98,.52,z+q,.52,.52,.34,16,0,Math.PI/2);for(const q of [-4,3.6])for(const s of [-1,1])K.box("steel",x+s*1.15,2.1,z+q,.1,1.9,.1);for(let j=0;j<4;j++)for(let i=0;i<4-(j>2?1:0);i++)log(x+(i-(3-(j>2?1:0))/2)*.56,1.45+j*.5,z,.27,10.4,"z",i+j);K.solid(x-1.2,x+1.2,z-5.4,z+5.4,0,3.2);}
    {const built=F.finishPaint(K,M,{ember:false,lamp:false});F.farOff?.(X,Z,1400,built);}      // (built first: an optional call does not even work out what it is handed)
  };
  // ---- Coldwater
  F.surplusYard=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,at.ry||0);
    const M={olive:L.paint(0x4c5238),oliveB:L.paint(0x3e4430),canvas:L.paint(0x6a6a50),tin:L.corr(0x6f7672),dark:L.paint(0x1f2224),steel:L.paint(0x63696c),wood:L.paint(0x6b5a44),snow:L.paint(0xdfe5ea),white:L.paint(0xc6c6bc),red:L.paint(0x9a3226),conc:L.conc(0x8a8880),lamp:L.glow(0xffe6b8,1)};
    // the hut: half a barrel of corrugated iron, a door in its end, SURPLUS over it in white
    {const R=6.4,D=22;for(let k=0;k<14;k++){const a=Math.PI*k/14,b=Math.PI*(k+1)/14,l=2*R*Math.sin(Math.PI/28),y=(Math.sin(a)+Math.sin(b))/2*R,x=(Math.cos(a)+Math.cos(b))/2*R;K.box("tin",x-14,y,4,l+.03,.09,D,0,0,(a+b)/2+Math.PI/2);if(y>5.4)K.box("snow",x-14,y+.12,4,l,.16,D-.4,0,0,(a+b)/2+Math.PI/2);}for(const s of [-1,1])for(let q=0;q<21;q++){const u=-R+.3+q*(2*R-.6)/20,h=Math.sqrt(Math.max(.05,R*R-(Math.abs(u)+.3)*(Math.abs(u)+.3)));if(s<0&&Math.abs(u)<1.5){K.box("olive",u-14,(h+2.6)/2,4-D/2+.05,.64,h-2.6,.08);continue;}K.box("olive",u-14,h/2,4+s*(D/2-.05),.64,h,.08);}{const z0=4-D/2,z1=4+D/2,q=.5;                                                       // (the walls of it, the door's gap in the front end, shelves and crates of kit inside: it was one solid)
      K.solid(-14-R,-14-R+q,z0,z1,0,5);K.solid(-14+R-q,-14+R,z0,z1,0,5);K.solid(-14-R+q,-14+R-q,z1-.3,z1,0,5);
      K.solid(-14-R+q,-15.5,z0,z0+.3,0,5);K.solid(-12.5,-14+R-q,z0,z0+.3,0,5);K.solid(-15.5,-12.5,z0,z0+.3,2.6,5);
      for(const sx of [-1,1]){K.box("wood",-14+sx*3.6,1.0,z0+8,.8,2,10);K.solid(-14+sx*3.6-.4,-14+sx*3.6+.4,z0+3,z0+13,0,2);for(let k=0;k<4;k++)K.box(k%2?"oliveB":"olive",-14+sx*3.5,2.25+(k%3)*.004,z0+4.5+k*2.4,.6,.5,.9);}
      for(const [x,z] of [[-14.8,z0+5.5],[-13.4,z0+9.2],[-14.2,z0+14.6]]){K.box("oliveB",x,.45,z,.9,.9,.9);K.solid(x-.45,x+.45,z-.45,z+.45,0,.9);}}K.box("oliveB",-14,3.5,4-D/2-.06,7.4,1.1,.08);F.board?.(A,"ARMY SURPLUS",7,.9,X-14,3.5,Z+4-D/2-.12,Math.PI,"#3a4030","#d6d2bf");K.box("lamp",-14,4.3,4-D/2-.2,1.6,.12,.2);const w=K.toWorld?K.toWorld(-14,4-D/2-2):{x:X-14,z:Z+4-D/2-2};F.lightAt?.(A,w.x,3.6,w.z,0);}
    // two rows of trucks nobody has started for a while, canvas over the hoops
    const truck=(x,z,k)=>{K.box("olive",x,1.05,z,2.2,.34,6.6);for(const q of [-2.5,1.2,2.5])for(const s of [-1,1])K.cyl("dark",x+s*1.02,.55,z+q,.55,.55,.36,14,0,Math.PI/2);K.box("olive",x,1.75,z-2.5,2.1,1.1,1.5);K.box("dark",x,2.3,z-1.6,1.9,.62,.9);K.box("oliveB",x,1.55,z-3.35,1.7,.9,.4);if(k%3){for(const s of [-1,1])K.box("oliveB",x+s*1.05,1.68,z+1.4,.07,.96,3.9);K.box("oliveB",x,1.68,z-.55,2.1,.96,.06);for(let q=0;q<5;q++){const a=Math.PI*(q+.5)/5;K.box("canvas",x+Math.cos(a)*1.08,2.05+Math.sin(a)*1.15,z+1.4,.75,.06,3.9,0,0,a+Math.PI/2);}}else{for(const s of [-1,1])K.box("oliveB",x+s*1.08,1.7,z+1.4,.08,.9,3.9);K.box("wood",x,1.5,z+1.6,1.4,.7,1.8);}K.box("snow",x,k%3?3.24:2.72,z+(k%3?1.4:-1.6),k%3?1.1:1.8,.1,k%3?3.6:.8);K.solid(x-1.15,x+1.15,z-3.5,z+3.5,0,3);};
    for(let i=0;i<5;i++)truck(1+i*3.5,7,i);for(let i=0;i<4;i++)truck(4+i*3.5,-6.5,i+2);
    // crates, jerricans, a pile of helmets, coils of wire
    for(let i=0;i<10;i++){const x=-5.4+(i%3)*1.2,z=11-(i%2)*1.3-Math.floor(i/6)*.2,y=.35+Math.floor(i/6)*.7;K.box("wood",x,y,z,1.1,.66,1.1,(H(i,1,2)-.5)*.2);K.box("white",x,y,z-.56,.6,.16,.02);}K.solid(-6.2,-2.4,9,12,0,1.4);for(let i=0;i<9;i++)K.box("oliveB",-6.2+i*.36,.24,2.2,.2,.46,.34);for(let i=0;i<12;i++)K.put("olive",new THREE.SphereGeometry(.17,8,5,0,Math.PI*2,0,Math.PI/2).translate(-5+(i%4)*.32,.02+Math.floor(i/8)*.16,-3+(Math.floor(i/4)%2)*.34));
    // the fence, wire on top, its gate open on the street
    const W=22,D=16,run=(x0,z0,x1,z1)=>{const l=Math.hypot(x1-x0,z1-z0),n=Math.round(l/3),ax=x0!==x1;for(let i=0;i<=n;i++)K.cyl("steel",x0+(x1-x0)*i/n,1.2,z0+(z1-z0)*i/n,.05,.05,2.4,6);for(const y of [.2,1.2,2.2,2.5])K.box("steel",(x0+x1)/2,y,(z0+z1)/2,ax?l:.025,.03,ax?.025:l);K.solid(Math.min(x0,x1)-.05,Math.max(x0,x1)+.05,Math.min(z0,z1)-.05,Math.max(z0,z1)+.05,0,2.4);};run(-W,-D,-4,-D);run(4,-D,W,-D);run(-W,D,W,D);run(-W,-D,-W,D);run(W,-D,W,D);
    {const built=F.finishPaint(K,M,{lamp:false});F.farOff?.(X,Z,1000,built);}
  };
  // a tank on a plinth where two roads meet: somebody's war, in the snow
  F.tankPlinth=(A,x,z,ry)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;const L=O.mats(),K=new O.Frame(A.root,x,0,z,ry||0),M={olive:L.paint(0x4a5038),oliveB:L.paint(0x3a4030),dark:L.paint(0x1d2022),conc:L.conc(0x8f8c84),snow:L.paint(0xdfe5ea),brass:L.paint(0x9a7a3a)};
    K.box("conc",0,.3,0,6.4,.6,9.4);K.box("conc",0,.85,0,5.2,.5,8.2);K.box("brass",0,.7,-4.75,1.6,.5,.04);for(const s of [-1,1]){K.box("dark",s*1.45,1.65,0,.62,1.0,6.6);for(let i=0;i<6;i++)K.cyl("oliveB",s*1.47,1.55,-2.6+i*1.04,.44,.44,.66,14,0,Math.PI/2);K.box("olive",s*1.5,2.22,0,.8,.12,6.9);}K.box("olive",0,2.05,0,2.4,.8,6.4);K.box("olive",0,2.3,-2.9,2.3,.4,1.2,0,.42);K.cyl("olive",0,2.95,.3,1.05,1.3,.95,14);K.box("olive",0,2.95,.9,1.9,.8,1.9);K.rod("oliveB",0,3.0,-.6,0,3.35,-5.0,.11,10);K.cyl("oliveB",0,3.36,-5.0,.16,.16,.5,10,Math.PI/2);K.cyl("dark",.4,3.5,.6,.36,.36,.16,12);K.box("snow",0,3.44,.7,1.5,.1,1.6);K.box("snow",0,2.5,2.3,2.2,.1,1.7);K.solid(-3.2,3.2,-4.7,4.7,0,.6);K.solid(-1.9,1.9,-3.5,3.5,0,3.4);F.finishPaint(K,M,{});F.lightAt?.(A,x+4,4,z-4,0);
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
