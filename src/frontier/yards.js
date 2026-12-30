/* A crew's yard in a Frontier town: somebody lives here, and it is not you.

   The crew houses (places.js F.crewHouses) were an empty brick shed on a lawn
   with one man standing about on the grass. This is the front of it: a fence of
   roofing iron and boards with the gate standing open, a fire in an oil drum
   with crates drawn up to it, a sofa against the wall, windows boarded over with
   the crew's letters on the boards (city/turftags.js), tyres, an engine on a
   chain, rubbish, two cars and a dog. The crew hangs about in it: `hang` is where
   (city/gangs.js spawnGangMember stands the first men of a house there).

     F.crewYard(A, c, lot)       c: a crew lot (world.js F.crewSites). Plans it now.
     lot.building.raiseYard()    stands it (called with the shell, places.js)     */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const YARDS=F.yards=[], H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  let FLAT=null,IRON=null;
  F.crewYard=(A,c,lot)=>{
    const half=c.nz?7:6.5,dp=c.nz?6.5:7,ry=Math.atan2(c.nx,c.nz),ox=c.x+c.nx*dp,oz=c.z+c.nz*dp,co=Math.round(Math.cos(ry)),si=Math.round(Math.sin(ry));
    const W=(x,z)=>({x:ox+x*co+z*si,z:oz-x*si+z*co}),m=H(c.x,c.z,0x9a1)<.5?1:-1;      // m: which hand the fire is on
    const at=(x,z,fx,fz,sit)=>{const p=W(m*x,z),q=W(m*fx,fz);return{x:p.x,z:p.z,face:Math.atan2(q.x-p.x,q.z-p.z),sit:!!sit,seat:null,who:null};};
    const barrel=[-6.4,5.2],b=lot.building;
    b.hang=[at(-7.5,5.7,...barrel),at(-5.0,.78,-5.0,6,1),at(-5.6,6.3,...barrel),at(3.6,8.3,3.6,20),at(-4.1,.78,-4.1,6,1),at(4.3,3.6,0,3)];
    b.tagSpot=Object.assign(W(-m*4.3,.145),{y:1.75,w:1.9,h:1.2,ox:c.nx,oz:c.nz});
    b.ownBoards=c.nz<0?0:c.nz>0?1:c.nx<0?2:3;      // (the face whose ground floor windows this yard boards over: the house nails none of its own there, city/fitout_gang.js boardUp)
    const Y={x:W(0,4).x,z:W(0,4).z,lot,A,cars:[at(6.4,5.4,6.1,20),at(9.6,1.2,9.6,20)],fire:null,glow:null,t:0};
    YARDS.push(Y);
    const dog=W(m*2.6,2.4);
    (C.cityDogSpawnRequests||(C.cityDogSpawnRequests=[])).push({x:dog.x,z:dog.z,breed:H(c.x,c.z,0x9a2)<.35?"mastiff":"pit",role:"guard",homeRadius:7,soft:false});
    // (what is put down in it is made before it stands, a thing a step: a dozen models, their corners shaded, were a tenth of a second in one)
    b.yardSteps=function*(){for(const q of STUFF){C.propModel?.(q[0],q[1]);yield;}};
    b.raiseYard=()=>{
      const K=C.outskirts;if(!K||!K.Frame||!K.mats)return;
      const L=K.mats(),R=new K.Frame(A.root,ox,0,oz,ry),X=x=>m*x,box=(k,x,y,z,w,h,d,a,b2,e)=>R.box(k,X(x),y,z,w,h,d,a?m*a:0,b2||0,e?m*e:0),cyl=(k,x,y,z,r,h,seg,rx,rz,r2)=>R.cyl(k,X(x),y,z,r2==null?r:r2,r,h,seg||12,rx||0,rz||0);
      const solid=(x0,x1,z0,z1,h,y0)=>R.solid(Math.min(X(x0),X(x1)),Math.max(X(x0),X(x1)),z0,z1,y0||0,h);
      const plain={},mod=(name,o,x,y,z,a,rx)=>{const q=C.propModel&&C.propModel(name,o);if(!q)return;const g=q.clone();if(rx)g.rotateX(rx);g.rotateY(m*(a||0));g.translate(X(x),y,z);(plain.flat||(plain.flat=[])).push(g);};
      let n=0;const r=()=>H(c.x+(++n)*3.7,c.z-n*1.9,0x9a3);
      // ---- the fence: sheets and boards of whatever there was, the gate gone
      const run=(x0,z0,x1,z1)=>{
        const len=Math.hypot(x1-x0,z1-z0),k=Math.max(1,Math.round(len/1.15)),dx=(x1-x0)/k,dz=(z1-z0)/k,a=dx?0:Math.PI/2;
        for(let i=0;i<k;i++){
          const u=x0+dx*(i+.5),v=z0+dz*(i+.5),h=1.75+r()*.5,q=r(),lean=(r()-.5)*.07;
          if(q<.07)continue;                                                        // (a gap you can get a dog through)
          if(q<.68)box(q<.4?"tin":"tinB",u,h/2,v,len/k-.01,h,.035,a,lean,0);                      // (they lean each their own way: lapped, they ran through one another)
          else for(let j=0;j<5;j++)box(j%2?"plank":"plankB",u+(dx?(j-2)*.213:0),(h-.15*r())/2,v+(dz?(j-2)*.213:0),.19,h-.15*r(),.03,a,lean,(r()-.5)*.05);
          if(i%2===0)box("timber",u-dx/2-(dx?0:Math.sign(x0)*.11),1,v-dz/2-(dx?.11:0),.1,2.1,.1);      // (behind the leaning sheets, not half through them)
        }
        solid(Math.min(x0,x1)-.06,Math.max(x0,x1)+.06,Math.min(z0,z1)-.06,Math.max(z0,z1)+.06,1.8);
      };
      const E=11.2,D=9.2;
      run(-E,-2.5,-E,D-.04);run(E,-2.5,E,D-.04);run(-E,D,-3.6,D);run(3.9,D,E,D);
      for(const s of [-1,1]){box("timber",s*(s<0?3.6:3.9),1.25,D,.16,2.5,.16);solid(s*(s<0?3.6:3.9)-.1,s*(s<0?3.6:3.9)+.1,D-.1,D+.1,2.5);}
      box("tin",5.0,.95,D-.75,2.5,1.9,.04,.72);                                       // the gate, off its hinges against the fence
      // ---- one window boarded with ply (the crew's letters go on it), planks across the other
      const wx=half*.62;
      box("ply",-wx,1.72,.095,4.7,2.1,.03);box("plyB",-wx+1.7,1.2,.12,1.1,.9,.02,0,0,.05);
      for(let j=0;j<5;j++)box(j%2?"plank":"plankB",wx+(r()-.5)*.3,.95+j*.42,.135,4.5,.21,.06,0,0,(r()-.5)*.09);
      // ---- a roof of iron over the door on two posts
      box("tin",0,2.92,1.05,3.6,.04,2.3,0,.1);for(const s of [-1,1]){box("timber",s*1.6,1.4,2.05,.11,2.8,.11);solid(s*1.6-.07,s*1.6+.07,1.98,2.12,2.8);}
      box("bulb",0,2.62,1.2,.09,.13,.09);box("dark",0,2.75,1.2,.07,.14,.07);
      // ---- the fire: an oil drum, holes punched in it, crates and a bucket to sit on
      const [bx,bz]=barrel;
      mod("firedrum",null,bx,0,bz);cyl("ember",bx,.75,bz,.25,.03,12);for(let j=0;j<10;j++){const q=j*Math.PI/5;R.box("ember",X(bx)+Math.sin(q)*.282,.15+(j%2)*.05,bz+Math.cos(q)*.282,.034,.034,.034);}
      solid(bx-.3,bx+.3,bz-.3,bz+.3,.95);
      const crate=(x,z,a)=>{mod("crate",{w:.52,h:.45,d:.44,n:Math.round(Math.abs(x))%3},x,0,z,a);solid(x-.26,x+.26,z-.23,z+.23,.45);};
      crate(-8.4,4.4,.9);crate(-6.9,7.2,.3);mod("drum",{hex:0xb9b4a4,rust:.8,n:4,open:1},-4.9,0,4.3);solid(-5.2,-4.6,4,4.6,.88);
      mod("empties",{n:1},-8.1,0,5.6);mod("empties",{n:3},-5.5,0,6.3);mod("empties",{n:5},-3.7,0,2);
      // ---- the sofa under the boarded window, a table of crates in front
      mod("oldSofa",{hex:0x5d5244},-4.55,0,.6);
      solid(-5.7,-3.4,.12,1.05,.44);solid(-5.7,-3.4,.1,.38,.95);crate(-4.6,1.85,0);
      mod("empties",{n:8},-4.6,.45,1.85);
      // ---- tyres, an engine on a chain, a drum on its side, bags
      mod("tyres",null,8.7,0,7.5);solid(8.3,9.9,7.1,8.6,.62);mod("fewTyres",null,10,0,6.4,1);solid(9.6,10.6,6,6.8,.4);
      mod("engineHoist",null,4.6,0,1.35);solid(4.2,5,1,1.7,1.4,.7);for(const s of [-1,1])solid(4.6+s*.95-.08,4.6+s*.95+.08,.7,2,1);
      box("oil",4.6,.012,1.4,.9,.006,.8);box("oil",6.6,.012,5.6,1.3,.006,1.0);
      mod("drum",{hex:0x6a4a35,rust:.9,n:2},10.1,.3,4.16,0,Math.PI/2);solid(9.8,10.4,4.1,5.1,.6);
      mod("binBags",{n:1},-10.1,0,.45);mod("binBags",{n:4},2.35,0,.4,.5);
      // ---- bare earth where they walk, and a line of bulbs from the roof to the gate
      const P0=[[-1.6,2.75,2.1],[-4,2.45,4.4],[-5.6,2.5,6.6],[-3.6,2.5,D]];for(let j=0;j+1<P0.length;j++){const a=P0[j],b2=P0[j+1];R.rod("dark",X(a[0]),a[1],a[2],X(b2[0]),b2[1],b2[2],.008,4);for(const t of [.25,.75])box("bulb",a[0]+(b2[0]-a[0])*t,a[1]+(b2[1]-a[1])*t-.07,a[2]+(b2[2]-a[2])*t,.07,.1,.07);}
      // (twenty-five materials were twenty-five draws a yard, seen from six hundred metres. What is one plain colour is one mesh, the colour in its corners)
      const kinds={tin:L.corr(0x8a7a6a),tinB:L.corr(0x6f7a78),plank:L.paint(0x5b5347),plankB:L.paint(0x494237),timber:L.paint(0x3c352d),ply:L.paint(0x87795f),plyB:L.paint(0x6f634e),   /* (weathered, flat: the kit's grain ran down a 20 cm board as tiger stripes) */
        ember:L.glow(0xff6a1c,1,true),bulb:L.glow(0xffd890,.9),dark:L.paint(0x1a1a1b),oil:L.decal(0x17140f,-1,-2)};
      for(const k in R.bk){const q=kinds[k],iron=k==="tin"||k==="tinB",into=iron?"iron2":"flat";if(!q||q.map&&!iron||q.transparent||q.polygonOffset||q.emissive&&q.emissive.getHex())continue;
        for(const g of R.bk[k]){const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++)q.color.toArray(a,i*3);g.setAttribute("color",new THREE.BufferAttribute(a,3));(plain[into]||(plain[into]=[])).push(g);}
        delete R.bk[k];}
      if(plain.flat){R.bk.flat=plain.flat;kinds.flat=FLAT||(FLAT=new THREE.MeshLambertMaterial({vertexColors:true,name:"frontier-yard"}));}
      if(plain.iron2){R.bk.iron2=plain.iron2;if(!IRON){IRON=L.corr(0x8a7a6a).clone();IRON.color.set(0xffffff);IRON.vertexColors=true;IRON.name="frontier-yard-iron";}kinds.iron2=IRON;}      // (the two tints of sheet iron share their waves)
      const made=R.finish(kinds,{bulb:false,oil:false});
      // (a bulb, an ember, a spot of oil: nothing past a hundred and seventy metres)
      Y.small=made&&made.children?made.children.filter(q=>/^(bulb|ember|oil)$/.test(q.name)):[];for(const q of Y.small){q.userData.dynamic=true;q.visible=false;}
      // the flames: three tongues, moved by the tick below
      const f=new THREE.Group(),fp=W(X(bx),bz);f.position.set(fp.x,.84,fp.z);
      for(const [k,w,h,col] of [[0,.2,.62,0xff7a1e],[1,.15,.46,0xffa83a],[2,.09,.3,0xffe08a]]){const g=new THREE.ConeGeometry(w,h,7,1,true);g.translate(0,h/2,0);const q=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.82,depthWrite:false,side:THREE.DoubleSide}));q.position.set((k-1)*.05,0,(k%2)*.05);q.frustumCulled=true;f.add(q);}
      f.name="crew fire";f.userData.dynamic=true;A.root.add(f);Y.fire=f;f.visible=false;
      for(const q of b.hang)if(q.sit&&C.propRegisterSeat)q.seat=C.propRegisterSeat(q.x,0,q.z,q.face,"sofa",null,{cushion:.5,floorBelow:0});
    };
  };
  const CRATE=n=>["crate",{w:.52,h:.45,d:.44,n}],STUFF=[["firedrum",null],CRATE(2),CRATE(1),["drum",{hex:0xb9b4a4,rust:.8,n:4,open:1}],["empties",{n:1}],["empties",{n:3}],["empties",{n:5}],["empties",{n:8}],["oldSofa",{hex:0x5d5244}],
    ["tyres",null],["fewTyres",null],["engineHoist",null],["drum",{hex:0x6a4a35,rust:.9,n:2}],["binBags",{n:1}],["binBags",{n:4}]];
  let slow=0,clock=0;
  C.onUpdate&&C.onUpdate(41.7,dt=>{
    if(!YARDS.length||C.game.mode!=="city")return;
    const p=C.player&&C.player.pos;if(!p)return;
    clock+=dt;const tick=(slow-=dt)<=0;if(tick)slow=1.5;
    for(const Y of YARDS){
      const d=Math.abs(p.x-Y.x)+Math.abs(p.z-Y.z);
      if(Y.fire&&Y.fire.visible!==d<170){Y.fire.visible=d<170;for(const q of Y.small||[])q.visible=d<170;}if(Y.fire&&d<120)Y.fire.children.forEach((q,k)=>{const s=1+.22*Math.sin(clock*(9+k*4.3)+k*2)+.13*Math.sin(clock*(23-k*5));q.scale.set(1.1-.12*s,s,1.1-.12*s);q.rotation.y=clock*(1.4+k);});
      if(!tick||C.city?.arena!==Y.A)continue;
      const far=(C.sight?C.sight().far:190)+80,wide=Math.hypot(p.x-Y.x,p.z-Y.z);
      if(wide<far&&Y.A.kerbParked!=null&&C.cityAddParkedCar)for(const q of Y.cars)if((!q.car||q.car.dead&&d>120)&&(!Y.up||!C.sightMayStand||C.sightMayStand(q.x,q.z,3))){const car=C.cityAddParkedCar(q.x,q.z,q.face,{modelName:["Bison Hauler","Bison Stampede","Bison Vista","Bison Rampart"][H(q.x,q.z,0x9a4)*4|0]});q.car=car||q.car||{};}
      if(wide<far)Y.up=true;if(d>190)continue;
      // the seats fill when the man whose seat it is stands about with nothing to do
      for(const q of Y.lot.building.hang||[]){const w=q.who;if(q.seat&&w&&!w.dead&&!w._propSeat&&!w.rage&&!(w.ko>0)&&!w.controlled&&!w._op&&!(w.alarmed>0)&&!w.inCar&&Math.hypot(w.pos.x-q.x,w.pos.z-q.z)<4)C.propSit?.(w,q.seat);}
    }
  });
})(window.CBZ);
