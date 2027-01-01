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
  const inst=(A,part,o,n,name)=>{const m=new THREE.InstancedMesh(C.propModel(part,o),C.propMaterial(),n);m.name=name;m.castShadow=m.receiveShadow=true;m.userData.dynamic=true;A.root.add(m);return m;};
  F.oilField=(A,town,at,jacks,PARKED)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint||!C.propModel)return;
    const X=town.x+at.x,Z=town.z+at.z,L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),P=PLAN;
    const M={steel:L.paint(0x5d6266),dark:L.paint(0x26282b),rust:L.paint(0x6e4028),yellow:L.paint(0xa8801f),white:L.paint(0xbdbab0),red:L.paint(0x8f2f26),conc:L.paint(0x6f6b64),wood:L.paint(0x5a4a38),lamp:L.glow(0xffe0a8,1),beacon:L.glow(0xff2a1c,1),chain:F.chain()};
    // ---- the flare: a stack held by three wires, its tip burnt black
    K.prop("flareStack",{h:P.stack},0,0,0);K.solid(-1.55,1.55,-1.55,1.55,0,.55);K.solid(-.8,.8,-.8,1.3,0,P.stack);
    for(let i=0;i<3;i++){const a=.5+i*Math.PI*2/3,x=Math.cos(a)*17,z=Math.sin(a)*17;K.rod("dark",Math.cos(a)*.5,20,Math.sin(a)*.5,x,.6,z,.025,4);K.box("conc",x,.25,z,1.1,.6,1.1,-a);K.solid(x-.6,x+.6,z-.6,z+.6,0,.55);}
    // ---- the tanks: the floor and the bund round them here, the tanks themselves in one draw
    const T=P.tanks,xs=T.map(t=>t[0]),zs=T.map(t=>t[1]),bx0=Math.min(...xs)-9,bx1=Math.max(...xs)+9,bz0=Math.min(...zs)-9,bz1=Math.max(...zs)+9;
    for(const [x0,x1,z0,z1] of [[bx0,bx1,bz0-.2,bz0+.2],[bx0,bx1,bz1-.2,bz1+.2],[bx0-.2,bx0+.2,bz0,bz1],[bx1-.2,bx1+.2,bz0,bz1]]){K.box("conc",(x0+x1)/2,.5,(z0+z1)/2,x1-x0,1,z1-z0);K.solid(x0,x1,z0,z1,0,1);}
    const live=inst(A,"oilTank",{r:P.tankR,h:P.tankH},T.length,"oil tanks"),dead=inst(A,"oilTankBurnt",{r:P.tankR},T.length,"burnt tanks"),list=C.fuelTanks||(C.fuelTanks=[]);
    for(let i=list.length-1;i>=0;i--)if(list[i].A&&list[i].A!==A)list.splice(i,1);                       // (a world that is gone)
    T.forEach(([x,z],i)=>{
      live.setMatrixAt(i,m4.makeTranslation(X+x,0,Z+z));K.round(x,z,P.tankR+.12,.24);dead.setMatrixAt(i,GONE);const r=P.tankR*.72;K.solid(x-P.tankR*.94,x+P.tankR*.94,z-r*.5,z+r*.5,0,P.tankH);K.solid(x-r*.5,x+r*.5,z-P.tankR*.94,z+P.tankR*.94,0,P.tankH);K.solid(x-r,x+r,z-r,z+r,0,P.tankH);
      list.push({A,x:X+x,y:0,z:Z+z,r:P.tankR,h:P.tankH,hp:150,scale:1.3,leak:true,kind:"tank",blow(){live.setMatrixAt(i,GONE);dead.setMatrixAt(i,m4.makeRotationY(i*2.1).setPosition(X+x,0,Z+z));live.instanceMatrix.needsUpdate=dead.instanceMatrix.needsUpdate=true;}});
      // a pipe from every tank to the rack line
      const pz=z+P.tankR+1.6;K.cyl("steel",(x-39)/2,.55,pz,.16,.16,Math.abs(x+39)+.3,10,0,Math.PI/2);K.prop("pipeValve",{r:.16},(x-39)/2,.55,pz);K.box("conc",(x-39)/2+(x<-39?-1.5:1.5),.19,pz,.4,.38,.7);
    });
    live.computeBoundingSphere();dead.frustumCulled=false;
    for(const o of [-.45,0,.45]){K.cyl(o?"rust":"steel",-39+o,.55,(P.rack[1]+7+31)/2,.14,.14,24-P.rack[1],10,Math.PI/2);}for(let z=P.rack[1]+10;z<30;z+=5){K.box("conc",-39,.19,z,1.5,.38,.35);K.box("steel",-39,.39,z,1.4,.05,.12);}
    // ---- the loading rack: a roof on posts, a walkway over the trucks, two arms
    { const [x,z]=P.rack;K.prop("loadingRack",null,x,0,z);for(const a of [-1,1])for(const b of [-1,1])K.solid(x+a*9.4-.3,x+a*9.4+.3,z+b*5-.3,z+b*5+.3,0,6);K.solid(x-1.15,x+1.15,z-1.35,z-.65,0,1.6);K.plat(x-.6,x+.6,z-5.1,z+5.1,4.15);
      for(let i=0;i<8;i++)K.plat(x-.5,x+.5,z+5.1+i*.4,z+5.5+i*.4,4.12*(8-i)/9);for(const s of [-1,1]){K.box("lamp",x+s*5,5.62,z,3,.06,.3);K.box("steel",x+s*5,5.7,z,3.1,.1,.4);for(const e of [-1.2,1.2])K.box("steel",x+s*5+e,5.93,z,.05,.42,.05);F.lightAt?.(A,X+x+s*5,5.6,Z+z,0);}
      if(PARKED)for(const [tx,tz,ry] of P.trucks)PARKED.push({x:X+tx,z:Z+tz,face:ry,model:"Fuel Tanker",A,car:null,spawn:()=>C.spawnFuelTanker&&C.spawnFuelTanker(X+tx,Z+tz,ry,{})}); }
    // ---- three columns with their pipes, a control hut
    for(const [x,z,r,h] of P.columns){K.prop("column",{r,h},x,0,z);K.solid(x-r,x+r,z-r,z+r,0,h);K.solid(x-.45,x+.45,z+r,z+r+.45,0,3);K.box("lamp",x,h+1.6,z+r*.4,.3,.14,.2);}
    K.cyl("steel",11,3.4,-12,.17,.17,18,10,0,Math.PI/2);K.cyl("rust",11,3.44,-11.4,.14,.14,18,10,0,Math.PI/2);K.prop("pipeValve",{r:.17},6,3.4,-12);for(const x of [3,8,13]){for(const s of [-.8,.8]){K.box("steel",x,1.6,-11.7+s,.16,3.2,.16);K.box("conc",x,.12,-11.7+s,.45,.24,.45);}K.box("steel",x,3.14,-11.7,.16,.16,1.9);K.solid(x-.1,x+.1,-12.6,-10.8,0,3.2);}K.cyl("steel",2,1.8,-6,.17,.17,12,10,Math.PI/2);K.cyl("steel",2,2.6,-12,.17,.17,1.7,10);for(const z of [-10,-6,-1]){K.box("steel",2,.85,z,.14,1.6,.14);K.box("conc",2,.1,z,.4,.2,.4);}F.hut(K,{x:30,z:2,w:6,d:4,h:2.8,face:"z+",at:-1.6,dw:1,dh:2.1,wall:"white",leaf:"wood",iron:"dark",floor:"dark",windows:[["front",1.2,1.8,1.4,2.2]]});K.box("dark",30,2.9,2,6.5,.15,4.5);F.lightAt?.(A,X+28.4,3,Z+5,0);
    // ---- the derrick: four legs leaning in, braced, a crown, a red light
    { const [x,z]=P.derrick,H=33;K.prop("derrick",{h:H},x,0,z);K.solid(x-5.5,x+5.5,z-5.5,z+5.5,0,1.38);K.box("beacon",x,H+1.35,z,.3,.34,.3);K.solid(x-8.5,x-5.2,z-4.5,z+6.5,0,.7);F.lightAt?.(A,X+x,5,Z+z+6,0);F.lightAt?.(A,X+x-6,5,Z+z-6,0); }
    // ---- the fence, its gate in the north
    { const R=P.r-4,n=(x0,z0,x1,z1)=>F.wireFence(K,"steel",x0,z0,x1,z1,2.2);
      n(-R,-R,-9,-R);n(3,-R,R,-R);n(-R,R,R,R);n(-R,-R,-R,R);n(R,-R,R,R);K.box("yellow",-3,2.5,-R,12.4,.16,.16);for(const x of [-9,3]){K.box("yellow",x,1.3,-R,.3,2.6,.3);K.solid(x-.16,x+.16,-R-.16,-R+.16,0,2.6);}K.box("white",-13,1.45,-R-.1,3.5,.9,.05);F.board?.(A,"DANGER  NO NAKED FLAMES",3.4,.8,X-13,1.45,Z-R-.14,Math.PI,"#c9c4b4","#8f2417"); }
    const stands=F.finishPaint(K,M,{lamp:false,beacon:false,chain:false});
    // ---- the pumps: a frame that stands, a beam that nods, weights that turn
    const J=P.jacks.map(([x,z,r])=>[X+x,Z+z,r]).concat((jacks||[]).map(([x,z,r])=>[town.x+x,town.z+z,r])),N=J.length;
    const base=inst(A,"jackBase",null,N,"pump frames"),beam=inst(A,"jackBeam",null,N,"pump beams"),crank=inst(A,"jackCrank",null,N,"pump weights"),arms=inst(A,"jackPitman",null,N,"pump arms"),rod=inst(A,"jackRod",null,N,"pump rods");
    J.forEach(([x,z,r],i)=>{base.setMatrixAt(i,m4.makeRotationY(r).setPosition(x,0,z));K.plat(x-X-1.2,x-X+1.2,z-Z-3.8,z-Z+3.8,.3,r);K.solid(x-X-1.5,x-X+1.5,z-Z-1.5,z-Z+1.5,0,4);
      list.push({A,x,y:0,z,r:1.7,h:5.2,hp:70,scale:.62,leak:true,kind:"jack",blow(){W.off[i]=1;W.tip[i]=.55+.3*Math.sin(i*2.1);}}); });
    // ---- the fire at the top of the stack
    // (one fire from the ladder to the highway, the drawn flame every other fire out here is: it was three cones
    //  that turned into a cloud of real fire at 260 m. No haze on it, and it is out before the haze has its stack:
    //  it burned in the white with nothing under it, and from the air with the stack put away)
    const fire=F.fireAt?F.fireAt(A,X,P.stack-.3,Z,7.4):null;
    if(fire){fire.name="flare";fire.material=fire.material.clone();fire.material.fog=false;fire.rotation.order="XZY";}      // (turned about itself first, then leaned by the wind)
    C.standsTogether?.(A.root,"oil field",[stands,fire]);
    const W={A,X,Z,J,N,base,beam,crank,arms,rod,fire,off:new Uint8Array(N),tip:new Float32Array(N),t:0,light:C.bigFlame?C.bigFlame({x:X,y:P.stack+2,z:Z,r:190,c:0xff8a3c}):null};FIELDS.push(W);nod(W);for(const q of [base,beam,crank,arms,rod])q.computeBoundingSphere();
  };
  // The shaft turns; the arm from its pin (.75 m out) to the beam's tail (3 m back) is 2.84 m long, and that decides how the beam stands.
  const ARM=2.84,PIN=.75,TAIL=3.0024;
  function nod(W){
    for(let i=0;i<W.N;i++){
      const [x,z,r]=W.J[i],off=W.off[i],a=off?0:W.t*1.15+i*1.7,py=1.75-PIN*Math.cos(a),pz=-2.5-PIN*Math.sin(a),dy=py-4.55,d2=dy*dy+pz*pz;
      const k=off?W.tip[i]:Math.atan2(dy,-pz)+Math.acos((TAIL*TAIL+d2-ARM*ARM)/(2*TAIL*Math.sqrt(d2)))+.04,sr=Math.sin(r),cr=Math.cos(r),lay=(im,y,o,t)=>{q4.setFromAxisAngle(AY,r);if(t)q4.multiply(q5.setFromAxisAngle(AX,t));im.setMatrixAt(i,m4.compose(v3.set(x+o*sr,y,z+o*cr),q4,s3));};
      lay(W.beam,off?3.5:4.55,0,k);lay(W.crank,1.75,-2.5,a);if(off){W.arms.setMatrixAt(i,GONE);W.rod.setMatrixAt(i,GONE);continue;}
      const ty=4.55-.12*Math.cos(k)+3*Math.sin(k),tz=-.12*Math.sin(k)-3*Math.cos(k);lay(W.arms,py,pz,Math.atan2(tz-pz,ty-py));lay(W.rod,4.55-3.385*k,3.385,0);
    }
    for(const q of [W.beam,W.crank,W.arms,W.rod])q.instanceMatrix.needsUpdate=true;
  }
  C.onUpdate&&C.onUpdate(41.97,dt=>{
    if(C.game.mode!=="city")return;const p=C.player&&C.player.pos;if(!p)return;
    for(const W of FIELDS){
      if(C.city?.arena!==W.A)continue;const d=Math.abs(p.x-W.X)+Math.abs(p.z-W.Z);if(W.fire){const k=C.standsGlow?C.standsGlow(W.X,W.Z):1;W.fire.visible=k>.01;W.fire.material.opacity=k;}if(d>2600)continue;
      W.t+=dt;const f=.86+.1*Math.sin(W.t*2.3)+.07*Math.sin(W.t*5.9+1)+.05*Math.sin(W.t*11.7);if(W.light)W.light.k=Math.min(1,f);
      const wind=C.windNow?C.windNow():null,lx=wind&&isFinite(wind.x)?wind.x*.05:.12,lz=wind&&isFinite(wind.z)?wind.z*.05:.05;
      if(W.fire){W.fire.rotation.x=lz;W.fire.rotation.z=-lx;}
      if(d<620||(W.skip=(W.skip|0)+1)%5===0&&d<1400)nod(W);
    }
  });
})(window.CBZ);
