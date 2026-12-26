/* Vane Rock: the house the tide shuts off.

   West of Westhaven the land breaks off thirty metres into a bay, and in the bay lies a
   rock with a grey stone house on it. A causeway a hundred and fifty metres long leads
   over. The tide takes it at half past six in the evening and gives it back at half past
   five in the morning: that is why the butler, the cook and the gardener go home at six,
   and why whoever is still there at seven with a car stays the night. On the high end
   stands a light tower that has not burned for thirty-one years.

   Honora Vane, 81, lives there. (vane.js: her day, her night, what one can do to her.)

     F.vane              the plan: metres from the middle of the rock, x east, z south
     F.vaneShore(x,z)    metres inland on the rock, as world.js coast() counts them
     F.vaneReach(x,z)    how far outside its level ground a place is (world.js clearance)
     F.vaneRock(x,z)     the high end, under the tower
     F.vaneTide(hour)    0 dry .. 1 over the causeway
     F.westEstate(A)     builds it                                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const P=F.vane={
    x:-3704,z:318,name:"Vane Rock",
    size:[92,76],
    house:{x:13,z:-6,w:14.5,d:25,storeys:2},              // the long front to the east, to whoever comes
    glass:{x:16,z:31,w:15,d:7},                           // the glasshouse, inside the garden wall
    garden:[-4,14,37,46],                                 // x0,z0,x1,z1: walls against the wind
    boat:{x:30,z:-46,w:7.5,d:13},                         // the boathouse, in the lee, doors to the water
    pier:{end:-94,launch:-88,half:1.34},
    tower:{x:-50,z:4,r:4.1,h:34},                          // (tall enough to be seen over the cliff, from Westhaven)
    knoll:{x:-50,z:4,r:34,h:6.2},
    graves:[-27,-22],
    way:{z:0,x0:74,x1:226,half:2.7,top:.16,low:-1.15},    // the causeway: from the rock to the foot of the cliff
    road:[[182,-1014],[190,-930],[236,-760],[262,-560],[266,-400],[252,-250],[232,-130],[224,-58],[232,-20],[231,-4]]
  };
  const sm=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  F.vaneShore=(x,z)=>{const u=(x-P.x)/P.size[0],v=(z-P.z)/P.size[1];const far=(1-Math.hypot(u,v))*P.size[1];if(Math.abs(u)>1.3||Math.abs(v)>1.3)return far;return far+3.2*Math.sin(z/9+x/13)+2.1*Math.sin(x/5.3-z/7.1);};
  F.vaneReach=(x,z)=>{const u=Math.abs(x-P.x)-P.size[0]-6,v=Math.abs(z-P.z)-P.size[1]-6;return Math.max(u,v,-60);};
  F.vaneRock=(x,z)=>{const q=P.knoll,d=Math.hypot(x-P.x-q.x,z-P.z-q.z);if(d>q.r)return 0;return q.h*sm((q.r-d)/(q.r-7.5))*sm((F.vaneShore(x,z)-1)/6);};
  // half past six it goes under, half past five it is dry
  F.vaneTide=h=>h>=5.5&&h<18?0:h>=18&&h<18.75?sm((h-18)/.75):h>=4.75&&h<5.5?1-sm((h-4.75)/.75):1;
  // the road: on from where the highway used to end, along the edge, and down the face of the cliff
  const road=F.cutRoad?F.cutRoad({x:P.x,z:P.z,pts:P.road,grade:.095,box:[130,330,-1030,40]}):null;F.vaneRoad=road?road.line:()=>[];

  if(!window.THREE)return;
  const THREE=window.THREE,H=(x,z,q)=>C.hash01?C.hash01(x,z,q):.5;
  // a boulder: twenty faces, none of them where a ball would have it
  function rock3(x,z,w,h,i){const g=new THREE.IcosahedronGeometry(1,0),p=g.attributes.position;for(let k=0;k<p.count;k++){const a=p.getX(k),b=p.getY(k),c=p.getZ(k),e=.78+.44*H(Math.round(a*9)+i,Math.round(c*9)+Math.round(b*9)*.37,5);p.setXYZ(k,a*e*w,b*e*h,c*e*w*.8);}g.rotateY(i*1.7);g.translate(x,h*.12-.25,z);g.computeVertexNormals();return g;}
  // The island's launch uses the east side. Tie a personal boat to the
  // west side only by approaching it in person. An undelivered boat keeps
  // its town berth until the owner chooses this one at the helm.
  const SLIP="vane-house-west";
  F.homeSlip=(rec,car)=>{
    if(!rec||!(rec.loa>0&&rec.loa<=8&&rec.beam>0&&rec.beam<=2.7)||(!car&&rec.berthId!==SLIP))return null;
    const x=P.x+P.boat.x-P.pier.half-1.78,z=P.z+P.pier.launch;
    if(car&&(Math.abs(car.pos.x-x)>1.25||car.pos.x>x+.32||Math.abs(car.pos.z-z)>2.2||
        Math.abs(Math.sin(car.heading||0))>.22||Math.hypot(car.v||0,car.vx||0,car.vz||0)>1.5))return null;
    const lot=P.built?.shells?.house,registry=C.cityBerth;
    if(!lot||!registry||!C.cityOwnsLot?.(lot))return null;
    const slip=registry.byId(SLIP)||registry.register({id:SLIP,x,z,heading:Math.PI,loa:8,beam:2.7,kind:"private",label:"Vane House"});
    if(!slip||slip.claim&&slip.claim!==rec.key)return null;
    if(car&&(C.cityCars||[]).some(c=>c!==car&&!c.dead&&c.pos&&Math.abs(c.pos.x-x)<2.5&&Math.abs(c.pos.z-z)<6))return null;
    return slip;
  };
  F.westEstate=A=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint||!C.cityMakeBuilding)return;
    const X=P.x,Z=P.z,S=P.built={A,shells:{}},q=P.house;
    // ---- the house: grey stone, slate, two storeys (its rooms: P.rooms)
    {const b=C.cityMakeBuilding(A.root,X+q.x,Z+q.z,q.w,q.d,q.storeys,0x8f9190,3,{facade:"house",stairs:true,fh:3.5,backDoor:{lat:0,lat0:-3,lat1:3},dress:{style:"stone"}});
      if(b){const lot={cx:X+q.x,cz:Z+q.z,i:561,j:0,w:q.w+4,d:q.d+4,wealth:1,building:b,kind:"estate",outskirtsId:"vane-house",private:true,ownPlan:P.rooms||null};b.name="Vane House";b.side=3;b.door={x:lot.cx+(q.w/2-1.6),z:lot.cz,nx:1,nz:0};A.lots.push(lot);S.shells.house=lot;if(P.rooms&&C.cityHouse&&C.cityHouse.furnish)C.cityHouse.furnish(b,lot);}}
    // THE LAMP IN THE WINDOW over the front door. She has set it there every evening for thirty-one years: the one light in the house after half past nine
    {const b=S.shells.house&&S.shells.house.building,w=b&&(b.openings||[]).filter(o=>o.s===3&&o.k===1&&!o.door).sort((a,c)=>Math.abs(a.t0+a.t1)-Math.abs(c.t0+c.t1))[0];
      if(w&&F.wash){const x=X+q.x+q.w/2,z=Z+q.z+(w.t0+w.t1)/2,ww=w.t1-w.t0,h=w.y1-w.y0,c=[1,.70,.34];S.lampAt={x,y:w.y0,z};S.window=F.wash(A.root,"her lamp in the window",[{x:x+.1,y:w.y0+.05,z,w:ww*1.5,h:h*1.25,nx:1,nz:0,k:1.5,c},{x:x+.12,y:w.y0+.02,z,w:ww*.8,h:h*.7,nx:1,nz:0,k:1.6,c:[1,.86,.6]},{x:x+.14,y:w.y0-1.2,z,w:4.4,h:4.6,nx:1,nz:0,k:.22,c}],[{x:x+3.2,z,r:5.5,k:.16,c}],900);if(S.window)S.window.userData.off=()=>!!(F.vane.D&&F.vane.D.gone&&F.vane.D.gone.why!=="died");}}
    const L=O.mats(),K=new O.Frame(A.root,X,0,Z,0),box=(k,x,y,z,w,h,d,ry,rx,rz)=>K.box(k,x,y,z,w,h,d,ry,rx,rz);
    const M={stone:L.conc(0x868885),stoneB:L.conc(0x6d706e),stoneC:L.conc(0x9b9c96),slate:L.paint(0x3c4248),iron:L.paint(0x23272a),white:L.paint(0xc9cac4),glass:L.glass(),wood:L.paint(0x5b4a3a),plank:L.paint(0x7a6b58),tar:L.paint(0x24221f),green:L.paint(0x3f5a40),soil:L.paint(0x3f3226),lamp:L.glow(0xffe2ae,1.1),red:L.paint(0x7c2f28),rock:L.conc(0x5c5e5c),rockB:L.conc(0x4a4c4b),weed:L.paint(0x34402c)};
    // its roof behind the balustrade: slate, hipped, four stacks
    {const y=7.05,h=2.9,a=q.w/2-1.1,b=q.d/2-1.1,c=.5,d=b-a+.6,g=new THREE.BufferGeometry(),T=[],v=(x,yy,z)=>[q.x+x,y+yy,q.z+z],quad=(p0,p1,p2,p3)=>T.push(...p0,...p1,...p2,...p0,...p2,...p3);const A0=v(-a,0,-b),B0=v(a,0,-b),C0=v(a,0,b),D0=v(-a,0,b),A1=v(-c,h,-d),B1=v(c,h,-d),C1=v(c,h,d),D1=v(-c,h,d);quad(B0,A0,A1,B1);quad(C0,B0,B1,C1);quad(D0,C0,C1,D1);quad(A0,D0,D1,A1);quad(A1,D1,C1,B1);g.setAttribute("position",new THREE.Float32BufferAttribute(T,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(new Array(T.length/3*2).fill(0),2));g.computeVertexNormals();K.put("slate",g);
      for(const [u,w] of [[-3.4,-7.4],[3.4,-7.4],[-3.4,7.4],[3.4,7.4]]){box("stoneB",q.x+u,y+1.9,q.z+w,.95,3.6,2.1);box("stoneC",q.x+u,y+3.76,q.z+w,1.15,.18,2.3);for(const e of [-.6,0,.6])K.cyl("red",q.x+u,y+4.1,q.z+w+e,.13,.16,.55,8);}}
    // ---- rocks round the shore
    for(let i=0;i<96;i++){const a=i/96*6.2832+H(i,3,1)*.05,c=Math.cos(a),s=Math.sin(a);let r=1.02;for(let k=0;k<30&&F.vaneShore(X+c*P.size[0]*r,Z+s*P.size[1]*r)<.6;k++)r-=.012;const x=c*P.size[0]*r,z=s*P.size[1]*r;if(Math.abs(z)<6&&x>50||Math.abs(x-P.boat.x)<8&&z<-30)continue;const w=1.3+2.6*H(i,7,2),h=.9+1.9*H(i,9,3);K.put(i%3?"rock":"rockB",rock3(x,z,w,h,i));if(i%2===0)K.solid(x-w*.55,x+w*.55,z-w*.55,z+w*.55,-.5,h*.55);}
    // ---- the garden: walls against the wind, beds in rows, a bench
    {const [x0,z0,x1,z1]=P.garden,h=2.1,wall=(a,b,c,d)=>{const l=Math.hypot(c-a,d-b),ax=a!==c;box("stone",(a+c)/2,h/2,(b+d)/2,ax?l:.5,h,ax?.5:l);box("stoneC",(a+c)/2,h+.06,(b+d)/2,ax?l+.1:.68,.14,ax?.68:l+.1);K.solid(Math.min(a,c)-.25,Math.max(a,c)+.25,Math.min(b,d)-.25,Math.max(b,d)+.25,0,h+.1);};
      wall(x0,z0,x0,z0+6);wall(x0,z0+7.6,x0,z1);wall(x0,z1,x1,z1);wall(x1,z0,x1,z1);wall(x0,z0,x0+8,z0);wall(x0+9.8,z0,x1,z0);
      for(let r=0;r<4;r++){const z=z0+4.6+r*7;const a=x0+2,b=r===2||r===1?x0+10.5:x1-3;box("soil",(a+b)/2,.12,z,b-a,.24,1.7);const m=Math.round((b-a)/.95);for(let i=0;i<m;i++)for(const e of [-.4,.4]){const x=a+.5+i*(b-a-1)/(m-1),k=(r+(i>>2))%2;K.cyl(k?"green":"weed",x,.34+.1*k,z+e,k?.05:.2,k?.22:.26,k?.5:.24,6);}}
      box("wood",x0+16,.45,z0+1.2,1.8,.07,.5);for(const s of [-.8,.8])box("wood",x0+16+s,.22,z0+1.2,.08,.44,.45);K.solid(x0+15.1,x0+16.9,z0+.9,z0+1.5,0,.5);}
    // ---- the glasshouse: a stone foot, iron ribs, old glass, geraniums and one lemon tree
    {const g=P.glass,x0=g.x-g.w/2,z0=g.z-g.d/2,he=2.3,hr=3.9;box("stone",g.x,.35,z0,g.w,.7,.3);box("stone",g.x,.35,z0+g.d,g.w,.7,.3);box("stone",x0+g.w,.35,g.z,.3,.7,g.d);box("stone",x0,.35,z0+1.1,.3,.7,2.2);box("stone",x0,.35,z0+g.d-1.1,.3,.7,2.2);
      K.solid(x0,x0+g.w,z0-.15,z0+.15,0,he);K.solid(x0,x0+g.w,z0+g.d-.15,z0+g.d+.15,0,he);K.solid(x0+g.w-.15,x0+g.w+.15,z0,z0+g.d,0,he);K.solid(x0-.15,x0+.15,z0,z0+2.2,0,he);K.solid(x0-.15,x0+.15,z0+g.d-2.2,z0+g.d,0,he);
      const N=10,a=Math.atan2(hr-he,g.d/2),sl=Math.hypot(hr-he,g.d/2);for(let i=0;i<=N;i++){const x=x0+i*g.w/N;for(const s of [-1,1]){box("white",x,(he+.7)/2,g.z+s*g.d/2,.06,he-.7,.06);box("white",x,(he+hr)/2,g.z+s*g.d/4,.05,.05,sl,0,s*a);}}
      for(const s of [-1,1]){box("white",g.x,he,g.z+s*g.d/2,g.w,.08,.1);box("glass",g.x,(he+.7)/2,g.z+s*g.d/2,g.w-.06,he-.7,.02);box("glass",g.x,(he+hr)/2,g.z+s*g.d/4,g.w-.06,.02,sl-.06,0,s*a);}box("white",g.x,hr+.03,g.z,g.w+.1,.12,.12);box("glass",x0+g.w,(he+.7)/2,g.z,.02,he-.7,g.d-.1);
      for(const s of [-1,1]){box("wood",g.x+.6,.78,g.z+s*2.4,g.w-3,.07,1.1);for(let i=0;i<5;i++)box("wood",x0+2.4+i*2.9,.38,g.z+s*2.4,.08,.76,.9);K.solid(x0+2.1,x0+g.w-.9,g.z+s*2.4-.55,g.z+s*2.4+.55,0,.85);for(let i=0;i<13;i++){const x=x0+2.4+i*.92,z=g.z+s*2.4+(H(i,s,5)-.5)*.5,h=.3+.3*H(i,s,8);K.cyl("red",x,.92,z,.13,.09,.22,8);K.cyl("green",x,1.02+h/2,z,.05+.15*H(i,s,7),.1,h,6);if(i%3===0)K.cyl("white",x,1.06+h,z,.1,.03,.08,7);}}
      K.cyl("red",x0+g.w-1.4,.3,g.z,.42,.3,.6,10);K.cyl("wood",x0+g.w-1.4,1.1,g.z,.04,.06,1.1,6);K.put("green",new THREE.IcosahedronGeometry(.62,1).translate(x0+g.w-1.4,2,g.z));}
    // ---- the light tower: a drum of stone on the high end, a gallery, the lantern behind glass; a ladder up its south side
    {const t=P.tower,y=P.knoll.h-.3,h=t.h;const N=11,tp=1.5;for(let i=0;i<N;i++){const r0=t.r-tp*i/N,r1=t.r-tp*(i+1)/N;K.cyl(i%2?"white":"stoneC",t.x,y+h*(i+.5)/N,t.z,r1,r0,h/N+.01,22);}K.cyl("stoneB",t.x,y+.4,t.z,t.r+.25,t.r+.45,.9,22);
      const top=y+h,rg=3.0;K.cyl("stoneB",t.x,top+.16,t.z,rg+.15,t.r-tp,.34,22);K.plat(t.x-rg*.9,t.x+rg*.9,t.z-rg*.9,t.z+rg,top+.33);for(let i=0;i<24;i++){const a=(i+.5)/24*6.2832;if(Math.abs(a-Math.PI/2)<.24)continue;K.cyl("iron",t.x+Math.cos(a)*rg,top+.85,t.z+Math.sin(a)*rg,.025,.025,1.05,6);for(const v of [.75,1.36])box("iron",t.x+Math.cos(a)*rg,top+v,t.z+Math.sin(a)*rg,.04,.04,rg*6.2832/24+.03,-a);}
      for(const [a,b,c,d] of [[-rg,-rg+.12,-rg*.7,rg*.7],[rg-.12,rg,-rg*.7,rg*.7],[-rg*.7,rg*.7,-rg,-rg+.12],[-rg*.7,-.5,rg-.12,rg],[.5,rg*.7,rg-.12,rg]])K.solid(t.x+a,t.x+b,t.z+c,t.z+d,top+.33,top+1.4);
      K.cyl("stoneC",t.x,top+.75,t.z,1.3,1.3,.84,14);K.cyl("iron",t.x,top+1.6,t.z,.42,.5,.9,12);for(let i=0;i<10;i++){const a=i/10*6.2832;K.cyl("iron",t.x+Math.cos(a)*1.26,top+2.1,t.z+Math.sin(a)*1.26,.04,.04,1.9,6);}K.cyl("glass",t.x,top+2.1,t.z,1.23,1.23,1.86,20,0,0,true);K.cyl("red",t.x,top+3.5,t.z,.12,1.6,.95,16);K.cyl("iron",t.x,top+4.3,t.z,.05,.05,.9,6);K.solid(t.x-1.15,t.x+1.15,t.z-1.15,t.z+1.15,top+.3,top+3);
      for(let i=0;i<4;i++){const a=i*Math.PI/4,w=Math.abs(Math.cos(a))*t.r+Math.abs(Math.sin(a))*t.r*.42,d=Math.abs(Math.sin(a))*t.r+Math.abs(Math.cos(a))*t.r*.42;K.solid(t.x-w,t.x+w,t.z-d,t.z+d,y-1,top-.2);}
      for(const s of [-.24,.24])box("iron",t.x+s,y+h/2+.5,t.z+t.r+.12,.05,h+2,.05);for(let i=1;i<Math.floor(h/3);i++){for(const s of [-.27,.27])box("iron",t.x+s,y+i*3+.6,t.z+t.r+.42,.04,.06,.66);box("iron",t.x,y+i*3+.6,t.z+t.r+.75,.58,.06,.04);}for(let i=0;i<Math.floor((h+1)/.3);i++)box("iron",t.x,y+.3+i*.3,t.z+t.r+.12,.46,.035,.035);for(let i=1;i<Math.floor(h/4.4);i++){const o=tp*i*4.4/h;box("iron",t.x,y+i*4.4,t.z+t.r+.12-(o+.2)/2,.5,.05,o+.3);}box("wood",t.x+t.r*.99,y+1.15,t.z,.12,2.2,1.1);for(const v of [6,12.5,19,25.5,31])box("slate",t.x+(t.r-tp*v/h+.02),y+v,t.z,.1,1.1,.55);
      S.tower={x:X+t.x,z:Z+t.z,y:top+2.1,top:top+.33,foot:y};
      const spec={x:X+t.x,z:Z+t.z+t.r+.12,nx:0,nz:1,y0:F.height?F.height(X+t.x,Z+t.z+t.r+1.1):y,y1:top+.33,rungTop:top+1.3,top:{x:X+t.x,z:Z+t.z+rg-.6},name:"Light tower"};if(C.climb&&C.climb.add)C.climb.add(spec);else(C.ladderSpecs=C.ladderSpecs||[]).push(spec);}
    // ---- four graves with a view; one of them is empty
    {const [x,z]=P.graves,y=F.height?F.height(X+x+2.5,Z+z):0;for(const [d,h] of [[0,1.15],[1.7,1.0],[3.6,.7],[4.9,.62]]){box("stoneC",x+d,y+h/2,z,.72,h,.14);box("stoneB",x+d,y+.06,z+1.0,.8,.12,1.9);}for(let i=0;i<9;i++)K.cyl("iron",x-1+i*.95,y+.45,z+2.4,.025,.025,.9,5);box("iron",x+2.8,y+.85,z+2.4,7.7,.04,.04);}
    // ---- the boathouse: tarred boards on a stone slip that runs into the water, the launch before it
    {
      const b=P.boat,h=3.1,z0=b.z-b.d/2,z1=b.z+b.d/2,halfW=b.w/2,rise=2.05;
      const eave=.35+h,pitch=Math.atan2(rise,halfW),over=.4,beam=halfW+over;
      box("stone",b.x,.1,b.z-1,b.w+1.6,.5,b.d+3);
      K.plat(b.x-halfW-.8,b.x+halfW+.8,z0-2.5,z1+.5,.35);
      for(const side of [-1,1]){
        const x=b.x+side*halfW;
        for(let i=0;i<15;i++)box(i%4?"tar":"wood",x,.35+(i+.5)*h/15,b.z,.12,h/15+.005,b.d);
        K.solid(x-.1,x+.1,z0,z1,.35,eave);
        for(const z of [z0,b.z-2.5,b.z+2.5,z1])box("wood",x,1.9,z,.2,h,.2);
        const w=halfW-1.1,u=b.x+side*(1.1+w/2);
        box("tar",u,1.9,z1,w,h,.12);
        K.solid(u-w/2,u+w/2,z1-.1,z1+.1,.35,eave);
        box("white",b.x+side*1.12,1.52,z1+.08,.12,2.34,.1);
        const roofX=b.x+side*beam/2,roofY=eave+rise-beam*.5*Math.tan(pitch);
        box("slate",roofX,roofY,b.z,beam/Math.cos(pitch),.14,b.d+.9,0,0,-side*pitch);
        for(const z of [z0-.44,z1+.44])box("white",roofX,roofY-.055,z,beam/Math.cos(pitch),.21,.08,0,0,-side*pitch);
        for(const z of [z0,b.z-2.5,b.z+2.5,z1])box("wood",roofX,roofY-.17,z,beam/Math.cos(pitch),.21,.15,0,0,-side*pitch);
        // Outward opening leaves pivot about the jambs on the seaward end.
        // The handles and straps are on the outside of each open leaf.
        const hinge=b.x+side*2.08,a=side*.24;
        const leaf=(key,u,v,y,w,ht,d)=>box(key,hinge+u*Math.cos(a)-v*Math.sin(a),y,z0-u*Math.sin(a)-v*Math.cos(a),w,ht,d,a);
        box("tar",b.x+side*(halfW+2.08)/2,1.9,z0,halfW-2.08,h,.16);
        box("white",hinge,1.9,z0,.17,h,.23);
        K.solid(Math.min(hinge,x),Math.max(hinge,x),z0-.1,z0+.1,.35,eave);
        leaf("green",0,1.04,1.9,.13,2.94,2.08);
        for(const y of [.68,2.96])leaf("iron",side*.085,1.03,y,.06,.1,1.95);
        for(const v of [.1,1.99])leaf("wood",-side*.085,v,1.9,.065,2.96,.11);
        leaf("white",side*.105,1.88,1.61,.1,.32,.05);
        K.solid(Math.min(hinge,hinge-2*Math.sin(a))-.07,Math.max(hinge,hinge-2*Math.sin(a))+.07,z0-2,z0,.35,3.34);
      }
      box("tar",b.x,3.065,z1,2.2,.77,.12);
      box("iron",b.x,eave+rise+.055,b.z,.28,.16,b.d+1);
      for(const z of [z0,z1]){
        const low=eave-.06;
        const g=new THREE.BufferGeometry(),l=[b.x-halfW,low,z],r=[b.x+halfW,low,z],tip=[b.x,eave+rise,z];
        g.setAttribute("position",new THREE.Float32BufferAttribute([...l,...r,...tip,...r,...l,...tip],3));
        g.setAttribute("uv",new THREE.Float32BufferAttribute(new Array(12).fill(0),2));
        g.computeVertexNormals();K.put("tar",g);
        box("wood",b.x,eave-.035,z,b.w+.16,.24,.24);
        box("wood",b.x,eave+rise*.5,z,.18,rise,.16);
        for(const side of [-1,1])box("wood",b.x+side*1.18,eave+.55,z,.13,1.68,.15,0,0,side*.8);
      }
      for(const z of [b.z-2.5,b.z+2.5]){
        box("wood",b.x,3.32,z,b.w,.2,.16);
        box("iron",b.x,3.03,z,.06,.44,.06);
        K.cyl("green",b.x,2.83,z,.1,.34,.17,12);
        K.cyl("lamp",b.x,2.73,z,.25,.25,.055,12);
      }
      for(const s of [-.7,.7])box("wood",b.x+s,.42,b.z-1.5,.16,.14,b.d+4);
      box("white",b.x,2.7,z1+.08,2.36,.12,.1);
      box("lamp",b.x,h+.1,z1+.16,.34,.22,.16);
      F.lightAt?.(A,X+b.x,3.1,Z+z1+1.4,0);
      // Roll the boat out along the skids. The old launch lay in the grass
      // 9 m inland. The planks continue past both the coastline and the
      // shallow shelf of the 20 m terrain grid, with room to turn at the end.
      const x=b.x,{end,launch,half}=P.pier,start=z0-2.5,len=start-end,n=Math.ceil(len/.38);
      const t=.35;
      box("stoneB",x,.09,z1+.87,2.65,.18,.74);
      K.plat(x-1.325,x+1.325,z1+.5,z1+1.24,.18);
      K.plat(x-half,x+half,end,start,t);
      for(let i=0;i<n;i++)box(H(i,1,32)<.32?"wood":"plank",x,t-.04,start-(i+.5)*len/n,2*half,.08,len/n-.012);
      for(const side of [-1,1]){
        const px=x+side*(half-.11);
        box("wood",px,t-.2,(start+end)/2,.18,.25,len);
        // Raised rails stop before the two open boarding runs.
        for(const y of [.83,1.31])box("wood",px,y,start-12,.095,.095,24);
        K.solid(px-.06,px+.06,start-24,start,t,1.36);
        for(let i=0;i<=13;i++){
          const z=start-3*i,top=i<=8?1.42:i===13?1.12:.32;
          K.cyl("wood",px,(top-3.8)/2,z,.105,.14,top+3.8,8);
          if(i<=8||i===13)K.cyl("white",px,top-.05,z,.12,.12,.13,8);
          if(i>=9){
            K.cyl("weed",px,-.6,z,.142,.156,.43,8);
            if(i===10||i===12){
              box("iron",px,.42,z,.075,.15,.1);
              box("iron",px,.515,z,.08,.06,.37);
              K.cyl("white",px+side*.19,-.04,z,.113,.113,.62,8);
              K.cyl("iron",px+side*.19,.25,z,.116,.116,.09,8);
            }
          }
          if(i===0||i===8||i===13){
            box("lamp",px,top+.09,z,.18,.18,.18);
            box("iron",px,top+.2,z,.26,.05,.26);
          }
        }
        // Paired wall racks with oars and waist-high benches. Leave the
        // full approach down the centre of the shed clear.
        const u=x+side*(b.w/2-.46);
        box("plank",u,1.18,b.z,.81,.12,5.8);
        K.solid(u-.405,u+.405,b.z-2.9,b.z+2.9,.35,1.24);
        for(const dz of [-2.6,0,2.6])for(const dx of [-.32,.32])box("wood",u+dx,.74,b.z+dz,.09,.78,.09);
        for(const y of [1.8,2.23]){
          box("white",u+.24*side,y,b.z-.51,.06,.06,3.8);
          box("green",u+.24*side,y,b.z+1.78,.08,.24,.82);
          for(const dz of [-1.7,.9])box("iron",u+.26*side,y-.08,b.z+dz,.4,.07,.075);
        }
        K.cyl("tar",u,1.44,b.z-2,.26,.23,.4,10);
        K.cyl("white",u,1.58,b.z-2,.267,.267,.05,10);
      }
      // The end ladder lands on the same platform the swim haul-out probes.
      for(const side of [-1,1]){
        K.cyl("white",x+side*.34,-.45,end-.09,.037,.037,2.7,8);
        box("white",x+side*.34,.88,end+.105,.074,.075,.46);
        box("white",x+side*.34,.61,end+.3,.075,.55,.075);
      }
      for(let i=0;i<7;i++)box("iron",x,.19-i*.29,end-.09,.67,.055,.105);
      F.lightAt?.(A,X+x,2.6,Z+end+1,0);
      C.fishSpotRegister?.(X+x,Z+end+1.25,{name:P.name,face:Math.PI,y:t,water:{x:X+x,z:Z+end-7}});
      if(F.parked)F.parked.push({x:X+x+half+1.6,z:Z+launch,face:Math.PI,model:"Speedboat",color:0x5b3a22,A,car:null,wet:true,vane:1});
    }
    // ---- paths, lamps, the bench she sits on
    F.patch?.(A.root,[{path:[[X+78,Z],[X+52,Z],[X+36,Z-6],[X+22,Z-6]],half:2.3},{path:[[X+34,Z-8],[X+31,Z-22],[X+30,Z-37]],half:1.1},{path:[[X+4,Z+4],[X+2,Z+11],[X-6,Z+17],[X-6,Z+21]],half:1.1},{x:X+44,z:Z-1,w:15,d:17}],"marl");F.patch?.(A.root,[{x:X+1,z:Z-6,w:10,d:24}],"slabs");
    for(const [x,z] of [[56,-3.4],[38,-2],[31,-27],[4,9.6],[-3.4,-14]]){K.cyl("iron",x,1.25,z,.05,.08,2.5,8);box("lamp",x,2.62,z,.24,.28,.24);box("iron",x,2.8,z,.34,.06,.34);F.lightAt?.(A,X+x,3.1,Z+z,0);}
    box("wood",-2.6,.45,-6,.5,.07,1.9);box("wood",-2.34,.8,-6,.06,.4,1.9);for(const s of [-.8,.8]){box("iron",-2.6,.22,-6+s,.44,.44,.06);box("iron",-2.34,.6,-6+s,.05,.72,.06);}K.solid(-2.9,-2.3,-7,-5,0,.5);
    F.finishPaint(K,M,{lamp:false,glass:false});
    // ---- the causeway: setts between two kerbs on a bank of stone, posts down both sides that still show at high water. It goes under whole (vane.js moves it)
    {const w=P.way,l=w.x1-w.x0,m=Math.round(l/3.1),k=new O.Frame(new THREE.Group(),0,0,0,0),q=new O.Frame(A.root,X+w.x0,0,Z+w.z,0);k.box("stoneB",l/2,-1.6,0,l+3,3.1,w.half*2+1.2);for(let i=0;i<m;i++)for(const s of [-1,0,1])k.box((i+s)%2?"stone":"stoneC",(i+.5)*l/m,-.03,s*1.72,l/m-.05,.1,1.68);for(let i=0;i<m;i++)for(const s of [-1,1])k.box("stoneB",(i+.5)*l/m,.06,s*(w.half+.14),l/m-.08,.3,.34);for(let i=0;i<40;i++)k.cyl("weed",(i+.5)*l/40,-.5-.5*H(i,2,4),(i%2?1:-1)*(w.half+.62),.1,.34,.5,6);
      for(let i=1;i<11;i++)for(const s of [-1,1]){q.cyl("wood",i*l/11,-.4,s*(w.half+.75),.1,.13,4.4,7);q.box("white",i*l/11,1.55,s*(w.half+.75),.24,.3,.24);}F.finishPaint(q,M,{});
      const g=F.finishPaint(k,M,{});g.position.set(X+w.x0,w.top,Z+w.z);g.name="Vane causeway";g.userData.dynamic=true;g.traverse(o=>{o.matrixAutoUpdate=true;});A.root.add(g);const pl={minX:X+w.x0-2,maxX:X+w.x1+2,minZ:Z+w.z-w.half-.3,maxZ:Z+w.z+w.half+.3,top:w.top+.02};C.platforms.push(pl);S.way={g,pl,t:0};}
    F.patch?.(A.root,[{x:X+P.way.x1+5,z:Z-2,w:19,d:21}],"gravel");
    // ---- the road along the edge and down
    const line=F.vaneRoad();if(line.length){F.ribbon?.(A.root,[{pts:line.map(p=>[p.x,p.z]),half:3.6,land:1,fade0:2,fade1:1}],"avenue",1);
      const k=new O.Frame(A.root,0,0,0,0);let at=0;for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],d=Math.hypot(b.x-a.x,b.z-a.z)||1;at+=d;if(at<9)continue;at=0;const nx=(b.z-a.z)/d,nz=-(b.x-a.x)/d;for(const s of [-1,1]){const x=b.x+nx*s*5.2,z=b.z+nz*s*5.2,drop=F.height(b.x+nx*s*17,b.z+nz*s*17)-F.height(b.x,b.z);if(drop<-3.5){const y=F.height(x,z);k.box("white",x,y+.42,z,.28,.95,.28);k.box("red",x,y+.72,z,.3,.16,.3);k.solid(x-.16,x+.16,z-.16,z+.16,y,y+.9);}}}F.finishPaint(k,M,{});
      const e={x:X+P.way.x1+1,z:Z-7.4};F.board?.(A,"VANE ROCK",2.2,.42,e.x,1.5,e.z,Math.PI/2,"#d6d8d2","#2b2f31");F.board?.(A,"UNDER WATER  18.30 - 5.30",3.4,.34,e.x,1.02,e.z,Math.PI/2,"#f0ece2","#7c2f28");const s=line[2],f=new O.Frame(A.root,0,0,0,0);for(const o of [-1,1]){
        const x=s.x+6+o*1.35,top=F.height(s.x+6,s.z)+1.8,base=F.height(x,s.z+.08)-.14;
        f.box("wood",e.x-.07,.82,e.z+o*.92,.1,1.96,.1);
        f.box("wood",x,(base+top)/2,s.z+.08,.1,top-base,.1);
      }F.finishPaint(f,M,{});F.board?.(A,"VANE ROCK",3,.42,s.x+6,F.height(s.x+6,s.z)+1.5,s.z,Math.PI,"#d6d8d2","#2b2f31");}
    // ---- what the wind leaves standing
    const low=[],firs=[];for(let i=0;i<130;i++){const a=H(i,1,71)*6.2832,r=Math.sqrt(H(i,2,72)),x=X+Math.cos(a)*r*P.size[0]*.9,z=Z+Math.sin(a)*r*P.size[1]*.9,u=x-X,v=z-Z;if(F.vaneShore(x,z)<5||Math.abs(u-10)<16&&Math.abs(v+6)<17||u>-6&&u<39&&v>10&&v<48||u>30&&Math.abs(v)<12||Math.hypot(u+50,v-4)<9||u>20&&u<40&&v<-14)continue;low.push({x,z,y:F.height(x,z),h:.7+.8*H(i,3,73),tint:.9});}
    for(const [x,z] of [[-20,30],[-26,34],[-14,37],[2,-30],[-6,-34],[8,-37]])firs.push({x:X+x,z:Z+z,y:F.height(X+x,Z+z),h:5+2.5*H(x,z,74),tint:.8});F.grow?.(A.root,"sage",low.filter((_,i)=>i%3));F.grow?.(A.root,"bloom",low.filter((_,i)=>i%3===0).map(p=>Object.assign(p,{h:.5})));F.grow?.(A.root,"fir",firs);
    if(C.markCollidersDirty)C.markCollidersDirty();
    if(F.vaneLife)F.vaneLife(S);
    return S;
  };
})(window.CBZ);
