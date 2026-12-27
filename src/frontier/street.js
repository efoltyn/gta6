/* What is lying about in a drawn Frontier town, and who is standing there.

     F.streetLife(K, A, town, lay, clear)   called by dress.js inside the town's
         street parcel. K is its kit (city/outskirts_kit.js Frame, at the town's
         middle), clear(x, z, r) says whether world ground is free. A town asks
         for things by name (towns.js `life`); each looks for the first clear
         ground along its street from where it is asked to be, so nothing stands
         in a doorway or on somebody else's thing. `people` are posts
         (city/citystaff.js): data until you are near.                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,TAU=Math.PI*2;
  // a tipped heap: a cone's slope, lumps in it, its foot spreading unevenly
  F.lumps=(R,h,D)=>{
    const g=new THREE.SphereGeometry(1,18,7,0,TAU,0,Math.PI/2),p=g.attributes.position;
    for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),r=Math.hypot(x,z),a=Math.round(Math.atan2(z,x)*9)/9,n=H(Math.round(Math.cos(a)*40),Math.round(Math.sin(a)*40),17+Math.round(y*7))-.5,k=1+n*(.12+.26*(1-y));p.setXYZ(i,x*k*R,Math.max(0,(1-Math.pow(r,.86))*h*(1+n*.35)),z*k*D);}
    g.computeVertexNormals();g.userData.mottle=.9;return g;
  };
  // a thing of boxes and rounds, built in its own frame (front +z) and set down turned
  function thing(K,x,z,ry){const P=C.airfieldParts;                  // (its shapes are cut once: city/airport_kit.js)
    const set=(k,g)=>{g.rotateY(ry);g.translate(x,0,z);return K.put(k,g);};
    /* SOLID OVER ITS OWN FOOTPRINT. One upright box round a thing that stands
       turned is a third air: a log rick at 45 degrees stopped you up to 2.3 m from its
       logs, and stood half a metre into the street it was set down beside. A turned
       footprint is two to five upright slabs, each as deep as the thing is there. */
    const slabs=(px,pz,hw,hd,h,base=0)=>{
      const c=Math.cos(ry),s=Math.sin(ry),X=hw*Math.abs(c)+hd*Math.abs(s),Z=hw*Math.abs(s)+hd*Math.abs(c);
      if(Math.min(Math.abs(c),Math.abs(s))<.12)return K.solid(px-X,px+X,pz-Z,pz+Z,base,h);
      const m=Math.max(2,Math.min(5,Math.ceil(X/.6)));
      for(let i=0;i<m;i++){
        const u=X*((2*i+1)/m-1),e=[[(-hw-u*c)/-s,(hw-u*c)/-s],[(-hd-u*s)/c,(hd-u*s)/c]],lo=Math.max(...e.map(q=>Math.min(...q))),hi=Math.min(...e.map(q=>Math.max(...q)));
        if(hi-lo>.12)K.solid(px+u-X/m,px+u+X/m,pz+lo,pz+hi,base,h);
      }
    };
    const T={root:K.root,
      box(k,a,y,b,w,h,d,yaw,rx,rz){const g=P.box(w,h,d);if(rz)g.rotateZ(rz);if(rx)g.rotateX(rx);if(yaw)g.rotateY(yaw);g.translate(a,y,b);set(k,g);},
      cyl(k,a,y,b,r,h,seg,rx,rz,r2){const g=P.round(r2==null?r:r2,r,h,seg);if(rz)g.rotateZ(rz);if(rx)g.rotateX(rx);g.translate(a,y,b);set(k,g);},
      ring(k,a,y,b,R,r,rx,rz){const g=P.ring(R,r,7,14);if(rx)g.rotateX(rx);if(rz)g.rotateZ(rz);g.translate(a,y,b);set(k,g);},
      put(k,g){set(k,g);},
      ball(k,a,y,b,r){set(k,P.ball(r,7,5).translate(a,y,b));},
      heap(k,a,b,R,h,q){set(k,F.lumps(R,h,R*(q||.8)).translate(a,-.04,b));},
      w(a,b){return{x:x+a*Math.cos(ry)+b*Math.sin(ry),z:z-a*Math.sin(ry)+b*Math.cos(ry)};},
      wall(p,hw,hd,h){slabs(p.x,p.z,hw,hd,h);},
      solid(hw,hd,h,base){slabs(x,z,hw,hd,h,base);},
    };
    return T;
  }
  const THINGS={
    // logs in a rick between stakes, snow or dust on top
    logs(T,o){for(let j=0;j<4;j++)for(let i=0;i<6-j;i++)T.cyl(i%3?"bark":"barkB",(i-(5-j)/2)*.46,.24+j*.4,0,.225,4.6,7,Math.PI/2);for(const s of [-1,1])for(const q of [-1.6,1.6])T.box("timber",s*1.5,.75,q,.1,1.5,.1);if(o.snow)T.box("snow",0,1.7,0,1.2,.1,4.4);T.solid(1.45,2.35,1.6);return 3;},
    // a drum with a fire in it, two crates to sit on
    fire(T,o){T.cyl("rust",0,.44,0,.3,.88,14);for(const y of [.03,.44,.86])T.cyl("rustB",0,y,0,.312,.035,14);T.cyl("ember",0,.84,0,.25,.04,10);for(let i=0;i<7;i++){const a=i/7*TAU;T.box("ember",Math.cos(a)*.296,.2+(i%2)*.26,Math.sin(a)*.296,.05,.07,.05);}
      for(const [a,b] of [[-1.5,.4],[1.3,-.9]]){for(let j=0;j<3;j++)T.box(j%2?"plank":"plankB",a,.08+j*.15,b,.5,.12,.44);}T.solid(.3,.3,.95);const p=T.w(0,0);F.fireAt(o.A,o.x0+p.x,.84,o.z0+p.z);F.lightAt(o.A,o.x0+p.x,2.3,o.z0+p.z,0);return 2;},
    // the county's plough: cab, box of grit, the blade down
    plough(T){for(const z of [-2.3,-1.1,1.9])for(const s of [-1,1]){T.ring("tyre",s*.98,.5,z,.36,.15,0,0);T.cyl("steel",s*.98,.5,z,.2,.24,10,0,Math.PI/2);}
      T.box("steel",0,.78,-.2,.9,.28,6.4);T.box("orange",0,1.55,1.75,2.1,1.35,1.5);T.box("orange",0,1.2,2.95,1.8,.85,1.1);T.box("glass",0,1.9,2.5,1.8,.56,.04,0,-.18);for(const s of [-1,1])T.box("glass",s*1.06,1.92,1.85,.03,.5,.95);T.box("dark",0,1.15,3.52,1.4,.5,.05);
      T.box("steel",0,1.65,-1.5,2.2,1.15,3.7);T.box("dark",0,1.0,-1.5,.9,.22,3.3);T.box("grit",0,2.26,-1.5,2.0,.12,3.5);T.box("orange",0,2.27,1.75,2.14,.08,1.56);T.box("amber",0,2.4,1.75,.9,.16,.26);
      T.box("orange",0,.72,4.15,3.2,1.05,.1,.42,-.22);T.box("steel",0,.2,4.2,3.2,.14,.12,.42);for(const s of [-1,1])T.box("steel",s*.45,.62,3.75,.1,.12,.8);for(const s of [-1,1])T.box("lamp",s*.68,1.2,3.53,.26,.18,.04);T.solid(1.25,4,2.3);return 4.3;},
    // a car that will not be going anywhere: no glass, no wheels, up on blocks
    wreck(T,o){const b=o.n%2?"rust":"faded",h=[-.02,.03,-.04][o.n%3];T.box(b,0,.62,0,1.72,.44,4.2,0,h);T.box(b,0,.86,1.35,1.6,.08,1.35,0,.10);if(o.n%3!==1)T.box("rustB",.1,1.12,1.0,1.5,.05,1.2,0,-.75);T.box("dark",0,.84,-.35,1.5,.04,1.9);T.box(b,0,1.34,-.45,1.38,.05,1.5,0,h);
      for(const s of [-1,1])for(const [z,r] of [[.42,.5],[-1.3,-.42]])T.box(b,s*.72,1.08,z,.07,.62,.07,0,r);for(const s of [-1,1])T.box("rustB",s*.87,.64,-.35,.03,.4,1.75);T.box("steel",0,.5,2.16,1.7,.14,.1);T.box("dark",0,.72,2.11,1.3,.16,.03);
      for(const s of [-1,1])for(const z of [-1.35,1.35])T.box("conc",s*.62,.2,z,.4,.4,.2);T.box("cloth",-.36,.98,-.15,.5,.16,.5);T.ring("tyre",1.35,.12,1.1,.27,.11,Math.PI/2);T.solid(.95,2.2,1.35);return 2.7;},
    tyres(T,o){[[0,0,4],[.75,.2,2],[.2,.8,3]].forEach(([a,b,n])=>{for(let j=0;j<n;j++)T.ring("tyre",a+(H(a+j,b,3)-.5)*.1,.12+j*.21,b,.27,.11,Math.PI/2);});T.solid(.7,.7,.7);return 1.6;},
    // what was carried out and left: a stove, a cot, a tub, tins
    // four cars gone through the press, one on another
    crushed(T,o){const c=["faded","rust","blue","clC","dumpA","clD"];for(let r=0;r<2;r++)for(let j=0;j<4-(r+o.n)%2;j++){const h=H(o.n+r*7,j,31),g=H(j,o.n+r*3,32),x=(r-.5)*2.1,y=.27+j*.52,w=1.82-g*.14,k=c[Math.floor(h*c.length)],a=(h-.5)*.12,q=(g-.5)*.26;
      // the pan with the sills folded up, the roof pressed down on the seats, and what was squeezed out between
      T.box(k,x,y,q,w,.50,3.7-h*.35,a,0,(g-.5)*.05);T.box("dark",x,y+.02,q,w*1.02,.16,2.5,a,0,(g-.5)*.05);T.box(k,x+(g-.5)*.2,y+.235,q-.15,w*.84,.12,2.0,a+.05,(h-.5)*.10,(h-.5)*.14);T.box(k,x,y-.02,q+1.62,w*.93,.30,.7,a-.08,.22*(h-.3),(g-.5)*.12);T.box("rust",x-(g-.5)*.4,y+.05,q-1.72,w*.8,.26,.5,a+.1,-.2,.08);
      for(const s of [-1,1]){T.ring("tyre",x+s*w*.46,y-.05,q+1.15+s*.1,.19,.09,0,.35*s);T.box("steel",x+s*w*.49,y-.12,q-.5,.06,.10,1.7,a,.03*s,0);}T.box("glass",x+(h-.5)*.5,y+.27,q+.75,.55,.03,.32,.4,.3,0);}
      T.solid(2.15,2.05,2.1);},
    // a rack of skis and boards stood in the snow; a snowman somebody's children made
    skis(T,o){for(const s of [-1,1]){T.box("timber",s*1.5,.7,0,.09,1.4,.09);T.box("timber",s*1.5,.05,.3,.09,.09,.7);}for(const y of [.62,1.25])T.box("plank",0,y,-.04,3.1,.09,.07);const c=["clA","blue","clC","clD","tealB","amberC"];for(let i=0;i<11;i++){const h=H(i,o.n,41),x=-1.32+i*.262,k=c[Math.floor(h*6)];if(i%4===3){T.box(k,x,.82,.12,.24,1.5,.03,0,-.13);}else for(const s of [-1,1])T.box(k,x+s*.05,.9,.12,.07,1.72,.025,0,-.13);}T.solid(1.6,.35,1.6);},
    snowman(T,o){for(const [y,r] of [[.42,.52],[1.08,.37],[1.55,.25]]){const g=new THREE.SphereGeometry(r,14,10);g.scale(1,.92,1);g.translate(0,y,0);T.put("snow",g);}T.cyl("dark",0,1.78,0,.3,.03,14);T.cyl("dark",0,1.92,0,.19,.26,14);T.cyl("orange",0,1.54,.33,.035,.2,6,Math.PI/2,0,.005);for(const s of [-1,1]){T.ball("dark",s*.09,1.62,.22,.028);T.box("bark",s*.58,1.2,0,.62,.035,.035,0,0,s*.5);}for(let i=0;i<3;i++)T.ball("dark",0,.95+i*.14,.36-.02*i,.03);T.box("clC",0,1.33,0,.52,.09,.5,.2);T.box("clC",.2,1.14,.3,.12,.36,.05,0,0,.1);T.solid(.45,.45,1.7);},
    junk(T,o){T.box("white",0,.45,0,.62,.9,.6,.3,0,.12);T.box("dark",.02,.62,.31,.4,.3,.02,.3);T.cyl("rust",1.0,.3,.3,.3,.85,12,Math.PI/2,.3);T.box("steel",-1.0,.3,.35,1.7,.05,.7,.5,.25);T.cyl("steel",.5,.24,-.9,.42,.48,12,0,0,.5);for(let i=0;i<6;i++)T.cyl(i%2?"rust":"steel",-.4+i*.21,.07,1.0+(i%3)*.12,.045,.13,8,i%2?Math.PI/2:0);T.solid(.9,.6,.8);return 1.9;},
    // a coal heap and the shovel in it
    coal(T){T.heap("coal",0,0,2.1,1.15,.85);T.heap("coal",1.5,.8,1.1,.6);T.box("timber",.5,1.1,.9,.05,1.3,.05,0,.4,.2);T.box("steel",.36,.55,.66,.28,.34,.03,0,.4,.2);T.solid(1.6,1.3,.8);return 2.5;},
    // a mast with one lamp on it, over a yard, a pump, a corner nobody else lights
    mast(T,o){T.cyl("timber",0,3.3,0,.09,6.6,8,0,0,.13);T.box("steel",0,6.35,.65,.07,.07,1.5);T.box("steel",0,6.3,1.35,.34,.12,.5);T.box("lampOn",0,6.22,1.35,.26,.04,.4);T.solid(.14,.14,6.5);const p=T.w(0,1.35);F.lightAt(o.A,o.x0+p.x,6.2,o.z0+p.z,o.ry);return .9;},
    // two ore tubs on a bit of their own track
    tubs(T){for(const s of [-.32,.32])T.box("steel",s,.08,0,.06,.09,5.2);for(let i=0;i<8;i++)T.box("timber",0,.03,-2.4+i*.68,1.15,.07,.16);for(const [z,k] of [[-1.15,"rust"],[1.15,"rustB"]]){T.box(k,0,.62,z,.95,.62,1.5);T.box("ore",0,.93,z,.82,.1,1.36);for(const s of [-1,1])for(const q of [-.45,.45])T.cyl("dark",s*.36,.22,z+q,.16,.06,10,0,Math.PI/2);}T.solid(.55,2.1,1);return 2.8;},
    // washing on a line, or frozen stiff on it
    washing(T,o){for(const s of [-1,1]){T.box("timber",s*2.4,1.05,0,.09,2.1,.09);T.box("timber",s*2.4,2.0,0,.07,.07,.9);}T.box("dark",0,2.0,0,4.8,.012,.012);T.box("dark",0,2.0,.4,4.8,.012,.012);
      [["clA",-1.85,.75,.95],["clB",-.95,.62,.7],["clC",-.2,.42,.85],["clD",.55,.85,1.15],["clB",1.5,.5,.6],["clA",2.0,.36,.42]].forEach(([k,a,w,h],i)=>T.box(k,a,1.98-h/2,i%3===2?.4:0,w,h,.02,0,(H(i,o.n,7)-.5)*.16));return 2.7;},
    // a bench against nothing much, facing the street
    bench(T,o){for(const s of [-1,1])for(const z of [-.16,.16])T.box("timber",s*.72,.21,z,.08,.42,.08);for(const z of [-.13,.04,.2])T.box("plank",0,.44,z,1.7,.045,.15);for(const y of [.68,.86])T.box("plank",0,y,-.22,1.7,.12,.04,0,-.12);for(const s of [-1,1])T.box("timber",s*.72,.67,-.235,.07,.54,.05,0,-.12);T.solid(.85,.26,.45);
      const f=o.ry;o.seats=[-.42,.42].map(a=>{const p=T.w(a,.05);return C.propRegisterSeat?.(o.x0+p.x,0,o.z0+p.z,f,"bench",null,{cushion:.46,floorBelow:0});});return 1.5;},
    // the board everybody reads: shifts, a lost dog, wages
    board(T,o){for(const s of [-1,1])T.box("timber",s*.9,1.05,0,.1,2.1,.1);T.box("plankB",0,1.45,0,1.8,1.0,.05);T.box("timber",0,2.12,.05,2.1,.06,.36,0,.2);[[-.55,1.62,.3,.4],[-.1,1.5,.34,.46],[.38,1.68,.26,.3],[.62,1.32,.28,.36],[-.5,1.2,.24,.28]].forEach(([a,y,w,h],i)=>T.box(i%2?"paper":"paperB",a,y,.032,w,h,.006,0,0,(i-2)*.035));T.solid(.95,.1,2);if(o&&F.tradeBoard)F.tradeBoard(o,T.w(0,.05));return 1.4;},
    // what this town makes, on two pallets by the road, and what a crate of it costs (the crates: goods.js)
    stock(T,o){for(const s of [-.7,.7]){for(const q of [-.5,0,.5])T.box("timber",s+q,.05,0,.1,.1,1.0);for(const z of [-.4,-.13,.13,.4])T.box(z>0?"plank":"plankB",s,.115,z,1.24,.03,.2);}T.box("timber",1.62,.95,-.1,.09,1.9,.09);T.solid(1.35,.52,.5);if(F.tradeStand)F.tradeStand(o,T.w(0,0),T.w(1.62,-.03));return 1.8;},
    // a kennel, and the dog whose it is
    kennel(T,o){T.box("plankB",0,.4,0,.9,.72,1.1);T.box("dark",0,.32,.556,.42,.52,.01);for(const s of [-1,1])T.box("tin",s*.27,.86,0,.68,.04,1.24,0,0,-s*.55);T.cyl("steel",.75,.06,.7,.13,.1,10);T.solid(.45,.55,1);const p=T.w(0,1.5);(C.cityDogSpawnRequests||(C.cityDogSpawnRequests=[])).push({x:o.x0+p.x,z:o.z0+p.z,breed:o.n%2?"shepherd":"pit",role:"guard",homeRadius:6,soft:false});return 1.6;},
    // a mast with a lamp, the only light at the far end
    drums(T){[[0,0],[.7,.1],[.32,.62]].forEach(([a,b],i)=>{T.cyl(i%2?"rust":"blue",a,.45,b,.29,.88,12);for(const y of [.04,.45,.87])T.cyl("rustB",a,y,b,.3,.03,12);});T.solid(.6,.5,.9);return 1.4;},
    // ---- the water's edge
    pots(T,o){for(let j=0;j<3;j++)for(let i=0;i<4-j;i++){const a=(i-(3-j)/2)*.78,y=.25+j*.46,q=(H(i,j,o.n)-.5)*.2;T.box("dark",a,y-.2,0,.7,.05,.52,q);for(const s of [-1,0,1]){const g=new THREE.TorusGeometry(.22,.018,7,14);g.rotateY(Math.PI/2);g.translate(a+s*.3,y,0);T.put("potwire",g);}for(const b of [-.22,.22])T.box("potwire",a,y+.02,b,.68,.02,.02);T.box("netA",a,y,0,.6,.34,.36,q);}for(let i=0;i<5;i++)T.ball("float",1.7+(i%3)*.26,.16+(i>2?.24:0),.2+(i%2)*.24,.15);T.solid(1.5,.4,1.3);return 1.9;},
    nets(T){for(const s of [-1,1]){T.box("timber",s*1.7,.9,0,.09,1.8,.09);}T.box("timber",0,1.75,0,3.5,.08,.08);for(let i=0;i<9;i++)T.box(i%2?"netA":"netB",-1.45+i*.36,1.18-(i%3)*.07,(i%2-.5)*.14,.3,1.05+(i%3)*.14,.05,(i%3-1)*.25);T.heap("netB",.4,.9,.95,.5,.7);for(let i=0;i<7;i++)T.ball("float",-.3+i*.24,.42-(i%3)*.12,.9+((i*3)%4)*.14,.1);T.solid(1.75,.2,1.7);return 2.1;},
    // herring gulls, standing about as if they paid for it
    gulls(T,o){for(let i=0;i<6;i++){const a=(H(i,o.n,21)-.5)*4.4,b=(H(o.n,i,22)-.5)*4.4,t=H(i,3,o.n)*TAU,c=Math.cos(t),s=Math.sin(t),at=(k,f,y,w,h,d)=>T.box(k,a+f*s,y,b+f*c,w,h,d,t);at("white",0,.27,.13,.13,.3);at("gullG",-.03,.32,.17,.07,.3);at("white",.16,.42,.09,.1,.1);at("amberD",.24,.41,.03,.03,.09);at("dark",-.2,.3,.05,.03,.14);for(const q of [-.03,.03])at("amberD",0,.1,.02,.2,.02);}return 2.3;},
    fishboxes(T,o){for(let i=0;i<9;i++){const c=i%3,j=(i/3)|0;if(j>H(c,o.n,4)*3)continue;T.box("fishbox",(c-1)*.86,.18+j*.35,0,.8,.33,.5,(H(i,o.n,5)-.5)*.16);T.box("white",(c-1)*.86,.33+j*.35,0,.7,.03,.4);}T.solid(1.25,.3,.9);return 1.5;},
    upturned(T,o){const g=new THREE.SphereGeometry(1,12,6,0,TAU,0,Math.PI/2);g.scale(.8,.62,2.1);g.translate(0,.22,0);T.put(o.n%2?"hullA":"hullB",g);T.box("wood",0,.84,0,.07,.08,3.9);for(const z of [-1.1,1.1])T.box("timber",0,.12,z,1.9,.2,.18);T.solid(.75,2,.85);return 2.3;},
    anchor(T){T.box("stoneB",0,.2,0,1.9,.4,1.3);T.box("iron",0,1.35,0,.16,2.1,.14,0,0,.12);T.ring("iron",.14,2.5,0,.2,.045,0,0);T.box("iron",.1,2.1,0,.12,.12,1.4);for(const s of [-1,1]){T.box("iron",-.12+s*.42,.62,0,.95,.15,.14,0,0,s*.62);T.box("iron",-.12+s*.82,1.0,0,.3,.34,.05,0,0,s*.62);}T.solid(.95,.65,1.2);return 1.5;},
    // a harbour derrick: the cab on its pedestal, the jib over the water, a hook on its wire
    crane(T,o){T.box("stoneB",0,.3,0,3,.6,3);T.cyl("steel",0,1.5,0,.7,2.0,14);T.box("orange",0,3.4,-.5,2.2,1.9,3);T.box("glass",0,3.7,1.02,1.6,1,.05);T.box("steel",0,3.6,-2.4,2,1.3,1);T.box("steel",.45,6.6,4.0,.16,.16,9.6,0,-.72);T.box("steel",-.45,6.6,4.0,.16,.16,9.6,0,-.72);for(let i=0;i<7;i++)T.box("steel",0,3.9+i*.92,.95+i*1.05,.9,.08,.08);T.box("dark",0,6.7,7.27,.03,5.5,.03);T.box("iron",0,3.8,7.27,.3,.45,.3);T.box("steel",0,5.6,-.6,.12,2.6,.12);T.solid(1.6,1.6,4.6);return 2.4;},
    // ---- a city's
    hydrant(T){T.cyl("red",0,.32,0,.12,.64,12);T.cyl("red",0,.68,0,.16,.08,12);T.ball("red",0,.72,0,.12);T.cyl("red",0,.45,0,.08,.42,10,0,Math.PI/2);T.cyl("steel",0,.04,0,.17,.08,12);T.solid(.16,.16,.8);return .5;},
    dumpster(T,o){const k=o.n%2?"dumpA":"dumpB";                                        // hollow, and its lids are its own (city/thedead.js)
      for(const s of [-1,1]){T.box(k,s*.92,.78,0,.06,1.15,1.15);T.box(k,0,.78,s*.545,1.8,1.15,.06);T.box("steel",s*.93,1.335,0,.1,.05,1.2);T.box("steel",0,1.335,s*.555,1.76,.05,.1);}
      T.box("dark",0,.26,0,1.8,.12,1.05);T.box("dark",0,.14,0,1.7,.14,1);const p=T.w(0,0);if(C.dumpsters)C.dumpsters.add({root:T.root,x:o.x0+p.x,y:0,z:o.z0+p.z,ry:o.ry,lift:.06});for(const [a,b,q] of [[1.25,.3,.3],[1.35,-.3,.26],[-1.2,.4,.28]])T.heap("bag",a,b,q,q*1.5,1);T.solid(1,.6,1.35);return 1.6;},
    newsstand(T){T.box("dumpB",0,1.2,-.35,2.4,2.4,1);T.box("dark",0,1.45,.17,2.1,1.1,.04);T.box("plank",0,.86,.42,2.4,.06,.7);T.box("clC",0,2.5,.35,2.7,.05,1.5,0,.16);for(let i=0;i<8;i++)T.box(i%2?"paper":"paperB",-1.0+i*.29,.92,.42,.24,.05,.32);for(let i=0;i<7;i++)T.box(["clA","clC","clB","paper"][i%4],-.9+i*.3,1.5,.2,.22,.3,.02);T.solid(1.2,.8,2.4);return 1.7;},
    /* the founder: two steps, a die that draws in, a moulded cap, and a man in a long coat with his weight on one leg, a hand out over his town
       (he was a barrel on a cube) */
    statue(T){const S=C.civicShapes,U=(k,L,n,x,z)=>T.put(k,S.turned(L,n).translate(x||0,0,z||0));T.box("stoneB",0,.12,0,3,.24,3);T.box("stoneB",0,.34,0,2.4,.2,2.4);
      if(!S){T.box("stone",0,1.4,0,1.5,2,1.5);}else{T.put("stone",S.hipped(1.9,1.9,1.62,1.62,.44,.72));T.put("stone",S.hipped(1.56,1.56,1.4,1.4,.72,2.2));T.put("stone",S.hipped(1.4,1.4,1.84,1.84,2.2,2.36));T.put("stone",S.hipped(1.84,1.84,1.76,1.76,2.36,2.5));}
      T.box("bronze",0,1.5,.76,.8,.5,.05);T.box("bronze",0,2.55,0,1.1,.1,.9);
      if(S){U("bronze",[[.15,2.6],[.13,3.0],[.16,3.45],[0,3.5]],8,-.16,.02);U("bronze",[[.15,2.6],[.13,3.0],[.16,3.45],[0,3.5]],8,.18,.14);T.box("bronze",-.16,2.64,.1,.17,.1,.36);T.box("bronze",.18,2.64,.22,.17,.1,.36);      // legs, shoes
        U("bronze",[[.44,2.95],[.36,3.4],[.27,3.78],[.33,4.1],[.35,4.34],[.24,4.5],[.1,4.56],[.1,4.66],[.16,4.72],[.18,4.86],[.15,5.0],[.05,5.07]],12);                                                   // the coat, shoulders, neck, head
        U("bronze",[[.3,5.0],[.3,5.03],[.17,5.05],[.15,5.24],[0,5.25]],12);}                                                                                                                              // his hat
      T.cyl("bronze",-.4,4.02,.02,.075,.72,8,0,-.12);T.cyl("bronze",-.36,3.55,.12,.065,.42,8,.6);T.cyl("bronze",.46,4.3,.24,.075,.62,8,1.0,.5);T.cyl("bronze",.62,4.3,.72,.06,.5,8,1.45,.15);T.ball("bronze",.65,4.33,1.0,.08);
      T.solid(1.5,1.5,.42);T.solid(.8,.8,5.2);return 2.1;},
    fountain(T){const S=C.civicShapes;T.cyl("water",0,.47,0,2.24,.04,24);
      if(S){T.put("stone",S.turned([[2.7,0],[2.7,.14],[2.52,.2],[2.5,.46],[2.62,.52],[2.62,.6],[2.26,.6],[2.26,.3],[0,.3]],28));
        T.put("stone",S.turned([[.62,.3],[.62,.5],[.44,.6],[.24,.82],[.2,1.2],[.3,1.38],[.72,1.5],[1.08,1.64],[1.12,1.72],[1.0,1.72],[.8,1.6],[0,1.6]],20));T.put("stone",S.turned([[.2,1.6],[.13,1.8],[.12,2.05],[.2,2.16],[.42,2.26],[.42,2.32],[.3,2.32],[0,2.26]],16));}
      T.cyl("water",0,1.67,0,.98,.03,20);T.cyl("water",0,2.42,0,.05,.4,8,0,0,.02);T.solid(2.5,2.5,.6);return 3;},
    // the lodge at the bottom of the hill: a striped barrier up, a man in it who writes your name down
    gatehouse(T){
      T.box("stone",0,.60,0,2.2,1.2,2.2);T.solid(1.1,1.1,1.2);
      T.box("stone",0,2.41,0,2.2,.38,2.2);T.solid(1.1,1.1,2.72,2.22);
      for(const a of [-1,1])for(const b of [-1,1])T.box("steel",a*1.01,1.71,b*1.01,.18,1.02,.18);
      T.box("steel",0,1.21,1.12,2.2,.06,.23);
      T.box("roofD",0,2.66,0,2.7,.12,2.7);if(C.civicShapes)T.put("roofD",C.civicShapes.hipped(2.76,2.76,.3,.3,2.7,3.5));T.box("lampOn",0,2.5,1.15,.5,.1,.12);T.box("steel",1.9,.55,.4,.22,1.1,.22);for(let i=0;i<7;i++)T.box(i%2?"red":"white",1.9,1.2+i*.62,.4,.1,.62,.07);return 1.9;},
    // what people live in down here: pallets, a tarp, a mattress
    shanty(T,o){for(const s of [-1,1])T.box(s>0?"plankB":"tin",s*1.25,.85,0,.05,1.7,2.1,s*.03);T.box("plank",0,.85,-1.05,2.5,1.7,.05);T.box("tin",.62,.85,1.05,1.25,1.7,.05);T.box(o.n%2?"tarp":"clC",0,1.82,0,3,.05,2.8,.04,.07,.03);T.box("cloth",-.45,.12,-.2,.95,.2,1.8,.1);for(let i=0;i<4;i++)T.box("dark",-1.1+i*.7,1.92,(i%2-.5)*1.6,.34,.12,.2,i);T.cyl("bucketM",1.7,.2,.9,.17,.36,10);T.solid(1.35,1.15,1.75);return 1.9;},
    // a house that burned: three corners of brick, a stair to nothing, black timbers
    burnt(T){for(const [a,b,w,h,d] of [[-3.4,-2,.35,4.2,3.6],[-2,-3.7,3,3.1,.35],[3.4,-2.4,.35,2.3,2.6],[2.2,-3.7,2.4,3.6,.35],[-3.4,2.6,.35,1.4,2.2],[3.4,2.4,.35,3.3,2.4]])T.box("sooty",a,h/2,b,w,h,d);for(let i=0;i<6;i++)T.box("sooty",-1.6,.1+i*.2,1.6-i*.3,1,.2+i*.02,.3);T.box("coal",0,.06,0,6.8,.12,7.4);for(const [a,b,q,z] of [[-1,-.6,.5,.35],[1.4,.4,-.7,.5],[.3,-1.8,1.4,.28],[1.8,2.3,.2,.62]])T.box("coal",a,.42,b,.2,.22,3.6,q,z);T.heap("coal",.8,1.2,1.3,.6);T.heap("coal",-1.8,-2.1,1.1,.5);T.solid(3.6,3.9,.12);for(const [a,b,w,d] of [[-3.4,-2,.3,1.9],[-2,-3.7,1.6,.3],[3.4,-2.4,.3,1.4],[2.2,-3.7,1.3,.3],[3.4,2.4,.3,1.3]]){const p=T.w(a,b);T.wall(p,w,d,2.3);}return 5.2;},
    // ---- a market's, a border's
    stall(T,o){const c=["clC","tarp","clD","neonT"][o.n%4];for(const a of [-1.1,1.1])for(const b of [-.6,.7])T.box("timber",a,1.05,b,.07,2.1,.07);T.box(c,0,2.16,.12,2.7,.05,1.9,0,.14);T.box(c,0,1.95,1.06,2.7,.3,.03,0,.1);T.box("plank",0,.85,.35,2.3,.06,.9);T.box("clothS",0,.45,.8,2.3,.74,.03);
      for(let i=0;i<12;i++){const a=-.95+(i%6)*.38,b=.16+((i/6)|0)*.36,k=["apple","appleB","hay","netA","clB","clA"][(i+o.n)%6];if(i%2)T.box(k,a,.96,b,.28,.16,.26,i);else{T.box("plankB",a,.93,b,.32,.12,.28);for(let q=0;q<4;q++)T.ball(k,a-.08+(q%2)*.16,1.0,b-.06+((q/2)|0)*.13,.06);}}for(let i=0;i<4;i++)T.box(["clA","clC","clB","clD"][i],-.8+i*.52,1.62,-.58,.42,.7,.03);T.solid(1.2,.7,1);return 1.9;},
    luggage(T,o){[[0,0,.6,.42,.8,"clB"],[.7,.1,.5,.66,.3,"rustB"],[-.62,.15,.52,.5,.34,"clC"],[.1,.62,.46,.3,.6,"cloth"],[0,-.02,.5,.3,.62,"clD",.42]].forEach(([a,b,w,h,d,k,y])=>{T.box(k,a,(y||0)+h/2,b,w,h,d,(H(a*9,b*7,o.n)-.5)*.6);T.box("dark",a,(y||0)+h+.03,b,.2,.04,.05);});T.solid(.9,.5,.6);return 1.3;},
    // ---- a beach's
    umbrella(T,o){const c=[["clC","white"],["tealB","white"],["amberC","white"]][o.n%3];T.cyl("white",0,1.15,0,.035,2.3,8);for(let i=0;i<10;i++){const a=i/10*TAU,g=new THREE.BufferGeometry(),b=(i+1)/10*TAU,R=1.55;g.setAttribute("position",new THREE.Float32BufferAttribute([0,2.42,0,Math.cos(b)*R,1.96,Math.sin(b)*R,Math.cos(a)*R,1.96,Math.sin(a)*R,0,2.4,0,Math.cos(a)*R,1.94,Math.sin(a)*R,Math.cos(b)*R,1.94,Math.sin(b)*R],3));g.setAttribute("uv",new THREE.Float32BufferAttribute(new Array(12).fill(0),2));g.computeVertexNormals();g.setIndex([0,1,2,3,4,5]);T.put(c[i%2],g);}
      o.seats=[];for(const s of [-1,1]){const a=s*.95;T.box("white",a,.3,.15,.66,.06,1.5);T.box("white",a,.52,-.82,.66,.06,.72,0,.85);for(const q of [-.5,.75])for(const e of [-.28,.28])T.box("white",a+e,.14,q,.05,.28,.05);T.box(s>0?"clB":"clC",a,.345,.2,.56,.03,1.25);const p=T.w(a,-.1);o.seats.push(C.propRegisterSeat?.(o.x0+p.x,0,o.z0+p.z,o.ry,"bench",null,{cushion:.36,floorBelow:0}));}T.solid(1.3,.75,.35);return 2.1;},
    lifeguard(T){for(const s of [-1,1])for(const q of [-1,1])T.box("white",s*.85,1.3,q*.85,.14,2.6,.14);T.box("plank",0,2.6,0,2.2,.12,2.2);T.box("red",0,3.1,-1.02,2.2,.9,.06);for(const s of [-1,1])T.box("white",s*1.05,3.05,0,.06,.07,2.1);T.box("white",0,3.05,1.05,2.1,.07,.06);T.box("clC",0,4.55,0,2.7,.1,2.6,0,.08);for(const s of [-1,1])for(const q of [-1,1])T.box("white",s*1,3.6,q*1,.08,1.9,.08);for(let i=0;i<6;i++)T.box("white",0,.4+i*.42,1.5-i*.09,.7,.05,.1);for(const s of [-1,1])T.box("white",s*.35,1.33,1.3,.05,2.74,.07,0,-.211);T.ring("orange",.98,3.1,1.12,.3,.07,0,0);T.cyl("white",-.95,5.4,-.9,.03,1.6,6);T.box("red",-.6,5.95,-.9,.7,.42,.03);T.solid(1,1,2.6);return 1.9;},
    surfboards(T,o){T.box("timber",0,.5,0,3.4,.07,.07);T.box("timber",0,1.2,-.16,3.4,.07,.07);for(const s of [-1,1])T.box("timber",s*1.6,.65,-.08,.08,1.3,.3);for(let i=0;i<7;i++){const g=new THREE.SphereGeometry(1,8,6);g.scale(.25,1.12,.035);g.rotateX(-.16);g.translate(-1.35+i*.45,1.12,.02);T.put(["clC","tealB","white","amberC","clB","neonT","clD"][(i+o.n)%7],g);}T.solid(1.7,.2,1.4);return 1.9;},
    volley(T){for(const s of [-1,1])T.cyl("white",s*4.4,1.25,0,.05,2.5,8);for(let i=0;i<4;i++)T.box("clA",0,1.5+i*.27,0,8.8,.02,.02);for(let i=0;i<18;i++)T.box("clA",-4.25+i*.5,1.9,0,.015,.84,.015);for(const s of [-1,1]){T.box("tealB",0,.012,s*6.4,9,.012,.06);T.box("tealB",s*4.5,.012,0,.06,.012,12.8);}T.ball("amberC",1.6,.13,2.1,.13);return 6.2;},
    icecart(T){T.box("white",0,.72,0,1.5,.8,.8);T.box("clC",0,1.14,0,1.6,.06,.9);T.box("tealB",0,.6,.41,1.4,.3,.02);for(const s of [-1,1]){T.ring("dark",s*.5,.3,.44,.26,.04,0,0);T.cyl("white",s*.62,1.7,0,.025,1.2,6);}T.box("clC",0,2.32,0,1.9,.05,1.3,0,.05);T.box("white",0,2.22,.62,1.9,.2,.02);T.ball("clD",.4,1.32,.1,.12);T.ball("clC",.55,1.3,-.1,.1);T.solid(.8,.45,1.2);return 1.3;},
    // ---- a farm's
    tractor(T){for(const s of [-1,1]){T.ring("tyre",s*.85,.82,-.8,.6,.22,0,0);T.cyl("orange",s*.85,.82,-.8,.42,.2,12,0,Math.PI/2);T.ring("tyre",s*.62,.42,1.35,.3,.12,0,0);T.cyl("orange",s*.62,.42,1.35,.2,.14,10,0,Math.PI/2);T.box("red",s*.85,1.45,-.8,.42,.08,1.2);}
      T.box("red",0,1.15,.95,.72,.62,1.7);T.box("dark",0,1.12,1.82,.6,.5,.05);T.box("steel",0,.7,.3,.4,.3,3);T.box("dark",0,1.15,-.85,.55,.12,.5);T.box("dark",0,1.42,-1.1,.55,.5,.08);T.box("steel",0,1.62,-.1,.05,.6,.05,0,-.4);T.ring("dark",0,1.86,-.24,.2,.025,1.2,0);T.cyl("steel",.24,1.8,1.2,.04,.9,8);T.solid(.95,1.8,1.9);return 2.2;},
    bales(T,o){for(let j=0;j<3;j++)for(let i=0;i<4-j;i++)for(const b of [-.5,.5])T.box((i+j)%2?"hay":"hayB",(i-(3-j)/2)*1.12,.24+j*.47,b,1.08,.45,.94-.02*j);T.solid(2.2,1,1.3);return 2.5;},
    applecrates(T,o){for(let i=0;i<8;i++){const c=i%4,j=(i/4)|0,a=(c-1.5)*.66;for(const b of [-.2,.2])T.box("plank",a,.2+j*.36,b,.6,.3,.03);for(const s of [-.29,.29])T.box("plankB",a+s,.2+j*.36,0,.03,.3,.42);if(j||c%2)for(let k=0;k<9;k++)T.ball(k%4?"apple":"appleB",a-.2+(k%3)*.2,.36+j*.36,-.12+((k/3)|0)*.12,.075);}T.solid(1.35,.25,.75);return 1.6;},
    scarecrow(T){T.box("timber",0,.95,0,.07,1.9,.07);T.box("timber",0,1.42,0,1.6,.06,.06);T.box("clB",0,1.22,0,.5,.62,.24);for(const s of [-1,1])T.box("clB",s*.5,1.4,0,.62,.18,.18,0,0,s*-.12);T.box("cloth",0,.72,0,.42,.5,.2);T.ball("hay",0,1.78,0,.17);T.cyl("hayB",0,1.93,0,.36,.03,14);T.cyl("hayB",0,2.02,0,.17,.18,12);T.solid(.2,.2,1.8);return 1.2;},
  };
  F.streetLife=function*(K,A,town,lay,clear,tired){
    const D=lay.def,x0=town.x,z0=town.z,snow=D.woods&&D.woods.kind==="firSnow",mine=[],spots={};
    const free=(x,z,r)=>clear(x,z,r)&&mine.every(q=>Math.hypot(q.x-x,q.z-z)>q.r+r);
    const lineOf=name=>{const l=lay.lanes.find(s=>s.name===name);if(l)return{pts:l.pts,half:l.half};const o=lay.roadLine;return o||{pts:lay.lanes[0].pts,half:lay.lanes[0].half};};
    // the first clear ground from `at` of the way along a street, on side sg, facing it
    function find(street,at,sg,r,off){
      const L=lineOf(street),n=L.pts.length;
      for(let k=0;k<n*2;k++){
        const i=Math.max(0,Math.min(n-2,Math.round(at*(n-1))+(k%2?1:-1)*Math.ceil(k/2))),a=L.pts[i],b=L.pts[i+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;
        for(const s of [sg,-sg])for(const o of [0,1.5,3.5,6,9]){const d=L.half+r*.8+(off||.6)+o,nx=dz/l*s,nz=-dx/l*s,x=a[0]+nx*d,z=a[1]+nz*d;if(free(x,z,r*.86))return{x,z,ry:Math.atan2(-nx,-nz)};}
      }
      return null;
    }
    // round a lot or the town's own landmark ("by:salvage", "by:stack"): the nearest clear ground, `at` turns the search
    function beside(name,at,r){
      const l=lay.lots.find(l=>l.pick&&l.pick.name.toLowerCase().includes(name)),big=(F.MARKS[name]||4)*.8,m=l?{x:l.cx,z:l.cz,w:l.w/2,d:l.d/2}:D[name]?{x:x0+D[name].x,z:z0+D[name].z,w:big,d:big}:null;if(!m)return null;
      for(let k=0;k<40;k++)for(let q=0;q<16;q++){const a=at*TAU+(q%2?1:-1)*Math.ceil(q/2)*TAU/16,x=m.x+Math.cos(a)*(m.w+r+.6+k*.9),z=m.z+Math.sin(a)*(m.d+r+.6+k*.9);if(free(x,z,r*.9))return{x,z,ry:Math.atan2(m.x-x,m.z-z)};}
      return null;
    }
    const SIZE={stock:2.05,skis:1.8,snowman:1,crushed:2.7,logs:3.4,fire:2,plough:5.1,wreck:2.7,tyres:1.6,junk:1.9,coal:2.5,tubs:2.8,washing:2.7,bench:1.4,board:1.4,kennel:1.6,drums:1.4,mast:.7,pots:1.9,nets:2.1,fishboxes:1.5,upturned:2.3,anchor:1.5,crane:2.4,gulls:2.3,stall:1.9,luggage:1.3,umbrella:2.1,lifeguard:1.9,surfboards:1.9,volley:6.2,icecart:1.3,tractor:2.2,bales:2.5,applecrates:1.6,scarecrow:1.2,hydrant:.5,dumpster:1.6,newsstand:1.7,statue:2.1,fountain:3,gatehouse:1.9,shanty:1.9,burnt:5.2};
    let n=0;
    // ---- where somebody lives rough (F.campsOf): a drum fire with free ground round it, two shelters, what they own
    for(const [cx,cz] of D.camps||[]){
      const X=x0+cx,Z=z0+cz,o={A,x0,z0,n:n++,ry:0,snow};mine.push({x:X,z:Z,r:4.9});THINGS.fire(thing(K,cx,cz,0),o);
      for(const [what,r,far,want] of [["shanty",1.9,7.0,2],["junk",1.5,6.7,1],["tyres",1.3,6.5,1]])for(let k=0,put=0;k<48&&put<want;k++){const a=(k*.31+H(X,Z,0x81+r*10)*TAU)%TAU,x=X+Math.cos(a)*far,z=Z+Math.sin(a)*far;if(!free(x,z,r))continue;mine.push({x,z,r});THINGS[what](thing(K,x-x0,z-z0,Math.atan2(X-x,Z-z)),{A,x0,z0,n:n++,ry:0,snow});put++;}
    }
    for(const q of (D.life||[]).concat(F.tradeLife?F.tradeLife(town.id,lay):[])){
      if(tired()){yield;tired(true);}
      const [what,street,at,side,turn,tag,away]=q,r=SIZE[what]||2,p=street.startsWith("by:")?beside(street.slice(3),at,r):find(street,at,side||1,r,away||(what==="bench"||what==="board"?.3:.6));
      if(!p)continue;const ry=p.ry+(turn||0),o={A,x0,z0,n:n++,ry,snow,town:town.id};mine.push({x:p.x,z:p.z,r});
      THINGS[what](thing(K,p.x-x0,p.z-z0,ry),o);if(tag)spots[tag]={x:p.x,z:p.z,ry,seats:o.seats};
    }
    // ---- round every house: wood by the wall, washing, a dog (its fence comes with it: city/house_yard.js)
    for(const [i,l] of lay.lots.filter(l=>l.pick&&l.pick.lotKind==="home").entries()){
      if(tired()){yield;tired(true);}
      const nx=l.door.nx,nz=l.door.nz,tx=-nz,tz=nx,run=(nx?l.d:l.w)/2,deep=(nx?l.w:l.d)/2,h=H(l.cx,l.cz,0x61),X=l.cx-x0,Z=l.cz-z0,at=(a,b)=>[X+tx*a+nx*b,Z+tz*a+nz*b],trailer=/trailer/i.test(l.pick.name);
      if(l.grand){const g=at(0,deep-.4);F.lightAt(A,x0+g[0],3,z0+g[1],0);}                // (its wall and iron gate are the yard's own: city/house_yard.js)
      if(!l.grand&&(!trailer||h>.6)){let s=h<.5?1:-1;const sh=F.shellOf?F.shellOf(A,l):null,wall=q=>sh?q*sh.at+(nx?sh.d:sh.w)/2+.5:run-.75;if(wall(s)>run-.45&&wall(-s)<wall(s))s=-s;const p=at(s*Math.max(run-.75,Math.min(wall(s),run-.3)),-deep*.45),T=thing(K,p[0],p[1],Math.atan2(nx,nz)+Math.PI/2);for(let j=0;j<4;j++)for(let k=0;k<8;k++)T.cyl((j+k)%3?"bark":"barkB",-1.05+k*.29+(j%2)*.1,.14+j*.24,0,.125,.95,6,Math.PI/2);if(snow)T.box("snow",0,1.02,0,2.4,.1,1.0);T.solid(1.25,.5,1.1);}
      if(i%3===0&&!l.grand&&l.pick.storeys<3){const b=at(0,-deep-3.2);if(free(x0+b[0],z0+b[1],2.4)){mine.push({x:x0+b[0],z:z0+b[1],r:2.7});THINGS.washing(thing(K,b[0],b[1],Math.atan2(nx,nz)),{n:i});}}
      if(i%4===2&&!l.grand&&l.pick.storeys<3){const s=h<.5?-1:1,b=at(s*(run+1.5),-1);if(free(x0+b[0],z0+b[1],1.2)){mine.push({x:x0+b[0],z:z0+b[1],r:1.6});THINGS.kennel(thing(K,b[0],b[1],Math.atan2(nx,nz)),{x0,z0,n:i});}}
    }
    // ---- a shop's blank side: the roof's drain, the meter and its riser, what came off the last truck
    const W=C.wallFix;
    for(const [i,l] of lay.lots.filter(l=>l.pick&&l.pick.shopKind&&l.pick.shopKind!=="gas").concat(lay.dead).entries()){
      if(tired()){yield;tired(true);}
      const nx=l.door.nx,nz=l.door.nz,tx=-nz,tz=nx,sh=l.pick&&F.shellOf?F.shellOf(A,l):null,deep=(nx?l.w:l.d)/2,h=H(l.cx,l.cz,0x62),lotB=(A.lots||[]).find(q=>q.cx===l.cx&&q.cz===l.cz),B=lotB&&lotB.building&&lotB.building.ox!=null&&lotB.building.w?lotB.building:null;
      const run=B?(nx?B.d:B.w)/2:sh?(nx?sh.d:sh.w)/2:(nx?l.d:l.w)/2-(l.pick?.75:l.hulk?.55:.5),ex=B?B.ox:l.cx,ez=B?B.oz:l.cz,back=B?(nx?B.w:B.d)/2:deep-.75,face=l.front?.12:.02,top=l.front?l.front.st*l.front.fh-.12:B&&B.h?B.h-.12:l.pick&&l.pick.storeys===2?6.6:3.4;
      for(const s of [-1,1]){const ux=tx*s,uz=tz*s,wx=ex+ux*(run+face),wz=ez+uz*(run+face);
        // the first place from `a` toward the back of that wall with no glass within `r` of it (a: from the middle, + to the rear)
        const spot=(a,r,y0,y1)=>{for(let k=0;k<14;k++,a+=.35){if(a>back-.55)return null;const px=wx-nx*a,pz=wz-nz*a;if(!B||!(B.windows||[]).some(p=>p.y+p.hh>y0&&p.y-p.hh<y1&&Math.abs(p.x-px)<p.hw+(ux?.4:r)&&Math.abs(p.z-pz)<p.hd+(ux?r:.4)))return[px,pz];}return null;};
        if(W&&!(B&&B.party&&B.party.includes(ux?(ux>0?3:2):uz>0?1:0))){const d=spot(back*.62,.45,0,top),m=spot(-back*.3,.7,1.1,3.4);
          if(d)W.fit(K.root,"pipe",d[0],.02,d[1],ux,uz,{y1:top});if(m)W.fit(K.root,"meter",m[0],1.45,m[1],ux,uz);}
        const cx=ex+ux*(run+1.1),cz=ez+uz*(run+1.1);if((h+s*.25)%1>.3&&free(cx,cz,.7)){mine.push({x:cx,z:cz,r:1});const T=thing(K,wx-x0,wz-z0,Math.atan2(ux,uz)),o=.9;for(const [a,y,w] of [[0,.3,.6],[.72,.26,.52],[.1,.82,.44]])for(let j=0;j<3;j++)T.box(j%2?"plank":"plankB",a,y-w*.33+j*w*.33,o,w,w*.29,w);T.cyl("rust",-.85,.44,o,.28,.86,12);T.solid(1.2,1.1,1);}
      }
    }
    // ---- a bar's blade sign, BAR down its edge in tube, both ways along the street
    lay.lots.filter(l=>l.pick&&l.pick.shopKind==="bar").forEach((l,i)=>{
      const sh=F.shellOf?F.shellOf(A,l):{w:l.w-1.5,d:l.d-1.5};
      const B=l.front?l.front.blade:[0,l.pick.storeys===2?4.5:3.2,.85],nx=l.door.nx,nz=l.door.nz,tx=-nz,tz=nx,deep=(nx?sh.w:sh.d)/2+B[0],side=i%2?1:-1,run=(nx?sh.d:sh.w)/2-B[2],x=l.cx-x0+nx*(deep+.62)+tx*side*run,z=l.cz-z0+nz*(deep+.62)+tz*side*run,T=thing(K,x,z,Math.atan2(tx,tz)),y=B[1],k=i%2?"neonB":"neonA";
      // Local +x points away from the wall. It hangs from an iron arm; a rod into the masonry steadies its
      // foot. Both reach back past a gallery or a balcony (B[0]), even on the narrow corner lots.
      T.box("dark",0,y,0,.82,2.2,.13);
      if(W)W.fit(K.root,"signArm",x0+x-nx*(.62+B[0]),y+1.15,z0+z-nz*(.62+B[0]),nx,nz,{d:1.04+B[0]});
      for(const a of [-.27,.27])T.box("dark",a,y+1.12,0,.03,.07,.02);T.cyl("steel",-.42-B[0]/2,y-1.0,0,.012,.5+B[0],8,0,Math.PI/2);
      for(const f of [1,-1]){const c=(a,b,w,h)=>T.box(k,a*f,y+b,f*.075,w,h,.02),L=(b,g)=>g.forEach(q=>c(q[0],b+q[1],q[2],q[3]));                 // strokes: x, y, w, h
        L(.68,[[-.15,0,.045,.5],[0,.24,.3,.045],[0,0,.3,.045],[0,-.24,.3,.045],[.16,.12,.045,.2],[.16,-.12,.045,.2]]);L(0,[[-.16,-.03,.045,.46],[.16,-.03,.045,.46],[0,.22,.3,.045],[0,-.02,.3,.045]]);L(-.68,[[-.15,0,.045,.5],[0,.24,.3,.045],[0,.01,.3,.045],[.16,.12,.045,.2],[.13,-.13,.045,.24]]);}
      F.lightAt(A,l.cx+nx*(deep+1.4)+tx*side*run,y-.6,l.cz+nz*(deep+1.4)+tz*side*run,0);
    });
    if(W)W.flush();
    // ---- who is about
    const post=(id,x,z,face,o)=>C.cityStaffPost&&C.cityStaffPost(Object.assign({venue:"frontier"+town.id,id:"frontier"+town.id+":"+id,x,z,face,near:150,far:260},o));
    if(C.cityStaffVenue)C.cityStaffVenue("frontier"+town.id,{stations:(D.people||[]).length+2,note:"the people about in "+town.name});
    (D.people||[]).concat(F.tradePeople?F.tradePeople(town.id):[]).forEach((q,i)=>{
      const [tag,a,b,job,o]=q;let p=spots[tag];
      if(!p&&tag.startsWith("door:")){const l=lay.lots.find(l=>l.pick&&l.pick.name.toLowerCase().includes(tag.slice(5)));if(l)p={x:l.door.x,z:l.door.z,ry:Math.atan2(l.door.nx,l.door.nz)};}
      if(!p&&D[tag])p={x:x0+D[tag].x,z:z0+D[tag].z,ry:0};if(!p)return;
      const co=Math.cos(p.ry),si=Math.sin(p.ry),x=p.x+a*co+b*si,z=p.z-a*si+b*co,seat=o&&o.sit!=null&&p.seats?p.seats[o.sit]:null,face=o&&o.face!=null?p.ry+o.face:Math.atan2(p.x-x,p.z-z);
      const id=town.id+":"+(tag==="stock"?"stock":i),l=tag.startsWith("door:")&&lay.lots.find(l=>l.pick&&l.pick.name.toLowerCase().includes(tag.slice(5))),who=F.localPlan?F.localPlan(id,{id,town:town.id,job,tag,kind:l?l.pick.shopKind:null}):null;
      const made=post(tag==="stock"?"stock":i,seat?seat.x:x,seat?seat.z:z,seat?seat.face:face,{job,archetype:(o&&o.as)||"laborer",seat,alive:who?()=>F.localOn(id):null,after:who?p=>F.local(p,who):null,opts:F.same("local:"+id,Object.assign({wealth:.25,aggr:.3,outfit:o&&o.outfit},o&&o.opts))});
      if(tag==="stock"&&F.tradeAt&&F.tradeAt[town.id])F.tradeAt[town.id].post=made;
    });
    // ---- and somebody at his own door of an evening, arms folded, looking who comes by: one a town, two in a big one (locals.js: after a while he says good evening)
    const own=lay.lots.filter(l=>l.pick&&l.pick.lotKind==="home"&&!l.grand).sort((a,b)=>H(a.cx,a.cz,0x91)-H(b.cx,b.cz,0x91));
    own.slice(0,own.length>9?2:1).forEach((l,k)=>{
      const n=l.door,s=H(l.cx,l.cz,0x92)<.5?1:-1,id=town.id+":door"+k,who=F.localPlan?F.localPlan(id,{id,town:town.id,job:"resident",tag:"home",hours:[16.8,21.6]}):null;
      if(who)post("door"+k,n.x+n.nx*.75-n.nz*s*1.25,n.z+n.nz*.75+n.nx*s*1.25,Math.atan2(n.nx,n.nz),{job:"resident",archetype:"resident",pose:"foldarms",alive:()=>F.localOn(id),after:p=>F.local(p,who),opts:F.same("local:"+id,{wealth:.3,aggr:.15,age:46+Math.round(H(l.cx,l.cz,0x93)*28)})});
    });
  };
  /* A SHAFT OF LIGHT in haze, for a tower's lamp or a searchlight: one soft ribbon along +z that is turned about its
     own length to the eye. Brightest at the lamp, gone at its end, nothing at its edges, so that it has no shape of its own.
       F.shaft(len, w0, spread)                         the geometry
       F.shaftTurn(mesh, yaw, pitch, ex, ey, ez)        turn it: the way its group looks, and the eye, from the lamp
       F.glowDisc()                                     a round soft patch, one metre, to lie on the ground where it falls */
  const SHAFTS={};let DISC=null;
  F.shaft=(len,w0,spread)=>{const key=len+"|"+w0+"|"+spread;if(SHAFTS[key])return SHAFTS[key];const R=9,n=14,pos=[],col=[],idx=[];for(let j=0;j<=n;j++){const u=j/n,z=.4+len*Math.pow(u,1.7),w=w0+z*spread,f=Math.exp(-z/(len*.42))*(1-u*u);for(let i=0;i<=R;i++){const x=i/R*2-1,e=f*Math.pow(1-x*x,2.2);pos.push(x*w,0,z);col.push(e,e*.97,e*.88);if(i<R&&j<n){const q=j*(R+1)+i;idx.push(q,q+R+1,q+1,q+1,q+R+1,q+R+2);}}}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);return SHAFTS[key]=g;};
  // (its group is turned "YXZ": yaw, then pitch, downwards positive; what is left is the roll)
  F.shaftTurn=(mesh,yaw,pitch,ex,ey,ez)=>{const a=ex*Math.cos(yaw)-ez*Math.sin(yaw),f=ex*Math.sin(yaw)+ez*Math.cos(yaw),b=ey*Math.cos(pitch)+f*Math.sin(pitch);mesh.rotation.z=Math.hypot(a,b)>.01?Math.atan2(b,a)+Math.PI/2:0;};
  F.glowDisc=()=>{if(DISC)return DISC;const pos=[0,0,0],col=[1,.97,.88],idx=[],n=20;for(let r=1;r<=6;r++)for(let i=0;i<n;i++){const a=i/n*6.2832,q=r/6,f=q<.62?1-.18*q:Math.pow(Math.max(0,1-(q-.62)/.38),1.6)*.888;pos.push(Math.cos(a)*q,0,Math.sin(a)*q);col.push(f,f*.97,f*.88);const p=1+(r-1)*n+i,o=1+(r-1)*n+(i+1)%n;if(r===1)idx.push(0,o,p);else idx.push(p-n,o-n,p,o-n,o,p);}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);return DISC=g;};
  /* ONE PERSON, ONE BODY. Somebody with a name who sits here at noon and there at four is two posts, and the one
     who had to get up walked out of the house while the other already sat in his chair: four of her, once.
       F.body.may(name, row)      may a body be made for him at this post: no, while another of him is about and seen
       F.body.mark(name, row, p)  this one is he                                                                     */
  // (asleep on a phone's budget he is off the list of people and still there: peds.js puts him back)
  const BODIES={},here=q=>!!q&&!q.p.dead&&(!!q.p._dormant||(C.cityPeds||[]).includes(q.p));
  F.body={
    of:n=>here(BODIES[n])?BODIES[n].p:null,
    may:(n,row)=>{const q=BODIES[n];if(!here(q)||q.row===row)return true;if(q.p.pos&&(!C.leave||!C.leave.unseen||C.leave.unseen(q.p.pos))&&!q.p.rage){if(C.cityUnpostNpc)C.cityUnpostNpc(q.p);delete BODIES[n];return true;}return false;},
    mark:(n,row,p)=>{F.part(p);const q=BODIES[n];if(here(q)&&q.p!==p&&C.cityUnpostNpc)C.cityUnpostNpc(q.p);BODIES[n]={p,row};}
  };
  /* ONE PERSON, ONE FACE. A body is drawn from the dice of the place it is made at (city/occupy.js), so
     somebody with two places had two faces: Nell at the roadside and Nell behind her counter, an old lady
     another one in each of her rooms. Whoever has a name brings his own dice.
       F.same(name, opts)   the last wrapper round what his body is made with, the same opts at every place
       F.part(p)            he has a part: he says his own lines (F.speak) and none of the street's, unless he
                            is hurt or afraid. ("Nah, I got nothing", said Nell, who had just paid; "Is he
                            dead?", of a passer-by the game had made her friend)
       F.speak(p, t, secs)  what he says                                                                       */
  /* A SHOP'S DOOR, as one goes in by it: the point in the wall, and the way in. (building.door is a point a step and a
     half before it, and its normal looks out into the street; the raised house's own localDoor looks in. Nell was not to
     be spoken to in her shop, only from the pavement: whoever took the one for the other had it the wrong way round.) */
  F.doorIn=b=>{const q=b&&b.localDoor;if(q&&q.nx!=null)return{x:(b.ox||0)+q.x,z:(b.oz||0)+q.z,nx:q.nx,nz:q.nz};const d=b&&b.door;return d?{x:d.x-d.nx*1.6,z:d.z-d.nz*1.6,nx:-d.nx,nz:-d.nz}:null;};
  const code=n=>{let h=2166136261;for(let i=0;i<n.length;i++)h=Math.imul(h^n.charCodeAt(i),16777619);return h>>>0;};
  F.same=(n,o)=>{o=o||{};const s=code("frontier:"+n);o.rigSeed=s;Object.defineProperty(o,"rng",{enumerable:true,configurable:true,get:()=>C.seedStream?C.seedStream("frontier:who:"+n):(()=>{let a=s;return()=>(a=Math.imul(a,1103515245)+12345>>>0)/4294967296;})()});return o;};
  F.part=p=>{if(p)p._part=true;return p;};
  F.speak=(p,t,s)=>{if(!p||p.dead||!C.citySay)return false;p._says=(p._says||0)+1;try{return C.citySay(p,t,null,s||4);}finally{p._says--;}};
  {const was=C.speechGate,scared=p=>p.alarmed>0||p.fear>25||p.ko>0||!!p.rage||!!p.restraint||p.maxHp>0&&p.hp<p.maxHp*.75||/flee|fight|surrender/.test(p.state||"");
    C.speechGate=(p,o)=>p&&p._part&&!p._says&&!(o&&o.reply)&&!scared(p)?false:typeof was==="function"?was(p,o):true;}
  /* WHAT A PERSON OFFERS HANGS ON THE PERSON. registerFixtures is for things: a finger on somebody's body
     asks the body, and what stood beside it as a thing of its own (somebody's Accept) was never found on
     a phone. So a row of `list` with a `ped` puts its verbs on him, once, before the street's own; the rest
     stay things. The verbs still get the row: it is asked for again where he stands. On a phone they are the
     first in the bar by the thumb (`offer`: city/interactions.js).                                          */
  /* WHAT A THING OFFERS STANDS BY THE THUMB TOO. A person's offers were buttons there, a thing's were not: the crate of post
     lay at his feet on the phone and nothing said that he could take it, unless he thought of touching the crate itself. The
     nearest thing before him, its two weightiest verbs, while no gun is out and nobody is fighting (city/interactions.js asks). */
  /* ONE WORD LEADS TO THE NEXT (city/interactions.js then): a verb may carry `next: row => [{ id, label, fn, next }]`, three at the most, and
     so may what follows. A thing whose verb does needs an `id` in its row: it is looked for again a moment later. F.word: a label that
     is printed as it is written, price and all (city/verbword.js cuts the others down to the verb). */
  F.word=s=>{const V=C.cityVerbWord;if(V&&V.keep)V.keep(s);return s;};
  F.then=(t,set,o)=>!!(C.interactions&&C.interactions.then&&C.interactions.then(t,set.filter(Boolean).slice(0,3).map(v=>Object.assign({},v,{label:typeof v.label==="string"?F.word(v.label):v.label})),o||{}));
  const OFFERED=[],thumb={n:0,v:null};
  const things=()=>{
    const P=C.player,p=P&&P.pos;if(!p||P.driving||(P._fighting||0)>0||P._blocking)return null;
    let best=null,bd=2.7,pd=9;const yaw=C.cam?C.cam.yaw:0,fx=-Math.sin(yaw),fz=-Math.cos(yaw);
    for(const s of OFFERED){
      const l=s.list({pos:p,driving:false},p.x,p.z);if(!l)continue;
      for(const r of l){
        if(!r||r.x==null)continue;const dx=r.x-p.x,dz=r.z-p.z,d=Math.hypot(dx,dz);if(r.ped){if((s.verbs||[]).some(o=>!o.canShow||o.canShow(r)))pd=Math.min(pd,d);continue;}if(d>=bd||d>(s.reach?s.reach(r):3)||d>.6&&(dx*fx+dz*fz)/d<0)continue;
        const v=(s.verbs||[]).filter(o=>!o.canShow||o.canShow(r)).sort((a,b)=>(b.prio||0)-(a.prio||0)).slice(0,3);if(!v.length)continue;
        if(C.wallBetween&&C.wallBetween(p.x,p.z,r.x,r.z,(p.y||0)+1.25,{slotOver:(p.y||0)+.7}))continue;bd=d;best={s,r,v};
      }
    }
    return best&&bd<pd&&{name:best.s.name?best.s.name(best.r)||"":"",set:best.v.map(o=>({id:o.id,label:typeof o.label==="function"?o.label(best.r):o.label,fn:()=>{thumb.n=0;if(o.canShow&&!o.canShow(best.r))return;if(o.onSelect)o.onSelect(best.r);if(o.next)F.then(best.r,o.next(best.r));}}))};
  };
  F.thingsNear=things;
  F.fixtures=spec=>{
    if(!OFFERED.length)(C.dockWords=C.dockWords||[]).push(()=>{if(thumb.n--<=0){thumb.n=6;thumb.v=things();}return thumb.v;});
    const I=C.interactions,row=p=>{const l=p&&p.pos&&spec.list({ped:p},p.pos.x,p.pos.z);return l&&l.find(r=>r.ped===p)||null;};
    const hang=p=>{const h=p._offers||(p._offers={});if(h[spec.id])return;h[spec.id]=true;if(spec.name)(p._calls=p._calls||[]).push(q=>{const r=row(q);return r?spec.name(r):"";});      // (and what he is called while he plays it: city/roles.js titleOf)
    for(const v of spec.verbs||[])I.registerFor(p,Object.assign({},v,{prio:(v.prio||0)+120,offer:true,three:true,say:true,forceYes:true,campaignSafe:true,
      label:q=>{const r=row(q);return r?typeof v.label==="function"?v.label(r):v.label:"";},canShow:q=>{const r=row(q);return !!r&&(!v.canShow||!!v.canShow(r));},onSelect:q=>{const r=row(q);if(!r)return;if(v.onSelect)v.onSelect(r);if(v.next)F.then(q,v.next(r));},next:null}));};
    OFFERED.push(spec);return I.registerFixtures(Object.assign({},spec,{verbs:(spec.verbs||[]).map(v=>v.next?Object.assign({},v,{next:null,onSelect:r=>{if(v.onSelect)v.onSelect(r);F.then(r,v.next(r));}}):v),list:(ctx,px,pz)=>{const l=spec.list(ctx,px,pz);if(!l)return null;const o=[];for(const r of l)if(r.ped)hang(r.ped);else o.push(r);return o.length?o:null;}}));
  };
  // the colours all of it is made of
  F.streetPaints=L=>({bark:L.paint(0x5a4433),barkB:L.paint(0x6d5743),snow:L.paint(0xdfe4e8),timber:L.paint(0x463a2e),plank:L.paint(0x6b5f4d),plankB:L.paint(0x564b3c),rust:L.paint(0x6e4028),rustB:L.paint(0x4c2e21),ember:L.glow(0xff6a1c,1,true),tyre:L.paint(0x17171a),steel:L.paint(0x4f5357),
    orange:L.paint(0xb8571c),glass:L.paint(0x22303a),dark:L.paint(0x18191b),grit:L.paint(0x7b7468),amber:L.glow(0xffa020,.5),lamp:L.paint(0xd8d8cc),faded:L.paint(0x5f7276),conc:L.conc(0x8a857b),cloth:L.paint(0x57493a),white:L.paint(0xb9b8b0),coal:L.paint(0x1b1b1d),ore:L.paint(0x6e6052),lampOn:L.glow(0xffe2b0,1.1),tealB:L.paint(0x2f8f92),amberC:L.paint(0xe0a03a),neonT:L.paint(0xb8478a),clothS:L.paint(0x6a5a48),gullG:L.paint(0x8d9499),amberD:L.paint(0xc98a2a),potwire:L.paint(0x8a7a55),dumpA:L.paint(0x2f4a3a),dumpB:L.paint(0x35435a),bag:L.paint(0x141518),bronze:L.paint(0x4f5a4a),water:L.paint(0x2c5866),roofD:L.paint(0x3c4046),tarp:L.paint(0x2f5b8a),bucketM:L.paint(0xb9b4a4),sooty:L.paint(0x3a2c27),stone:L.conc(0x9a968b),stoneB:L.conc(0x6d6a62),red:L.paint(0x9a2f24),hay:L.paint(0xb49a55),hayB:L.paint(0xa08648),apple:L.paint(0x9c2a22),appleB:L.paint(0xb8a03a),neonA:L.glow(0xff3b30,1.5),neonB:L.glow(0x35b8ff,1.5),
    brassN:L.paint(0xa87a2c),wireN:L.paint(0x141517),clA:L.paint(0xb9bcc0),clB:L.paint(0x3f5470),clC:L.paint(0x8c3b32),clD:L.paint(0xc7c0ac),paper:L.paint(0xd9d3c0),paperB:L.paint(0xc4bfa4),tin:L.corr(0x77716a),blue:L.paint(0x2f4a63),pipe:L.paint(0x4a4d50),meter:L.paint(0x868a8c)});
  /* THE CAMPS, for whoever lives in them (the city's own list, CBZ.cityCamps:
     peds.js and aigoals.js send people there, city/trolley.js pushes the cart).
     A camp is {x, z, r, folk, cart:{x, z, yaw}}: the fire, how far round it they
     stand, how many, where the cart is parked. Written when the towns are planned;
     city/props.js starts the list anew when it runs, so it is looked at again. */
  const CAMPS=[];
  F.campsOf=i=>{const D=F.layoutOf?.(i)?.def,[,x0,z0]=F.places[i];return(D&&D.camps||[]).map(([x,z,cx,cz,yaw])=>({x:x0+x,z:z0+z,r:3.6,folk:3,town:i,cart:{x:x0+x+cx,z:z0+z+cz,yaw}}));};
  let campT=0;
  C.onUpdate&&C.onUpdate(41.89,dt=>{
    if(C.game.mode!=="city"||(campT-=dt)>0)return;campT=3;if(!C.city?.arena||!F.layoutOf)return;
    if(!CAMPS.length)F.places.forEach((_,i)=>CAMPS.push(...F.campsOf(i)));
    const L=C.cityCamps||(C.cityCamps=[]);for(const c of CAMPS)if(!L.includes(c))L.push(c);
  });
  /* SOMETHING THAT LIGHTS THE GROUND: a drum fire, a sign, a yard lamp. The town
     lamps' own list (city/props.js, city/shopglow.js) gives it a pool on the
     ground, a real light when you are near and a point of light from far off. */
  F.lightAt=(A,x,y,z,ang)=>{
    const L=A._townLampHeads||(A._townLampHeads=[]),k=A._frontierLights||(A._frontierLights=new Set()),id=Math.round(x)+","+Math.round(z);
    if(k.has(id))return;k.add(id);                         // (the parcel can be raised again: one light all the same)
    L.push({im:null,i:0,x,z,y,h:Math.max(4.2,y),ang:ang||0});
  };
  /* LIGHT ON A WALL AND ON THE GROUND, with no light object: soft warm patches laid a hand's
     breadth before the wall, additive, one mesh a house, brought up with the night.
       walls: {x, y, z, w, h, nx, nz, k, c, down}   the foot's middle, the way the wall faces;
              brightest at the foot, or (`down`) under the eave
       discs: {x, z, r, k, c}                       round a lamp, lying on the land
       far:   how near one has to be for it to be drawn                                       */
  const WASH=[],WARM=[1,.66,.34];
  F.wash=(root,name,walls,discs,far)=>{
    const pos=[],col=[],idx=[],N=6;let cx=0,cz=0,m=0;
    for(const q of walls||[]){const b=pos.length/3,c=q.c||WARM;cx+=q.x;cz+=q.z;m++;for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){const u=i/N*2-1,v=j/N,t=q.down?1-v:v,s=Math.max(0,1-Math.abs(u)/(.34+.66*t)),k=(q.k==null?.62:q.k)*s*s*(3-2*s)*(1-t)*(1-t*.35)*Math.min(1,.35+t*6);pos.push(q.x+q.nz*u*q.w/2,q.y+v*q.h,q.z-q.nx*u*q.w/2);col.push(c[0]*k,c[1]*k,c[2]*k);if(i<N&&j<N){const a=b+j*(N+1)+i;idx.push(a,a+1,a+N+1,a+1,a+N+2,a+N+1);}}}
    for(const q of discs||[]){const b=pos.length/3,c=q.c||WARM,n=12,k=q.k==null?.4:q.k;cx+=q.x;cz+=q.z;m++;pos.push(q.x,F.height(q.x,q.z)+.1,q.z);col.push(c[0]*k,c[1]*k,c[2]*k);for(let r=1;r<=3;r++)for(let i=0;i<n;i++){const a=i/n*6.2832,d=q.r*r/3,x=q.x+Math.cos(a)*d,z=q.z+Math.sin(a)*d,f=k*[0,.55,.17,0][r];pos.push(x,F.height(x,z)+.1,z);col.push(c[0]*f,c[1]*f,c[2]*f);const p=b+1+(r-1)*n+i,o=b+1+(r-1)*n+(i+1)%n;if(r===1)idx.push(b,o,p);else idx.push(p-n,o-n,p,o-n,o,p);}}
    if(!idx.length)return null;const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeBoundingSphere();
    const o=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4,name:"frontier-wash"}));o.name=name;o.renderOrder=4;o.visible=false;o.userData.dynamic=true;root.add(o);WASH.push({o,x:cx/m,z:cz/m,far:far||700,n:-1});return o;
  };
  if(C.onUpdate)C.onUpdate(41.88,()=>{if(!WASH.length)return;const n=Math.max(0,Math.min(1,((C.litAmount||0)-.15)/.6)),p=C.player&&C.player.pos;for(const w of WASH){const on=n>0&&!!p&&!(w.o.userData.off&&w.o.userData.off())&&Math.abs(p.x-w.x)<w.far&&Math.abs(p.z-w.z)<w.far;if(w.o.visible!==on)w.o.visible=on;if(on&&Math.abs(w.n-n)>.01){w.n=n;w.o.material.color.setScalar(n);}}});
  // a drum's fire, the mill's burner, the stack at the oil field: city/drumfire.js, which Gang City's drums burn with as well
  F.flamePixels=()=>C.drumFire.pixels();F.fireAt=(A,x,y,z,size)=>C.drumFire?C.drumFire.at(A.root,x,y,z,size):null;
})(window.CBZ);
