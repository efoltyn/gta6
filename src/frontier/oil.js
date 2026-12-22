/* Mesa Verde: the oil field. Pumps that nod all day, a derrick, tanks, a
   loading rack with tanker trucks at it, and the flare you see from the highway
   at night.

   Everything that holds oil is on CBZ.fuelTanks (city/fuel_hazards.js): shoot a
   hole in it and it leaks, set fire to the puddle or put a rocket into it and it
   goes, and takes its neighbours with it. What is left is a burnt shell.

     F.oilField(A, town, at, jacks, PARKED)   at {x, z}: the flare; jacks [[x, z, ry]]
     F.oilPlan                                where the parts stand (checks read it)
   The flare's light is CBZ.bigFlame (city/flare.js), when that is on the page. */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  // metres from the flare. The ground is level, and no house stands, within 60 of it.
  const PLAN=F.oilPlan={r:72,free:60,stack:31,tanks:[[-47,-12],[-47,5],[-47,22],[-31,-12],[-31,5],[-31,22]],tankR:6.4,tankH:8.2,derrick:[44,24],rack:[-38,-42],columns:[[20,-16,1.5,19],[26,-12,1.15,15],[18,-8,1.0,12]],
    jacks:[[38,-34,.3],[60,-8,1.9],[24,46,.8],[54,46,2.6],[-12,54,1.2],[-38,46,.4]],trucks:[[-43.4,-42,0],[-32.6,-42,0]]};
  if(!window.THREE)return;
  const THREE=window.THREE,FIELDS=F.oilFields=[],m4=new THREE.Matrix4(),q4=new THREE.Quaternion(),v3=new THREE.Vector3(),s3=new THREE.Vector3(1,1,1),AX=new THREE.Vector3(1,0,0),AY=new THREE.Vector3(0,1,0),q5=new THREE.Quaternion(),GONE=new THREE.Matrix4().makeScale(0,0,0);
  const one=(O,L,mats,draw)=>{const K=new O.Frame(new THREE.Group(),0,0,0,0);draw(K);return F.finishPaint(K,mats,{}).children[0].geometry;};
  const inst=(A,g,n,name,cast)=>{const m=new THREE.InstancedMesh(g,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),n);m.name=name;m.castShadow=!!cast;m.receiveShadow=true;m.frustumCulled=false;m.userData.dynamic=true;A.root.add(m);return m;};
  F.oilField=(A,town,at,jacks,PARKED)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),P=PLAN;
    const M={steel:L.paint(0x74787a),steelB:L.paint(0x8d9194),dark:L.paint(0x26282b),rust:L.paint(0x6e4028),yellow:L.paint(0xb08a2c),white:L.paint(0xbdbab0),red:L.paint(0x8f2f26),conc:L.paint(0x8a857b),wood:L.paint(0x5a4a38),green:L.paint(0x3f5a48),lamp:L.glow(0xffe0a8,1),beacon:L.glow(0xff2a1c,1)};
    // ---- the flare: a stack held by three wires, its tip burnt black
    K.cyl("steel",0,P.stack/2,0,.34,.42,P.stack,14);K.cyl("dark",0,P.stack-1.4,0,.5,.44,2.8,14);K.cyl("conc",0,.35,0,1.6,1.7,.7,16);K.solid(-1.6,1.6,-1.6,1.6,0,4);K.solid(-.45,.45,-.45,.45,0,P.stack);
    for(let i=0;i<3;i++){const a=.5+i*Math.PI*2/3,x=Math.cos(a)*17,z=Math.sin(a)*17;K.rod("dark",0,P.stack*.72,0,x,.3,z,.035,4);K.box("conc",x,.2,z,1,.5,1);}
    for(let y=1.2;y<P.stack-3;y+=.42)K.box("steelB",.52,y,0,.05,.05,.44);for(const s of [-1,1])K.box("steelB",.52,P.stack/2-1,s*.22,.05,P.stack-4,.05);
    // ---- the tanks: the floor and the bund round them here, the tanks themselves in one draw
    const T=P.tanks,xs=T.map(t=>t[0]),zs=T.map(t=>t[1]),bx0=Math.min(...xs)-9,bx1=Math.max(...xs)+9,bz0=Math.min(...zs)-9,bz1=Math.max(...zs)+9;
    for(const [x0,x1,z0,z1] of [[bx0,bx1,bz0-.2,bz0+.2],[bx0,bx1,bz1-.2,bz1+.2],[bx0-.2,bx0+.2,bz0,bz1],[bx1-.2,bx1+.2,bz0,bz1]]){K.box("conc",(x0+x1)/2,.5,(z0+z1)/2,x1-x0,1,z1-z0);K.solid(x0,x1,z0,z1,0,1);}
    const tank=one(O,L,M,k=>{const R=P.tankR,H=P.tankH;k.cyl("white",0,H/2,0,R,R,H,28);k.cyl("steelB",0,H+.35,0,.5,R+.05,.7,28);for(const y of [H*.33,H*.66,H-.1])k.cyl("steelB",0,y,0,R+.05,R+.05,.12,28);k.cyl("rust",0,.12,0,R+.12,R+.12,.24,28);k.box("red",0,H*.55,R+.02,2.6,.5,.03);
      for(let i=0;i<20;i++){const a=i/20*Math.PI*1.05,y=.3+i/20*H,x=Math.cos(a)*(R+.5),z=Math.sin(a)*(R+.5);k.box("dark",x,y,z,.95,.07,.42,-a);k.cyl("dark",Math.cos(a)*(R+.95),y+.5,Math.sin(a)*(R+.95),.025,.025,1,4);}k.cyl("steel",0,.7,R+.6,.22,.22,1.5,10,Math.PI/2);k.cyl("red",0,1.15,R+.9,.3,.3,.06,12);});
    const burnt=one(O,L,{dark:L.paint(0x16171a),rust:L.paint(0x3a251b),ash:L.paint(0x2c2a28)},k=>{const R=P.tankR;for(let i=0;i<22;i++){const a=i/22*Math.PI*2,h=1.2+3.6*Math.abs(Math.sin(i*2.3)*Math.cos(i*1.1)),lean=.16*Math.sin(i*1.7);k.box(i%3?"dark":"rust",Math.cos(a)*(R-.2),h/2,Math.sin(a)*(R-.2),.09,h,1.95,-a,0,lean);}k.cyl("ash",0,.16,0,R-.5,R-.3,.32,20);k.box("rust",1.5,1.0,-1,5.2,.1,4.2,.5,.3,.2);k.box("dark",-2,.7,2,4,.1,3,1.2,-.25,.1);});
    const live=inst(A,tank,T.length,"oil tanks",true),dead=inst(A,burnt,T.length,"burnt tanks",true),list=C.fuelTanks||(C.fuelTanks=[]);
    for(let i=list.length-1;i>=0;i--)if(list[i].A&&list[i].A!==A)list.splice(i,1);                       // (a world that is gone)
    T.forEach(([x,z],i)=>{
      live.setMatrixAt(i,m4.makeRotationY(i*1.3).setPosition(X+x,0,Z+z));dead.setMatrixAt(i,GONE);const r=P.tankR*.72;K.solid(x-P.tankR*.94,x+P.tankR*.94,z-r*.5,z+r*.5,0,P.tankH);K.solid(x-r*.5,x+r*.5,z-P.tankR*.94,z+P.tankR*.94,0,P.tankH);K.solid(x-r,x+r,z-r,z+r,0,P.tankH);
      list.push({A,x:X+x,y:0,z:Z+z,r:P.tankR,h:P.tankH,hp:150,scale:1.3,leak:true,kind:"tank",blow(){live.setMatrixAt(i,GONE);dead.setMatrixAt(i,m4.makeRotationY(i*2.1).setPosition(X+x,0,Z+z));live.instanceMatrix.needsUpdate=dead.instanceMatrix.needsUpdate=true;}});
      // a pipe from every tank to the rack line
      K.cyl("steel",(x+(-39))/2,.55,z+P.tankR+.9,.16,.16,Math.abs(x+39),8,0,Math.PI/2);
    });
    for(const o of [-.45,0,.45]){K.cyl("steel",-39+o,.55,(P.rack[1]+30)/2,.15,.15,30-P.rack[1],8,Math.PI/2);}for(let z=P.rack[1]+4;z<30;z+=5)K.box("conc",-39,.2,z,1.5,.4,.3);
    // ---- the loading rack: a roof on posts, a walkway over the trucks, two arms
    { const [x,z]=P.rack;for(const a of [-1,1])for(const b of [-1,1]){K.box("steel",x+a*9.4,3,z+b*5,.26,6,.26);K.solid(x+a*9.4-.15,x+a*9.4+.15,z+b*5-.15,z+b*5+.15,0,6);}
      K.box("green",x,6.15,z,20.4,.22,11.6);K.box("white",x,5.85,z-5.8,20.4,.7,.08);K.box("white",x,5.85,z+5.8,20.4,.7,.08);K.box("steelB",x,4.1,z,1.2,.1,10);for(const s of [-1,1])K.box("yellow",x+s*.6,4.65,z,.05,.05,10);for(const s of [-1,1])for(let i=-2;i<=2;i++)K.box("yellow",x+s*.6,4.4,z+i*2.4,.05,.6,.05);
      for(let i=0;i<9;i++)K.box("steelB",x,.4+i*.42,z+5.4+(8-i)*.32,1,.06,.3);for(const s of [-1,1]){K.cyl("steel",x+s*2.6,4.6,z-1,.09,.09,3.8,8,0,Math.PI/2);K.cyl("dark",x+s*4.4,4,z-1,.08,.08,1.2,8);K.box("red",x+s*1.4,1.1,z+2,.5,1.7,.5);K.box("lamp",x+s*5,6.0,z,3,.06,.3);F.lightAt?.(A,X+x+s*5,5.6,Z+z,0);}K.solid(x-1.7,x+1.7,z+1.7,z+2.3,0,2);
      if(PARKED)for(const [tx,tz,ry] of P.trucks)PARKED.push({x:X+tx,z:Z+tz,face:ry,model:"Fuel Tanker",A,car:null,spawn:()=>C.spawnFuelTanker&&C.spawnFuelTanker(X+tx,Z+tz,ry,{})}); }
    // ---- three columns with their pipes, a control hut
    for(const [x,z,r,h] of P.columns){K.cyl("steelB",x,h/2+.6,z,r,r,h,18);K.cyl("steelB",x,h+.6+r*.3,z,r*.35,r,r*.6,18);K.cyl("conc",x,.4,z,r+.4,r+.5,.8,16);for(let y=4;y<h;y+=4.5){K.cyl("yellow",x,y,z,r+.75,r+.75,.07,18);K.cyl("yellow",x,y+1,z,r+.78,r+.78,.05,18);}K.solid(x-r,x+r,z-r,z+r,0,h);K.cyl("rust",x+r+.35,h/2,z,.11,.11,h,8);K.box("lamp",x,h+1.2,z+r,.4,.16,.2);}
    K.cyl("steel",11,3.4,-12,.17,.17,18,8,0,Math.PI/2);K.cyl("rust",11,3.9,-11.4,.14,.14,18,8,0,Math.PI/2);for(const x of [3,8,13]){K.box("steel",x,1.7,-11.7,.2,3.4,.2);K.box("steel",x,3.2,-11.7,.2,.2,1.8);}K.cyl("steel",2,1.8,-6,.17,.17,12,8,Math.PI/2);K.box("white",30,1.4,2,6,2.8,4);K.box("dark",30,2.9,2,6.5,.15,4.5);K.box("dark",28.4,1.1,4.03,1,2.1,.05);K.box("lamp",31.2,1.8,4.03,1.8,.8,.04);K.solid(27,33,0,4,0,3);F.lightAt?.(A,X+28.4,3,Z+5,0);
    // ---- the derrick: four legs leaning in, braced, a crown, a red light
    { const [x,z]=P.derrick,H=33,b=4.2,t=.9;const c=(k,y)=>[x+(k&1?1:-1)*(b+(t-b)*y/H),z+(k&2?1:-1)*(b+(t-b)*y/H)];
      for(let k=0;k<4;k++){const a=c(k,1.4),e=c(k,H);K.bar("yellow",a[0],1.4,a[1],e[0],H,e[1],.26,.26);}
      for(let i=0;i<8;i++){const y0=1.4+i*(H-1.4)/8,y1=1.4+(i+1)*(H-1.4)/8;for(const [p,q] of [[0,1],[1,3],[3,2],[2,0]]){const a=c(p,y0),e=c(q,y1),f=c(q,y0),g=c(p,y1);K.bar("yellow",a[0],y0,a[1],e[0],y1,e[1],.1,.1);K.bar("yellow",f[0],y0,f[1],g[0],y1,g[1],.1,.1);K.bar("yellow",a[0],y0,a[1],f[0],y0,f[1],.12,.12);}}
      K.box("steel",x,.9,z,11,1,11);K.solid(x-5.5,x+5.5,z-5.5,z+5.5,0,1.4);K.box("dark",x,H+.4,z,2.4,.8,2.4);K.box("beacon",x,H+1,z,.4,.4,.4);K.cyl("steelB",x,9,z,.13,.13,15,8);K.box("red",x,13.5,z,.7,1.6,.7);K.box("white",x+3.6,2.6,z-3.2,2.6,2.4,2.4);for(let i=0;i<9;i++)K.cyl("rust",x-8.2+i*.36,.3,z+1,.15,.15,11,8,Math.PI/2);K.solid(x-8.5,x-5.2,z-4.5,z+6.5,0,.5);F.lightAt?.(A,X+x,5,Z+z+6,0);F.lightAt?.(A,X+x-6,5,Z+z-6,0); }
    // ---- the fence, its gate in the north
    { const R=P.r-4,n=(x0,z0,x1,z1)=>{const l=Math.hypot(x1-x0,z1-z0),k=Math.round(l/3.4),ax=x0!==x1;for(let i=0;i<=k;i++)K.cyl("steelB",x0+(x1-x0)*i/k,1.1,z0+(z1-z0)*i/k,.045,.045,2.2,6);for(const y of [.15,1.1,2.1])K.box("steelB",(x0+x1)/2,y,(z0+z1)/2,ax?l:.03,.03,ax?.03:l);K.solid(Math.min(x0,x1)-.05,Math.max(x0,x1)+.05,Math.min(z0,z1)-.05,Math.max(z0,z1)+.05,0,2.1);};
      n(-R,-R,-9,-R);n(3,-R,R,-R);n(-R,R,R,R);n(-R,-R,-R,R);n(R,-R,R,R);K.box("yellow",-3,2.5,-R,12.4,.16,.16);for(const x of [-9,3]){K.box("yellow",x,1.3,-R,.3,2.6,.3);K.solid(x-.16,x+.16,-R-.16,-R+.16,0,2.6);}K.box("white",-13,1.7,-R-.1,3.4,1.5,.06);K.box("red",-13,2.1,-R-.14,2.8,.3,.02);K.box("dark",-13,1.55,-R-.14,2.4,.14,.02);K.box("dark",-13,1.3,-R-.14,2,.14,.02); }
    F.finishPaint(K,M,{lamp:false,beacon:false});
    // ---- the pumps: a frame that stands, a beam that nods, weights that turn
    const J=P.jacks.map(([x,z,r])=>[X+x,Z+z,r]).concat((jacks||[]).map(([x,z,r])=>[town.x+x,town.z+z,r])),N=J.length;
    const mats={green:M.green,dark:M.dark,rust:M.rust,yellow:M.yellow,conc:M.conc,steel:M.steel};
    const base=inst(A,one(O,L,mats,k=>{k.box("conc",0,.15,0,2.4,.3,7.6);for(const s of [-1,1]){k.bar("green",s*.95,.3,-.9,s*.12,4.4,.2,.2,.2);k.bar("green",s*.95,.3,1.4,s*.12,4.4,.2,.2,.2);}k.box("green",0,1.2,-2.5,1.1,1.5,1.5);k.box("dark",0,.9,-3.6,.9,1,.8);k.cyl("rust",0,.6,3.1,.16,.2,1.3,10);k.box("rust",0,1.0,3.1,.7,.12,.12);k.cyl("steel",0,.3,4.3,.1,.1,2.4,8,Math.PI/2);for(let i=0;i<4;i++)k.box("yellow",i<2?(i?1.5:-1.5):0,.95,i<2?-2.6:(i===2?-4.3:-.7),i<2?.05:3,.05,i<2?3.6:.05);}),N,"pump frames",true);
    const beam=inst(A,one(O,L,mats,k=>{k.box("green",0,0,0,.34,.42,6.4);for(let i=0;i<7;i++){const a=-.62+i*.21;k.box("green",0,Math.sin(a)*1.15-.35,2.35+Math.cos(a)*1.0,.42,.34,.3,0,-a);}k.box("green",0,-.35,3.0,.38,1.9,.5);k.box("dark",0,0,-3.1,.5,.3,.5);k.cyl("steel",0,-2.1,3.38,.022,.022,2.6,5);k.box("dark",0,-3.3,3.38,.3,.1,.2);}),N,"pump beams",true);
    const crank=inst(A,one(O,L,mats,k=>{for(const s of [-1,1]){k.box("dark",s*.75,.1,0,.16,1.9,.4);k.box("yellow",s*.78,.85,0,.26,.95,1.25);k.bar("steel",s*.75,-.75,0,s*.55,2.2,-.3,.09,.09);}k.cyl("steel",0,0,0,.12,.12,1.6,10,0,Math.PI/2);}),N,"pump weights",true);
    J.forEach(([x,z,r],i)=>{base.setMatrixAt(i,m4.makeRotationY(r).setPosition(x,0,z));K.solid(x-X-1.5,x-X+1.5,z-Z-1.5,z-Z+1.5,0,4);
      list.push({A,x,y:0,z,r:1.7,h:5.2,hp:70,scale:.62,leak:true,kind:"jack",blow(){W.off[i]=1;W.tip[i]=.55+.3*Math.sin(i*2.1);}}); });
    // ---- the fire at the top of the stack
    const fire=new THREE.Group();fire.position.set(X,P.stack,Z);fire.name="flare";fire.userData.dynamic=true;
    for(const [w,h,col,o] of [[1.5,6.4,0xff6a1a,.62],[1.05,4.7,0xffa436,.7],[.6,3.0,0xffe39a,.85]]){const g=new THREE.ConeGeometry(w,h,10,5,true);g.translate(0,h/2-.3,0);const p=g.attributes.position;for(let i=0;i<p.count;i++){const t=Math.max(0,p.getY(i)/h);p.setX(i,p.getX(i)*(1-.15*t)+Math.sin(t*5)*.18*w);}const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:o,depthWrite:false,side:THREE.DoubleSide,fog:false}));m.frustumCulled=false;m.castShadow=false;fire.add(m);}
    A.root.add(fire);
    const W={A,X,Z,J,N,base,beam,crank,fire,off:new Uint8Array(N),tip:new Float32Array(N),t:0,near:null,light:C.bigFlame?C.bigFlame({x:X,y:P.stack+2,z:Z,r:190,c:0xff8a3c}):null};FIELDS.push(W);nod(W);
  };
  function nod(W){
    for(let i=0;i<W.N;i++){
      const [x,z,r]=W.J[i],a=W.off[i]?0:W.t*1.15+i*1.7,k=W.off[i]?-W.tip[i]:Math.sin(a)*.21;
      q4.setFromAxisAngle(AY,r);q5.setFromAxisAngle(AX,-k);W.beam.setMatrixAt(i,m4.compose(v3.set(x,W.off[i]?3.5:4.55,z),q4.multiply(q5),s3));
      q4.setFromAxisAngle(AY,r);q5.setFromAxisAngle(AX,a);v3.set(-2.5*Math.sin(r),1.75,-2.5*Math.cos(r));W.crank.setMatrixAt(i,m4.compose(v3.set(x+v3.x,1.75,z+v3.z),q4.multiply(q5),s3));
    }
    W.beam.instanceMatrix.needsUpdate=W.crank.instanceMatrix.needsUpdate=true;
  }
  C.onUpdate&&C.onUpdate(41.97,dt=>{
    if(C.game.mode!=="city")return;const p=C.player&&C.player.pos;if(!p)return;
    for(const W of FIELDS){
      if(C.city?.arena!==W.A)continue;const d=Math.abs(p.x-W.X)+Math.abs(p.z-W.Z);if(d>2600)continue;
      W.t+=dt;const f=.86+.1*Math.sin(W.t*2.3)+.07*Math.sin(W.t*5.9+1)+.05*Math.sin(W.t*11.7);if(W.light)W.light.k=Math.min(1,f);
      const wind=C.windNow?C.windNow():null,lx=wind&&isFinite(wind.x)?wind.x*.05:.12,lz=wind&&isFinite(wind.z)?wind.z*.05:.05;
      W.fire.children.forEach((m,k)=>{m.scale.set(1+.1*Math.sin(W.t*(7+k*3)),f*(1+.12*Math.sin(W.t*(9+k*4)+k)),1+.1*Math.cos(W.t*(6+k*3)));m.rotation.set(lz,W.t*(.7+k*.5),-lx);});
      // close by, the real fire takes over from the far one
      if(C.volfx&&C.volfx.fire&&d<260){if(!W.near||!W.near.alive){try{W.near=C.volfx.fire(W.X,PLAN.stack-.2,W.Z,{size:3.6,dur:60});}catch(e){W.near=null;}}}
      const real=!!(W.near&&W.near.alive&&d<260);if(W.fire.visible===real)W.fire.visible=!real;
      if(d<620||(W.skip=(W.skip|0)+1)%5===0&&d<1400)nod(W);
    }
  });
})(window.CBZ);
