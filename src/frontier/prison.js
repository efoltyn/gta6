/* Red Bluff: the prison under the bluff.

   A concrete wall four hundred and forty metres round, six towers with lights that
   go round at night, a steel gate, and the yard, where the men are let out by day.
   The west half of it stands empty and level: that is where a cell block goes when
   somebody builds one (F.prisonPlan.free).

   THE WALL COMES DOWN. It is made of lengths, and a blast close to one takes it
   out. Whoever is in the yard sees the hole and runs for it.

     F.prison(A, town, at)     at {x, z}: the middle of the yard, the gate east
     F.prisonBreach(P, i, by)  length i goes (what a blast calls)
     F.prisons                 the prisons (checks read them)                       */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const PLAN=F.prisonPlan={w:62,d:48,seg:4,h:6.4,gate:5,towers:[[-62,-48],[62,-48],[-62,48],[62,48],[0,-48],[0,48]],court:[22,-22,14,24],tables:[[10,14],[19,14],[28,14],[10,24],[19,24]],weights:[38,20],phones:[52,-20],free:[-56,-6,-42,42]};
  // the lengths of the wall: middle, along x or z, and which is the gate
  F.prisonWall=()=>{const S=[],n=PLAN.seg;for(const s of [-1,1])for(let x=-PLAN.w+n/2;x<PLAN.w;x+=n)S.push({x,z:s*PLAN.d,ax:true});for(const s of [-1,1])for(let z=-PLAN.d+n/2;z<PLAN.d;z+=n)S.push({x:s*PLAN.w,z,ax:false,gate:s>0&&Math.abs(z)<PLAN.gate});return S;};
  if(!window.THREE)return;
  const THREE=window.THREE,JAILS=F.prisons=[],g=C.game,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,ZERO=new THREE.Matrix4().makeScale(0,0,0),m4=new THREE.Matrix4();
  // (a coil of wire is a ribbon seen from both sides: a third of the triangles of a bar)
  const strip=(k,a,b,c,d)=>{const q=new THREE.BufferGeometry();q.setAttribute("position",new THREE.Float32BufferAttribute([...a,...b,...c,...a,...c,...d,...a,...c,...b,...a,...d,...c],3));q.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(24),2));q.computeVertexNormals();k.put("steel",q);};
  const inst=(A,geo,n,name)=>{const m=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true}),n);m.name=name;m.castShadow=C.deviceClass!=="phone";m.receiveShadow=true;m.frustumCulled=false;m.userData.dynamic=true;A.root.add(m);return m;};
  F.prison=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),P=PLAN,geoOf=(M,draw)=>{const k=new O.Frame(new THREE.Group(),0,0,0,0);draw(k);return F.finishPaint(k,M,{}).children[0].geometry;};
    const M={conc:L.paint(0x8f8b80),concB:L.paint(0x7a766c),dark:L.paint(0x24272a),steel:L.paint(0x6c7276),rust:L.paint(0x6e4a34),glass:L.paint(0x24343c),white:L.paint(0xc9c6ba),orange:L.paint(0xc8621c),yellow:L.paint(0xc29a2c),snow:L.paint(0xdfe5ea),wood:L.paint(0x6b5a44),blue:L.paint(0x3a5a7a),lamp:L.glow(0xffeccb,1.2)};
    // ---- the wall in lengths, wire coiled along the top; the gate's own lengths are steel
    const S=F.prisonWall(),W=P.h,len=P.seg,wall=geoOf(M,k=>{k.box("conc",0,W/2,0,len+.02,W,.62);k.box("concB",0,.35,0,len+.02,.7,.8);k.box("concB",0,W+.08,0,len+.02,.2,.84);k.box("concB",-len/2,W/2,0,.5,W,.86);for(let i=0;i<5;i++){const x=-len/2+.4+i*.8;for(let q=0;q<6;q++){const a=q/6*Math.PI*2,b=(q+1)/6*Math.PI*2,w3=(u,r,o)=>[x+u*.13+o,W+.52+Math.sin(r)*.3,Math.cos(r)*.3];strip(k,w3(q,a,0),w3(q+1,b,0),w3(q+1,b,.03),w3(q,a,.03));}}k.box("snow",0,W+.2,0,len,.05,.7);}),
      gate=geoOf(M,k=>{k.box("steel",0,2.7,0,len+.02,5.2,.18);for(let i=0;i<4;i++)k.box("rust",-len/2+.5+i,2.7,.12,.1,5.2,.08);for(const y of [.3,2.7,5.1])k.box("dark",0,y,.12,len,.22,.1);k.box("conc",0,5.95,0,len+.02,1.0,.9);k.box("snow",0,6.48,0,len,.06,.9);}),
      rubble=geoOf(M,k=>{for(let i=0;i<20;i++){const x=(H(i,1,7)-.5)*4.4,z=(H(i,2,7)-.5)*4.2,r=.35+.85*H(i,3,7)*(1-Math.abs(z)/3.4);k.box(i%3?"conc":"concB",x,r*.36,z,r*1.5,r*.8,r,H(i,4,7)*3,H(i,5,7)-.5,H(i,6,7)-.5);}for(let i=0;i<5;i++)k.bar("rust",(H(i,7,7)-.5)*3.6,.2,(H(i,8,7)-.5)*2.6,(H(i,9,7)-.5)*4.6,1.3*H(i,10,7),(H(i,11,7)-.5)*3,.03,.03);});
    const J={A,town,x:X,z:Z,S,wall:inst(A,wall,S.filter(s=>!s.gate).length,"prison wall"),gate:inst(A,gate,S.filter(s=>s.gate).length,"prison gate"),rubble:inst(A,rubble,16,"prison rubble"),down:0,men:[],guards:[],beams:[],hole:null,t:0};JAILS.push(J);
    J.rubble.count=0;let nw=0,ng=0;
    S.forEach(s=>{
      m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(X+s.x,0,Z+s.z);s.k=s.gate?ng++:nw++;(s.gate?J.gate:J.wall).setMatrixAt(s.k,m4);s.up=true;
      s.col={minX:X+s.x-(s.ax?len/2:.42),maxX:X+s.x+(s.ax?len/2:.42),minZ:Z+s.z-(s.ax?.42:len/2),maxZ:Z+s.z+(s.ax?.42:len/2),y0:0,y1:W,ref:null,veh:s.gate?J.gate:J.wall};if(C.colliderAdd)C.colliderAdd(s.col);else C.colliders.push(s.col);
    });
    // ---- the towers: a shaft, a cabin of glass, a light on its roof
    for(const [x,z] of P.towers){const ox=x+Math.sign(x)*1.4,oz=z+Math.sign(z)*1.4;K.box("conc",ox,4.6,oz,2.9,9.2,2.9);K.box("concB",ox,9.4,oz,4.4,.4,4.4);K.box("glass",ox,10.7,oz,3.5,2.2,3.5);for(const a of [-1,1])for(const b of [-1,1])K.box("dark",ox+a*1.76,10.7,oz+b*1.76,.16,2.3,.16);K.box("dark",ox,12.0,oz,4.6,.3,4.6);K.box("snow",ox,12.24,oz,4.4,.2,4.4);for(const s of [-1,1]){K.box("steel",ox+s*2.1,10.05,oz,.05,.9,4.2);K.box("steel",ox,10.05,oz+s*2.1,4.2,.9,.05);}K.cyl("dark",ox,12.9,oz,.34,.34,.9,12);K.solid(ox-1.5,ox+1.5,oz-1.5,oz+1.5,0,12);
      const lm=()=>new THREE.MeshBasicMaterial({vertexColors:true,color:0,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6}),b=new THREE.Group(),arm=new THREE.Mesh(F.shaft(96,.3,.045),lm()),pool=new THREE.Mesh(F.glowDisc(),lm());b.position.set(X+ox,12.9,Z+oz);b.rotation.order="YXZ";b.name="tower light";b.add(arm);pool.name="tower light on the ground";for(const q of [b,arm,pool]){q.userData.dynamic=true;q.matrixAutoUpdate=true;q.frustumCulled=false;}arm.renderOrder=6;pool.renderOrder=5;b.visible=pool.visible=false;A.root.add(b,pool);
      // where it looks, in turn: two places in the yard, two before the wall
      J.beams.push({b,arm,pool,x:X+ox,z:Z+oz,k:H(x,z,4)*20,way:[[x*.45,z*.25],[x*.95+Math.sign(x)*15,z*.55],[x*.2,z*.62],[x+Math.sign(x)*21,z*.12]].map(q=>[X+q[0],Z+q[1]])});F.lightAt?.(A,X+x-Math.sign(x)*4,6,Z+z-Math.sign(z)*4,0);}
    // ---- the gatehouse outside, its sign
    K.box("conc",P.w+6.4,1.7,-9.6,6.4,3.4,5);K.box("dark",P.w+6.4,3.5,-9.6,7,.24,5.6);K.box("snow",P.w+6.4,3.7,-9.6,6.8,.18,5.4);K.box("glass",P.w+9.62,1.9,-9.6,.05,1.1,3);K.box("dark",P.w+6.4,1.15,-7.06,1,2.2,.05);K.box("lamp",P.w+6.4,2.9,-6.98,1.4,.12,.12);K.solid(P.w+3.2,P.w+9.6,-12.1,-7.1,0,3.5);F.lightAt?.(A,X+P.w+6.4,3.4,Z-6,0);for(const s of [-1,1]){K.box("yellow",P.w+2.6,.5,s*6.2,.4,1,.4);K.solid(P.w+2.3,P.w+2.9,s*6.2-.3,s*6.2+.3,0,1);}
    K.box("white",P.w+.62,4.3,12,.3,1.6,10.6);F.board?.(A,"RED BLUFF STATE PRISON",10.2,1.3,X+P.w+.79,4.3,Z+12,Math.PI/2,"#d8d3c4","#1f2326");
    // ---- the yard: a court, tables, iron to lift, telephones, a painted line nobody crosses
    F.patch&&F.patch(A.root,[{x:X+P.court[0],z:Z+P.court[1],w:P.court[2]+5,d:P.court[3]+5},{x:X+19,z:Z+19,w:24,d:16},{x:X+41,z:Z+20,w:12,d:7}],"slabs");
    {const [cx,cz,cw,cd]=P.court;for(const s of [-1,1]){K.box("white",cx+s*cw/2,.04,cz,.09,.012,cd);K.box("white",cx,.04,cz+s*cd/2,cw,.012,.09);K.cyl("steel",cx,1.8,cz+s*(cd/2+.7),.09,.11,3.6,8);K.box("white",cx,3.6,cz+s*(cd/2+.05),1.8,1.1,.06);K.cyl("orange",cx,3.05,cz+s*(cd/2-.35),.24,.24,.04,14);K.solid(cx-.15,cx+.15,cz+s*(cd/2+.7)-.15,cz+s*(cd/2+.7)+.15,0,3.6);}K.box("white",cx,.04,cz,cw,.012,.09);}
    P.tables.forEach(([x,z])=>{K.box("steel",x,.76,z,1.7,.08,.9);K.box("steel",x,.38,z,.2,.76,.2);for(const s of [-1,1])K.box("steel",x,.46,z+s*.85,1.7,.07,.32);K.solid(x-.9,x+.9,z-1.05,z+1.05,0,.8);});
    {const [x,z]=P.weights;for(let i=0;i<3;i++){const a=x+i*2.6;K.box("dark",a,.45,z,.42,.12,1.5);for(const s of [-1,1])K.box("steel",a+s*.6,.6,z-.7,.07,1.2,.07);K.cyl("steel",a,1.16,z-.7,.028,.028,1.9,8,0,Math.PI/2);for(const s of [-1,1])K.cyl("dark",a+s*.8,1.16,z-.7,.24,.24,.12,14,0,Math.PI/2);K.solid(a-.9,a+.9,z-1,z+.8,0,1.2);}}
    {const [x,z]=P.phones;for(let i=0;i<4;i++){K.box("steel",x,1.35,z+i*1.3,.5,1.1,.7);K.box("blue",x-.26,1.4,z+i*1.3,.03,.6,.4);}K.box("steel",x+.1,.45,z+1.95,.2,.9,5);K.solid(x-.2,x+.4,z-.5,z+4.5,0,2);}
    for(const s of [-1,1]){K.box("yellow",0,.04,s*(P.d-5),P.w*2-10,.012,.16);K.box("yellow",s*(P.w-5),.04,0,.16,.012,P.d*2-10);}
    F.finishPaint(K,M,{lamp:false});
    if(C.markCollidersDirty)C.markCollidersDirty();F.farOff?.(X,Z,1500,[J.wall,J.gate,J.rubble]);
    // ---- the men in the yard, and who watches them
    if(C.cityStaffPost){
      const day=()=>{const h=C.cityHour?C.cityHour():12;return h>8&&h<18.5&&!J.hole;};if(C.cityStaffVenue)C.cityStaffVenue("prison"+town.id,{stations:15,note:"the yard at "+town.name});
      const post=(id,x,z,face,job,outfit,o)=>C.cityStaffPost({venue:"prison"+town.id,id:"prison"+town.id+":"+id,x:X+x,z:Z+z,face,near:130,far:230,job,archetype:"laborer",alive:o&&o.always?null:o&&o.on?()=>day()&&o.on():day,after:o&&o.after||null,release:(b,why)=>!!J.hole&&why==="gone",opts:Object.assign({wealth:.05,aggr:.5,outfit},o&&o.opts)});
      // (the guards first: a yard is not let out before somebody is on the wall)
      [[56,-4,-1.57],[56,30,-2.2],[4,-42,.2],[70,-4.6,1.57]].forEach(([x,z,f],i)=>J.guards.push(post("g"+i,x,z,f,"prison officer","corrections",{always:true,opts:{armed:true,weapon:i===3?"Pistol":"Shotgun",wealth:.35,aggr:.3}})));
      [[18,-16,.6],[24,-14,-.4],[26,-24,1.4],[20,-28,2.4],[9.6,15.7,3.1],[11,12.4,0],[19.4,15.8,3.1],[28,12.3,.1],[38.6,22,3.1],[43,22.2,3.0],[50.6,-18.6,1.57]].forEach(([x,z,f],i)=>{const w=F.yardMan&&F.yardMan(i);J.men.push(post("m"+i,x,z,f,"prisoner","inmate",w?{opts:w.opts,on:w.on,after:w.after}:null));});     // (one of them has a name: north_road.js)
    }
  };
  /* One searchlight: it stands on a place for two seconds and wanders to the next in five; when there is a hole in
     the wall all four go to it. What one sees is the bright round on the ground; the shaft only when it comes one's way. */
  F.prisonAim=(q,t,hole)=>{if(hole)return[hole.x+Math.sin(t*1.3+q.k)*7,hole.z+Math.cos(t*1.1+q.k)*7];const u=(t+q.k)/7,i=Math.floor(u),f=Math.max(0,Math.min(1,(u-i)*1.4-.4)),k=f*f*(3-2*f),a=q.way[i%4],b=q.way[(i+1)%4];return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];};
  F.prisonLight=(J,q,e,st)=>{
    const [tx,tz]=F.prisonAim(q,J.t,J.hole),dx=tx-q.x,dz=tz-q.z,l=Math.hypot(dx,dz)||1,yaw=Math.atan2(dx,dz),pitch=Math.atan2(12.8,l);q.b.rotation.set(pitch,yaw,0);const D=Math.hypot(l,12.8),ex=e.x-q.x,ey=(e.y||0)-12.9,ez=e.z-q.z,L=Math.hypot(ex,ey,ez)||1,c=(dx*ex-12.8*ey+dz*ez)/(D*L);
    F.shaftTurn(q.arm,yaw,pitch,ex,ey,ez);q.arm.material.color.setScalar(st*(.10+.6*Math.pow(Math.max(0,c),6)));const r=.5+D*.075;q.pool.position.set(tx,.09,tz);q.pool.rotation.y=yaw;q.pool.scale.set(r,1,r*D/12.8*.62);q.pool.material.color.setScalar(st*.85*Math.min(1,34/D));
  };
  // ---- a length of it goes
  F.prisonBreach=(J,i,by)=>{
    const s=J.S[i];if(!s||!s.up)return false;s.up=false;(s.gate?J.gate:J.wall).setMatrixAt(s.k,ZERO);(s.gate?J.gate:J.wall).instanceMatrix.needsUpdate=true;J.rubble.setMatrixAt(J.down%16,m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(J.x+s.x,0,J.z+s.z));J.rubble.count=Math.min(16,++J.down);J.rubble.instanceMatrix.needsUpdate=true;
    if(C.colliderRemove)C.colliderRemove(s.col);else{const k=C.colliders.indexOf(s.col);if(k>=0)C.colliders.splice(k,1);if(C.markCollidersDirty)C.markCollidersDirty();}
    if(!J.hole){
      const nx=s.ax?0:Math.sign(s.x),nz=s.ax?Math.sign(s.z):0;J.hole={x:J.x+s.x,z:J.z+s.z,nx,nz,t:0};J.run=J.men.filter(p=>p&&p.ped&&!p.ped.dead&&!(p.ped.ko>0)).map((p,k)=>({b:p.ped,leg:0,wait:.4+k*.45}));
      if(by&&C.cityCrime){try{C.cityCrime(900,{x:J.x+s.x,z:J.z+s.z,type:"bombing",instant:true});}catch(e){}}if(C.cityAlarm){try{C.cityAlarm(J.x,J.z,140,1);}catch(e){}}
      if(J.run.length&&C.city&&C.city.note)C.city.note("The wall is down at Red Bluff. The yard is running.",4);
    }
    return true;
  };
  function mend(J){
    for(const s of J.S){if(s.up)continue;s.up=true;(s.gate?J.gate:J.wall).setMatrixAt(s.k,m4.makeRotationY(s.ax?0:Math.PI/2).setPosition(J.x+s.x,0,J.z+s.z));if(C.colliderAdd)C.colliderAdd(s.col);else C.colliders.push(s.col);}
    J.wall.instanceMatrix.needsUpdate=J.gate.instanceMatrix.needsUpdate=true;J.rubble.count=0;J.down=0;J.away=0;J.hole=null;J.run=null;if(C.markCollidersDirty)C.markCollidersDirty();
  }
  const E=()=>C.cityErrand;let hooked=false;
  function hook(){if(hooked||typeof C.cityExplosion!=="function")return;hooked=true;const was=C.cityExplosion,now=function(x,z,o){const r=was.apply(this,arguments);try{const q=o||{},reach=Math.min(9,(q.radius||6)*(q.power||1)*.42+1.2);for(const J of JAILS)if(J.A===C.city?.arena&&Math.abs(x-J.x)<PLAN.w+14&&Math.abs(z-J.z)<PLAN.d+14&&!((q.y||0)>9))J.S.forEach((s,i)=>{if(!s.up)return;const d=Math.hypot(Math.max(0,Math.abs(x-J.x-s.x)-(s.ax?2:.4)),Math.max(0,Math.abs(z-J.z-s.z)-(s.ax?.4:2)));if(d<reach)F.prisonBreach(J,i,!!q.byPlayer);});}catch(e){console.error("[prison]",e);}return r;};Object.assign(now,was);C.cityExplosion=now;}
  C.onUpdate&&C.onUpdate(41.93,dt=>{
    if(g.mode!=="city"||!JAILS.length)return;hook();const p=C.player&&C.player.pos;if(!p)return;const n=C.nightAmount||0;
    for(const J of JAILS){
      if(J.A!==C.city?.arena)continue;const d=Math.abs(p.x-J.x)+Math.abs(p.z-J.z);
      // (ten minutes with nobody looking and the wall is made good)
      if(J.down&&d>700){if((J.away=(J.away||0)+dt)>600)mend(J);}else J.away=0;
      if(d>1400)continue;J.t+=dt;
      const on=n>.15,e=C.camera&&C.camera.position||p,st=Math.min(1,(n-.15)/.35);for(const q of J.beams){if(q.b.visible!==on)q.b.visible=q.pool.visible=on;if(on)F.prisonLight(J,q,e,st);}
      if(J.run&&E())for(let i=J.run.length-1;i>=0;i--){
        const r=J.run[i],b=r.b;if(!b||b.dead||b.ko>0||!b.pos){J.run.splice(i,1);continue;}if((r.wait-=dt)>0)continue;const h=J.hole,to=r.leg===0?{x:h.x-h.nx*4,z:h.z-h.nz*4}:r.leg===1?{x:h.x+h.nx*7+(i%3-1)*1.5,z:h.z+h.nz*7+(i%3-1)*1.5}:{x:h.x+h.nx*120+(i%5-2)*34,z:h.z+h.nz*120+(i%4-1.5)*34};
        b.staffPost=null;b.surrender=false;if(r.leg===1)E().through(b,to,4.6);else E().go(b,to.x,to.z,true);r.t=(r.t||0)+dt;
        if(Math.hypot(b.pos.x-to.x,b.pos.z-to.z)<(r.leg===2?9:2.2)||r.t>(r.leg===2?40:14)){r.t=0;if(++r.leg>2){b.npcWanted=2;E().free(b);b.state="flee";J.run.splice(i,1);}}
      }
    }
  });
})(window.CBZ);
